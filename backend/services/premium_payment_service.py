"""Server-controlled MAX Premium payment records, state machine and webhook checks.

This module is the **only** writer of ``users/{uid}/premium-payments/{orderId}``
(via the Firebase Admin SDK, which bypasses Firestore security rules). It is kept
strictly separate from the entitlement logic in ``premium_service``:

- ``RECONCILED`` is the only settlement truth, and it is emitted by YouPI-PG only
  after an admin imports a matching bank-statement line — never on a generic
  ``SUCCESS`` or ``OBSERVED_SUCCESS``.
- Premium is activated from exactly one place — ``stage_b_activation_hook`` — and
  only on a genuine transition *into* ``RECONCILED``. Every other event (including
  a generic success) only updates the payment record.

Webhook handling reads the **raw** request body, verifies the HMAC-SHA256
signature (timestamped Signature V2 preferred, constant-time comparison), applies
a freshness window that covers YouPI-PG's retry schedule, and deduplicates by
``X-Gateway-Delivery-Id`` (YouPI-PG deliveries are at-least-once). A monotonic
status ordering additionally prevents a stale/replayed event from downgrading a
payment to an older state.
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import re
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from services import premium_service, youpi_pg_service
from services.premium_service import (
    PREMIUM_PAYMENTS_SUBCOLLECTION,
    PREMIUM_SETTLEMENTS_COLLECTION,
    PREMIUM_UTR_CLAIMS_COLLECTION,
    _get_firestore_client,
)

USERS_COLLECTION = "users"

logger = logging.getLogger("max.premium.payments")

# --- Payment state machine ----------------------------------------------------

PaymentStatus = str

PAYMENT_STATUSES = (
    "INITIATED",
    "ACTIVE",
    "PENDING_ADMIN_VERIFICATION",
    "OBSERVED_SUCCESS",
    "MANUAL_REVIEW",
    "RECONCILED",
    "FAILED",
    "EXPIRED",
    "CANCELLED",
)

_OPEN_STATUSES = {"INITIATED", "ACTIVE"}
_UTR_PATTERN = re.compile(r"^\d{12}$")

# Gateway event -> MAX payment status.
#   * A generic ``SUCCESS`` (COD/counter, ``NOT_BANK_SETTLEMENT``) is NOT
#     settlement proof, so it is recorded as observed/pending reconciliation.
#   * ``RECONCILED`` is the only settlement truth (post bank-statement import).
EVENT_STATUS_MAP: dict[str, str] = {
    "OBSERVED_SUCCESS": "OBSERVED_SUCCESS",
    "RECONCILED": "RECONCILED",
    "MANUAL_REVIEW": "MANUAL_REVIEW",
    "SUCCESS": "OBSERVED_SUCCESS",
    "FAILED": "FAILED",
    "EXPIRED": "EXPIRED",
    "CANCELLED": "CANCELLED",
}

SETTLEMENT_RECONCILED = "RECONCILED"
SETTLEMENT_NOT_RECONCILED = "NOT_RECONCILED"

# Monotonic ordering used to reject stale/replayed events that would otherwise
# regress a payment to an older state. A later event may only move a payment
# forward; an event carrying an older state is recorded (so its retries still
# deduplicate) but never overwrites a newer status. ``RECONCILED`` is the highest
# rank — it is the bank-statement settlement truth and can never be downgraded.
STATUS_RANK: dict[str, int] = {
    "INITIATED": 0,
    "ACTIVE": 1,
    "CANCELLED": 2,
    "EXPIRED": 3,
    "FAILED": 4,
    "MANUAL_REVIEW": 5,
    "PENDING_ADMIN_VERIFICATION": 6,
    "OBSERVED_SUCCESS": 7,
    "RECONCILED": 8,
}

# Explicit allowed state transitions across automated and admin-verified flows.
VALID_PAYMENT_TRANSITIONS: dict[str, frozenset[str]] = {
    "INITIATED": frozenset(
        {
            "ACTIVE",
            "PENDING_ADMIN_VERIFICATION",
            "MANUAL_REVIEW",
            "OBSERVED_SUCCESS",
            "FAILED",
            "EXPIRED",
            "CANCELLED",
        }
    ),
    "ACTIVE": frozenset(
        {
            "PENDING_ADMIN_VERIFICATION",
            "MANUAL_REVIEW",
            "OBSERVED_SUCCESS",
            "FAILED",
            "EXPIRED",
            "CANCELLED",
        }
    ),
    "PENDING_ADMIN_VERIFICATION": frozenset(
        {"RECONCILED", "MANUAL_REVIEW", "FAILED", "CANCELLED"}
    ),
    "MANUAL_REVIEW": frozenset(
        {"RECONCILED", "PENDING_ADMIN_VERIFICATION", "FAILED", "CANCELLED"}
    ),
    "OBSERVED_SUCCESS": frozenset({"RECONCILED", "MANUAL_REVIEW"}),
    "RECONCILED": frozenset(),
    "FAILED": frozenset(),
    "EXPIRED": frozenset(),
    "CANCELLED": frozenset(),
}


def is_valid_transition(current: str, target: str) -> bool:
    """Return True when transitioning from ``current`` to ``target`` is legal."""
    return target in VALID_PAYMENT_TRANSITIONS.get(current, frozenset())

# YouPI-PG retries reuse the original signed body/timestamp with backoff
# 5s / 30s / 2m / 10m / 1h (≈73 min total), so the freshness window must exceed
# that span. 2h covers the whole documented schedule with ~45 min of headroom for
# clock skew while keeping the replay window tight (previously 24h). Replays are
# additionally blocked by delivery-id deduplication.
WEBHOOK_FRESHNESS_WINDOW_SECONDS = 2 * 60 * 60


class PaymentValidationError(RuntimeError):
    """Raised when a webhook fails a trust check (signature, amount, user, ...)."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


class PaymentActionError(RuntimeError):
    """Raised when a user payment action (e.g. UTR submission) fails validation."""

    def __init__(self, code: str, message: str, *, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.status_code = status_code


@dataclass(frozen=True)
class WebhookVerification:
    ok: bool
    reason: str


# --- Pure helpers -------------------------------------------------------------


def generate_order_id() -> str:
    """A unique, unpredictable MAX order id (never derived from client input)."""
    return f"MAXPREM-{uuid.uuid4().hex}"


def compute_signature(secret: str, raw_body: bytes) -> str:
    """Signature V1: ``sha256=HMAC_SHA256(secret, rawBody)``."""
    digest = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def compute_signature_v2(secret: str, timestamp: str, raw_body: bytes) -> str:
    """Signature V2: ``sha256=HMAC_SHA256(secret, "<timestamp>.<rawBody>")``."""
    signed = timestamp.encode("utf-8") + b"." + raw_body
    digest = hmac.new(secret.encode("utf-8"), signed, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def parse_timestamp(value: str | None) -> float | None:
    """Parse a YouPI-PG timestamp (epoch seconds, epoch milliseconds, or ISO-8601) to epoch seconds."""
    if not value:
        return None
    raw = value.strip()
    if not raw:
        return None
    try:
        parsed_num = float(raw)
        # YouPI-PG's WebhookEngine sends X-Gateway-Timestamp via Date.now() (epoch ms).
        if abs(parsed_num) >= 1e12:
            return parsed_num / 1000.0
        return parsed_num
    except ValueError:
        pass
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.timestamp()


def verify_webhook_signature(
    *,
    raw_body: bytes,
    secret: str,
    signature: str | None,
    signature_v2: str | None,
    timestamp: str | None,
    now: float | None = None,
    max_age_seconds: int = WEBHOOK_FRESHNESS_WINDOW_SECONDS,
) -> WebhookVerification:
    """Verify a YouPI-PG webhook signature against the raw body.

    Prefers the timestamped Signature V2 when present, always compares with
    ``hmac.compare_digest`` (constant-time), and enforces a freshness window.
    The body is never parsed or re-serialised before this check.
    """
    if not secret:
        return WebhookVerification(False, "WEBHOOK_NOT_CONFIGURED")

    if signature_v2:
        if not timestamp:
            return WebhookVerification(False, "MISSING_TIMESTAMP")
        signed_at = parse_timestamp(timestamp)
        if signed_at is None:
            return WebhookVerification(False, "INVALID_TIMESTAMP")
        current = now if now is not None else datetime.now(UTC).timestamp()
        if abs(current - signed_at) > max_age_seconds:
            return WebhookVerification(False, "STALE_TIMESTAMP")
        expected = compute_signature_v2(secret, timestamp.strip(), raw_body)
        if hmac.compare_digest(expected, signature_v2.strip()):
            return WebhookVerification(True, "ok")
        return WebhookVerification(False, "INVALID_SIGNATURE")

    if signature:
        expected = compute_signature(secret, raw_body)
        if hmac.compare_digest(expected, signature.strip()):
            return WebhookVerification(True, "ok")
        return WebhookVerification(False, "INVALID_SIGNATURE")

    return WebhookVerification(False, "MISSING_SIGNATURE")


def map_event_to_status(event: str | None) -> str | None:
    """Map a YouPI-PG webhook event to a MAX payment status (``None`` if unknown)."""
    if not event:
        return None
    return EVENT_STATUS_MAP.get(event.strip().upper())


def resolve_settlement_status(event: str, payload: dict[str, Any]) -> str:
    """Derive the settlement status; only ``RECONCILED`` implies settlement."""
    if event.strip().upper() == "RECONCILED":
        return SETTLEMENT_RECONCILED
    reported = payload.get("settlementState")
    if isinstance(reported, str) and reported.strip():
        return reported.strip()
    return SETTLEMENT_NOT_RECONCILED


def status_message(status: str) -> str:
    """Human-facing message. Premium activation is never implied before RECONCILED."""
    return {
        "INITIATED": "Preparing checkout.",
        "ACTIVE": "Complete the ₹100 UPI payment and submit your 12-digit UTR for verification.",
        "PENDING_ADMIN_VERIFICATION": "UTR submitted — awaiting manual administrator verification.",
        "OBSERVED_SUCCESS": "Payment detected — verification pending.",
        "MANUAL_REVIEW": "Payment requires administrator verification.",
        "RECONCILED": "Payment verified and settled.",
        "FAILED": "Payment failed or was rejected.",
        "EXPIRED": "Payment expired.",
        "CANCELLED": "Payment cancelled.",
    }.get(status, "Payment status unavailable.")


def _sanitize_payment_instructions(raw: Any) -> dict[str, Any] | None:
    if not isinstance(raw, dict):
        return None
    payee_vpa = _as_str(raw.get("payeeVpa"))
    payee_name = _as_str(raw.get("payeeName"))
    if not payee_vpa or not payee_name:
        return None
    return {
        "payeeVpa": payee_vpa,
        "payeeName": payee_name,
        "upiUri": _as_str(raw.get("upiUri")),
        "qrSvg": _as_str(raw.get("qrSvg")),
        "amount": _as_str(raw.get("amount")) or youpi_pg_service.rupees_string(
            premium_service.PREMIUM_CONFIG.amount
        ),
        "currency": _as_str(raw.get("currency")) or premium_service.PREMIUM_CONFIG.currency,
    }


def _sanitize_history(raw: Any) -> list[dict[str, Any]]:
    if not isinstance(raw, list):
        return []
    items: list[dict[str, Any]] = []
    for entry in raw:
        if not isinstance(entry, dict):
            continue
        action = _as_str(entry.get("action"))
        if not action:
            continue
        items.append(
            {
                "action": action,
                "actorUid": _as_str(entry.get("actorUid")),
                "utr": _as_str(entry.get("utr")),
                "reason": _as_str(entry.get("reason")),
                "timestamp": _to_iso(entry.get("timestamp")),
            }
        )
    return items


def to_public_payment(record: dict[str, Any]) -> dict[str, Any]:
    """Project a stored payment record to the safe subset returned to a client."""
    return {
        "orderId": _as_str(record.get("orderId")),
        "paymentId": _as_str(record.get("paymentId")),
        "status": _as_str(record.get("status")) or "INITIATED",
        "amountPaise": _as_int(record.get("amountPaise")) or 0,
        "currency": _as_str(record.get("currency")) or "INR",
        "provider": _as_str(record.get("provider")) or "youpi_pg",
        "observedStatus": _as_str(record.get("observedStatus")),
        "settlementStatus": _as_str(record.get("settlementStatus")),
        "paymentMethod": _as_str(record.get("paymentMethod")),
        "transactionReference": _as_str(record.get("transactionReference")),
        "utrSubmittedAt": _to_iso(record.get("utrSubmittedAt")),
        "rejectionReason": _as_str(record.get("rejectionReason")),
        "reviewedAt": _to_iso(record.get("reviewedAt")),
        "paymentInstructions": _sanitize_payment_instructions(record.get("paymentInstructions")),
        "verificationHistory": _sanitize_history(record.get("verificationHistory")),
        "createdAt": _to_iso(record.get("createdAt")),
        "updatedAt": _to_iso(record.get("updatedAt")),
        "lastWebhookAt": _to_iso(record.get("lastWebhookAt")),
    }


def normalize_utr(raw_utr: Any) -> str:
    """Validate and normalize a user-submitted 12-digit numeric UPI UTR reference."""
    if not isinstance(raw_utr, str):
        raise PaymentActionError(
            "INVALID_UTR", "Enter a valid 12-digit numeric UTR number.", status_code=400
        )
    cleaned = raw_utr.strip()
    if not _UTR_PATTERN.fullmatch(cleaned):
        raise PaymentActionError(
            "INVALID_UTR", "Enter a valid 12-digit numeric UTR number.", status_code=400
        )
    return cleaned


# --- Order creation -----------------------------------------------------------


def create_premium_order(
    *,
    uid: str,
    return_url: str | None = None,
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    """Create a server-owned payment record and a YouPI-PG checkout session.

    The amount and currency come exclusively from the canonical
    ``premium_service.PREMIUM_CONFIG`` — never from the caller.
    """
    config = premium_service.PREMIUM_CONFIG
    client = _get_firestore_client()
    from firebase_admin import firestore

    if idempotency_key:
        existing = _find_by_idempotency_key(client, uid, idempotency_key)
        if existing and existing.get("checkoutUrl") and existing.get("status") in (
            _OPEN_STATUSES | {"PENDING_ADMIN_VERIFICATION"}
        ):
            return _order_response_from_record(existing)

    order_id = generate_order_id()
    ref_time = _now_iso()
    record_ref = _payment_ref(client, uid, order_id)
    record_ref.set(
        {
            "uid": uid,
            "orderId": order_id,
            "paymentId": None,
            "amountPaise": config.amount,
            "currency": config.currency,
            "provider": config.provider,
            "status": "INITIATED",
            "observedStatus": None,
            "settlementStatus": SETTLEMENT_NOT_RECONCILED,
            "checkoutUrl": None,
            "paymentMethod": "MANUAL_UPI",
            "paymentInstructions": None,
            "transactionReference": None,
            "utrSubmittedAt": None,
            "rejectionReason": None,
            "reviewedByUid": None,
            "reviewedByEmail": None,
            "reviewedAt": None,
            "verificationSource": None,
            "verificationHistory": [
                {"action": "ORDER_CREATED", "actorUid": uid, "timestamp": ref_time}
            ],
            "deliveryIds": [],
            "idempotencyKey": idempotency_key,
            "createdAt": firestore.SERVER_TIMESTAMP,
            "updatedAt": firestore.SERVER_TIMESTAMP,
            "lastWebhookAt": None,
        }
    )

    try:
        gateway = youpi_pg_service.create_payment_order(
            order_id=order_id,
            amount_paise=config.amount,
            currency=config.currency,
            uid=uid,
            return_url=return_url,
            idempotency_key=idempotency_key or order_id,
        )
    except youpi_pg_service.YouPiPgError:
        record_ref.update(
            {"status": "FAILED", "updatedAt": firestore.SERVER_TIMESTAMP}
        )
        raise

    status = _map_gateway_status(gateway.get("status"))
    payment_id = _as_str(gateway.get("paymentId"))
    checkout_url = _as_str(gateway.get("checkoutUrl"))
    gateway_method = _as_str(gateway.get("method")) or "MANUAL_UPI"
    payment_instructions = _sanitize_payment_instructions(gateway.get("paymentInstructions"))
    record_ref.update(
        {
            "paymentId": payment_id,
            "status": status,
            "checkoutUrl": checkout_url,
            "paymentMethod": gateway_method,
            "paymentInstructions": payment_instructions,
            "updatedAt": firestore.SERVER_TIMESTAMP,
        }
    )

    now = _now_iso()
    return {
        "orderId": order_id,
        "paymentId": payment_id,
        "status": status,
        "amountPaise": config.amount,
        "currency": config.currency,
        "provider": config.provider,
        "checkoutUrl": checkout_url,
        "paymentInstructions": payment_instructions,
        "transactionReference": None,
        "utrSubmittedAt": None,
        "createdAt": now,
        "message": status_message(status),
    }


def submit_user_utr(*, uid: str, order_id: str, utr: str) -> dict[str, Any]:
    """Attach a user-submitted 12-digit UTR and move the order to PENDING_ADMIN_VERIFICATION.

    Never activates Premium. Prevents format errors, cross-account or same-account
    UTR reuse, and overwriting already-submitted or terminal orders.
    """
    clean_utr = normalize_utr(utr)
    client = _get_firestore_client()
    from firebase_admin import firestore

    ref = _payment_ref(client, uid, order_id)
    snapshot = ref.get()
    if not getattr(snapshot, "exists", False):
        raise PaymentActionError("ORDER_NOT_FOUND", "Payment order not found.", status_code=404)

    existing = snapshot.to_dict() or {}
    if _as_str(existing.get("uid")) != uid:
        raise PaymentActionError("ORDER_NOT_FOUND", "Payment order not found.", status_code=404)

    config = premium_service.PREMIUM_CONFIG
    if (
        _as_int(existing.get("amountPaise")) != config.amount
        or (_as_str(existing.get("currency")) or "INR") != config.currency
    ):
        raise PaymentActionError(
            "AMOUNT_MISMATCH", "Order amount does not match MAX Premium pricing.", status_code=400
        )

    current_status = _as_str(existing.get("status")) or "INITIATED"
    existing_utr = _as_str(existing.get("transactionReference"))
    if current_status == "PENDING_ADMIN_VERIFICATION":
        if existing_utr == clean_utr:
            return to_public_payment(existing)
        raise PaymentActionError(
            "UTR_ALREADY_SUBMITTED",
            "A UTR has already been submitted for this payment order.",
            status_code=409,
        )

    if current_status not in ("INITIATED", "ACTIVE"):
        raise PaymentActionError(
            "INVALID_STATE",
            f"Cannot submit UTR while order is in status '{current_status}'.",
            status_code=409,
        )

    claim_id = premium_service.settlement_claim_id(
        order_id=order_id, transaction_reference=clean_utr
    )
    settlement_ref = client.collection(PREMIUM_SETTLEMENTS_COLLECTION).document(claim_id)
    utr_claim_ref = client.collection(PREMIUM_UTR_CLAIMS_COLLECTION).document(claim_id)

    settlement_snap = settlement_ref.get()
    if getattr(settlement_snap, "exists", False):
        raise PaymentActionError(
            "DUPLICATE_UTR",
            "This UTR reference has already been verified on another payment.",
            status_code=409,
        )

    utr_snap = utr_claim_ref.get()
    if getattr(utr_snap, "exists", False):
        claim_data = utr_snap.to_dict() or {}
        if claim_data.get("status") != "REJECTED" and (
            _as_str(claim_data.get("uid")) != uid
            or _as_str(claim_data.get("orderId")) != order_id
        ):
            raise PaymentActionError(
                "DUPLICATE_UTR",
                "This UTR reference has already been submitted on another order.",
                status_code=409,
            )

    payment_id = _as_str(existing.get("paymentId"))
    payment_method = (_as_str(existing.get("paymentMethod")) or "").upper()
    if payment_id and payment_method == "MANUAL_UPI":
        try:
            youpi_pg_service.submit_manual_utr(payment_id=payment_id, utr=clean_utr)
        except youpi_pg_service.YouPiPgError as exc:
            if exc.code == "DUPLICATE_UTR":
                raise PaymentActionError(
                    "DUPLICATE_UTR",
                    "This UTR reference has already been submitted.",
                    status_code=409,
                ) from exc
            raise

    now_iso = _now_iso()
    box: dict[str, Any] = {}

    @firestore.transactional
    def _apply(transaction: Any) -> None:
        doc_snap = ref.get(transaction=transaction)
        if not getattr(doc_snap, "exists", False):
            raise PaymentActionError("ORDER_NOT_FOUND", "Payment order not found.", status_code=404)
        data = doc_snap.to_dict() or {}
        if _as_str(data.get("uid")) != uid:
            raise PaymentActionError("ORDER_NOT_FOUND", "Payment order not found.", status_code=404)

        doc_status = _as_str(data.get("status")) or "INITIATED"
        doc_utr = _as_str(data.get("transactionReference"))
        if doc_status == "PENDING_ADMIN_VERIFICATION" and doc_utr == clean_utr:
            box["record"] = data
            return
        if doc_status == "PENDING_ADMIN_VERIFICATION":
            raise PaymentActionError(
                "UTR_ALREADY_SUBMITTED",
                "A UTR has already been submitted for this payment order.",
                status_code=409,
            )
        if not is_valid_transition(doc_status, "PENDING_ADMIN_VERIFICATION") or doc_status not in (
            "INITIATED",
            "ACTIVE",
        ):
            raise PaymentActionError(
                "INVALID_STATE",
                f"Cannot submit UTR while order is in status '{doc_status}'.",
                status_code=409,
            )

        s_snap = settlement_ref.get(transaction=transaction)
        if getattr(s_snap, "exists", False):
            raise PaymentActionError(
                "DUPLICATE_UTR",
                "This UTR reference has already been verified on another payment.",
                status_code=409,
            )

        u_snap = utr_claim_ref.get(transaction=transaction)
        if getattr(u_snap, "exists", False):
            claim_data = u_snap.to_dict() or {}
            if claim_data.get("status") != "REJECTED" and (
                _as_str(claim_data.get("uid")) != uid
                or _as_str(claim_data.get("orderId")) != order_id
            ):
                raise PaymentActionError(
                    "DUPLICATE_UTR",
                    "This UTR reference has already been submitted on another order.",
                    status_code=409,
                )

        history = list(data.get("verificationHistory") or [])
        history.append(
            {
                "action": "UTR_SUBMITTED",
                "actorUid": uid,
                "utr": clean_utr,
                "timestamp": now_iso,
            }
        )

        transaction.update(
            ref,
            {
                "status": "PENDING_ADMIN_VERIFICATION",
                "settlementStatus": "PENDING_ADMIN_VERIFICATION",
                "transactionReference": clean_utr,
                "utrSubmittedAt": firestore.SERVER_TIMESTAMP,
                "updatedAt": firestore.SERVER_TIMESTAMP,
                "verificationHistory": history,
            },
        )
        transaction.set(
            utr_claim_ref,
            {
                "uid": uid,
                "orderId": order_id,
                "utr": clean_utr,
                "status": "PENDING_ADMIN_VERIFICATION",
                "submittedAt": firestore.SERVER_TIMESTAMP,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            },
        )
        updated = dict(data)
        updated.update(
            {
                "status": "PENDING_ADMIN_VERIFICATION",
                "settlementStatus": "PENDING_ADMIN_VERIFICATION",
                "transactionReference": clean_utr,
                "utrSubmittedAt": now_iso,
                "updatedAt": now_iso,
                "verificationHistory": history,
            }
        )
        box["record"] = updated

    _apply(client.transaction())
    return to_public_payment(box["record"])


def read_payment(uid: str, order_id: str) -> dict[str, Any] | None:
    """Read one payment record for ``uid`` (``None`` when it does not exist)."""
    client = _get_firestore_client()
    snapshot = _payment_ref(client, uid, order_id).get()
    if not getattr(snapshot, "exists", False):
        return None
    return snapshot.to_dict() or {}


def list_user_payments(uid: str, limit: int = 10) -> list[dict[str, Any]]:
    """List the authenticated user's own payment records (newest first)."""
    client = _get_firestore_client()
    query = (
        client.collection(USERS_COLLECTION)
        .document(uid)
        .collection(PREMIUM_PAYMENTS_SUBCOLLECTION)
        .order_by("createdAt", direction="DESCENDING")
        .limit(limit)
    )
    return [snapshot.to_dict() or {} for snapshot in query.stream()]


# --- Webhook application ------------------------------------------------------


def record_webhook_event(
    *,
    event: str | None,
    delivery_id: str | None,
    payload: dict[str, Any],
) -> dict[str, Any]:
    """Validate and apply a verified YouPI-PG webhook event to the payment record.

    Trust checks (all reject on failure):
    merchant/order association via server-written metadata, cross-user rejection,
    matching payment id, amount and currency, and delivery-id deduplication. The
    update is transactional and idempotent. Premium is never activated here.
    """
    order_id = _as_str(payload.get("orderId"))
    payment_id = _as_str(payload.get("paymentId"))
    metadata = payload.get("metadata")
    metadata = metadata if isinstance(metadata, dict) else {}
    uid = _as_str(metadata.get(youpi_pg_service.PRODUCT_METADATA_KEY))

    if not order_id or not uid:
        raise PaymentValidationError(
            "UNKNOWN_ORDER", "Webhook is missing its order/user association."
        )
    if not delivery_id:
        raise PaymentValidationError(
            "MISSING_DELIVERY_ID", "Webhook is missing X-Gateway-Delivery-Id."
        )

    new_status = map_event_to_status(event)
    if new_status is None:
        raise PaymentValidationError("UNKNOWN_EVENT", f"Unsupported event: {event!r}.")

    client = _get_firestore_client()
    from firebase_admin import firestore

    ref = _payment_ref(client, uid, order_id)
    box: dict[str, Any] = {}

    @firestore.transactional
    def _apply(transaction: Any) -> None:
        snapshot = ref.get(transaction=transaction)
        if not getattr(snapshot, "exists", False):
            raise PaymentValidationError("UNKNOWN_ORDER", "No such payment order.")
        data = snapshot.to_dict() or {}

        if _as_str(data.get("uid")) != uid:
            raise PaymentValidationError(
                "CROSS_USER_EVENT", "Payment belongs to another user."
            )

        stored_payment_id = _as_str(data.get("paymentId"))
        if stored_payment_id and payment_id and stored_payment_id != payment_id:
            raise PaymentValidationError(
                "PAYMENT_ID_MISMATCH", "Payment id does not match the stored order."
            )

        reported_amount = _as_int(payload.get("amountPaise"))
        if reported_amount is None:
            reported_amount = _rupees_to_paise(payload.get("amount"))
        stored_amount = _as_int(data.get("amountPaise"))
        if reported_amount is None or reported_amount != stored_amount:
            raise PaymentValidationError("AMOUNT_MISMATCH", "Webhook amount mismatch.")

        currency = _as_str(payload.get("currency"))
        if currency and currency != _as_str(data.get("currency")):
            raise PaymentValidationError("CURRENCY_MISMATCH", "Webhook currency mismatch.")

        delivery_ids = list(data.get("deliveryIds") or [])
        if delivery_id in delivery_ids:
            box["duplicate"] = True
            box["status"] = _as_str(data.get("status"))
            return

        current_status = _as_str(data.get("status")) or "INITIATED"
        if STATUS_RANK.get(new_status, 0) < STATUS_RANK.get(current_status, 0):
            # Stale / replayed event carrying an older state: record the delivery id
            # (so its retries still deduplicate) but never downgrade the payment.
            transaction.update(
                ref,
                {
                    "deliveryIds": firestore.ArrayUnion([delivery_id]),
                    "lastWebhookAt": firestore.SERVER_TIMESTAMP,
                    "updatedAt": firestore.SERVER_TIMESTAMP,
                },
            )
            box["duplicate"] = False
            box["regressed"] = True
            box["status"] = current_status
            box["uid"] = uid
            box["orderId"] = order_id
            return

        update: dict[str, Any] = {
            "status": new_status,
            "observedStatus": (event or "").strip().upper(),
            "settlementStatus": resolve_settlement_status(event or "", payload),
            "deliveryIds": firestore.ArrayUnion([delivery_id]),
            "lastWebhookAt": firestore.SERVER_TIMESTAMP,
            "updatedAt": firestore.SERVER_TIMESTAMP,
        }
        if new_status != current_status:
            box["changed"] = True
        method = _as_str(payload.get("method"))
        if method:
            update["paymentMethod"] = method
        transaction_reference = _as_str(payload.get("utr"))
        if transaction_reference:
            update["transactionReference"] = transaction_reference

        transaction.update(ref, update)
        box["duplicate"] = False
        box["status"] = new_status
        box["uid"] = uid
        box["orderId"] = order_id

    _apply(client.transaction())

    if box.get("regressed"):
        logger.warning(
            "ignored stale payment event orderId=%s deliveryId=%s keptStatus=%s",
            order_id,
            delivery_id,
            box.get("status"),
        )

    # Stage B: fire the trusted activation boundary only on a genuine transition
    # *into* RECONCILED (verified bank settlement). A replayed RECONCILED event
    # (new delivery id, same state) never re-invokes it. If the settlement
    # reference is already bound to another account/order, activation is refused
    # and the payment is held for manual review rather than granted Premium.
    if box.get("changed") and box.get("status") == "RECONCILED":
        activation = stage_b_activation_hook(
            box.get("uid", uid),
            order_id=order_id,
            transaction_reference=_as_str(payload.get("utr")),
        )
        if (
            isinstance(activation, dict)
            and activation.get("outcome") == "duplicate_settlement"
        ):
            logger.warning(
                "duplicate settlement refused orderId=%s uid=%s", order_id, box.get("uid", uid)
            )
            _flag_duplicate_settlement(client, box.get("uid", uid), order_id)
            box["status"] = "MANUAL_REVIEW"

    return box


def stage_b_activation_hook(
    uid: str,
    *,
    order_id: str,
    transaction_reference: str | None,
) -> dict[str, Any]:
    """Activate Premium from a verified-settlement (``RECONCILED``) transition.

    This is the **only** place a payment event can activate Premium, and it runs
    exclusively on a genuine transition *into* ``RECONCILED`` — which YouPI-PG
    emits only after an operator imports a matching bank-statement line. A generic
    ``SUCCESS`` / ``OBSERVED_SUCCESS`` never reaches here.

    Delegates to the transactional, idempotent
    ``premium_service.activate_premium_subscription``, which also enforces a global
    cross-account uniqueness claim on the settlement reference, so one real payment
    can never activate two accounts. Returns the activation result so the caller
    can record a refused (duplicate) activation as manual review.
    """
    return premium_service.activate_premium_subscription(
        uid, order_id=order_id, transaction_reference=transaction_reference
    )


# --- Internal helpers ---------------------------------------------------------


def _payment_ref(client: Any, uid: str, order_id: str) -> Any:
    return (
        client.collection(USERS_COLLECTION)
        .document(uid)
        .collection(PREMIUM_PAYMENTS_SUBCOLLECTION)
        .document(order_id)
    )


def _flag_duplicate_settlement(client: Any, uid: str, order_id: str) -> None:
    """Hold a payment for manual review when its settlement reference was reused.

    The bank settlement was proven at the gateway, but the same UTR cannot be
    credited to a second account or order, so the payment is not granted Premium.
    """
    from firebase_admin import firestore

    _payment_ref(client, uid, order_id).update(
        {
            "status": "MANUAL_REVIEW",
            "activationOutcome": "duplicate_settlement",
            "updatedAt": firestore.SERVER_TIMESTAMP,
        }
    )


def _find_by_idempotency_key(client: Any, uid: str, key: str) -> dict[str, Any] | None:
    query = (
        client.collection(USERS_COLLECTION)
        .document(uid)
        .collection(PREMIUM_PAYMENTS_SUBCOLLECTION)
        .where("idempotencyKey", "==", key)
        .limit(5)
    )
    for snapshot in query.stream():
        data = snapshot.to_dict() or {}
        if data.get("checkoutUrl"):
            return data
    return None


def _order_response_from_record(record: dict[str, Any]) -> dict[str, Any]:
    status = _as_str(record.get("status")) or "INITIATED"
    return {
        "orderId": _as_str(record.get("orderId")),
        "paymentId": _as_str(record.get("paymentId")),
        "status": status,
        "amountPaise": _as_int(record.get("amountPaise")) or 0,
        "currency": _as_str(record.get("currency")) or "INR",
        "provider": _as_str(record.get("provider")) or "youpi_pg",
        "checkoutUrl": _as_str(record.get("checkoutUrl")),
        "paymentInstructions": _sanitize_payment_instructions(record.get("paymentInstructions")),
        "transactionReference": _as_str(record.get("transactionReference")),
        "utrSubmittedAt": _to_iso(record.get("utrSubmittedAt")),
        "createdAt": _to_iso(record.get("createdAt")),
        "message": status_message(status),
    }


_GATEWAY_STATUS_MAP = {
    "INITIATED": "INITIATED",
    "ACTIVE": "ACTIVE",
    "QUEUED": "ACTIVE",
    "PROCESSING": "ACTIVE",
}


def _map_gateway_status(value: Any) -> str:
    text = _as_str(value)
    if not text:
        return "INITIATED"
    return _GATEWAY_STATUS_MAP.get(text.upper(), "INITIATED")


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _as_str(value: Any) -> str | None:
    return value if isinstance(value, str) and value.strip() else None


def _as_int(value: Any) -> int | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, str) and value.strip().lstrip("-").isdigit():
        return int(value.strip())
    return None


def _rupees_to_paise(value: Any) -> int | None:
    if not isinstance(value, str):
        return None
    try:
        paise = round(float(value.strip()) * 100)
    except (TypeError, ValueError):
        return None
    return paise


def _to_iso(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, str):
        return value
    to_datetime = getattr(value, "to_datetime", None)
    if callable(to_datetime):
        try:
            return to_datetime(UTC).isoformat()
        except Exception:  # noqa: BLE001 - tolerate unexpected sentinel values
            return None
    return None
