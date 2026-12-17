"""Trusted, user-level Premium entitlement logic.

The entitlement is workspace-independent and lives at
``users/{uid}/subscription/current``. It is written **only** here (backend, via
the Firebase Admin SDK, which bypasses Firestore security rules). Clients can
read their own entitlement but can never create, modify or delete it
(see ``infrastructure/firebase/firestore.rules``).

``activate_premium_subscription`` is the single trusted activation boundary. It is
called **only** after YouPI-PG has proven bank settlement — i.e. a genuine
transition into ``RECONCILED`` produced by an admin bank-statement import (see
``premium_payment_service.stage_b_activation_hook`` and ``ARCHITECTURE.md`` §11).
A generic ``SUCCESS`` / ``OBSERVED_SUCCESS`` webhook never activates Premium.

Activation is transactional and idempotent, and additionally enforces a global,
cross-account uniqueness claim on the bank settlement reference (the UTR), so a
single real payment can never activate more than one account. The audit trail for
an activation is written to ``users/{uid}/premium-activations/{orderId}`` — a
distinct path from the server-owned payment record, which is never overwritten.
"""

from __future__ import annotations

import hashlib
import hmac
import os
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal

from fastapi import Depends, HTTPException, status

from authentication.firebase_auth import require_firebase_claims

# --- Canonical Premium configuration (mirrors @max/types) ---------------------

USERS_COLLECTION = "users"
SUBSCRIPTION_SUBCOLLECTION = "subscription"
CURRENT_SUBSCRIPTION_DOC_ID = "current"
PREMIUM_PAYMENTS_SUBCOLLECTION = "premium-payments"
# Audit trail for successful activations. Deliberately a *separate* subcollection
# from ``premium-payments`` so an activation can never overwrite the server-owned
# payment record (which owns the payment state machine).
PREMIUM_ACTIVATIONS_SUBCOLLECTION = "premium-activations"
# Global, cross-account uniqueness claims keyed by a hash of the bank settlement
# reference (UTR). One real payment may activate exactly one account.
PREMIUM_SETTLEMENTS_COLLECTION = "premium-settlements"
# Active UTR-claim reservations while manual UPI orders await admin review.
PREMIUM_UTR_CLAIMS_COLLECTION = "premium-utr-claims"
# Immutable server-side audit entries written when admins approve or reject UTRs.
PREMIUM_ADMIN_AUDIT_COLLECTION = "premium-admin-audit"

_VALID_PLANS = ("free", "premium")
_VALID_STATUSES = ("pending", "active", "expired", "refunded", "revoked")
_VALID_PROVIDERS = ("direct_upi", "youpi_pg")


@dataclass(frozen=True)
class PremiumConfig:
    """Single source of truth for the Premium offer (mirrors ``@max/types``)."""

    provider: str = "direct_upi"
    # Payment amount in the currency's minor unit (paise). 10000 paise = ₹100.
    amount: int = 10000
    currency: str = "INR"
    purchase_type: str = "one_time"


PREMIUM_CONFIG = PremiumConfig()

ActivationOutcome = Literal["activated", "already_active", "duplicate_settlement"]


class PremiumStorageUnavailable(RuntimeError):
    """Raised when trusted Firestore/Admin credentials are not configured."""


@dataclass(frozen=True)
class ActivationDecision:
    """Outcome of evaluating an activation request against the current record."""

    outcome: ActivationOutcome
    reason: str


# --- Pure entitlement logic (unit-testable without Firestore) -----------------


def free_subscription() -> dict[str, Any]:
    """Baseline entitlement returned when no subscription document exists."""
    return {
        "plan": "free",
        "status": "expired",
        "purchaseType": PREMIUM_CONFIG.purchase_type,
        "amount": PREMIUM_CONFIG.amount,
        "currency": PREMIUM_CONFIG.currency,
        "provider": PREMIUM_CONFIG.provider,
        "orderId": None,
        "transactionReference": None,
        "activatedAt": None,
        "updatedAt": None,
    }


def is_active_premium(subscription: dict[str, Any] | None) -> bool:
    """True only for a paid entitlement that is currently active."""
    if not subscription:
        return False
    return subscription.get("plan") == "premium" and subscription.get("status") == "active"


def decide_activation(
    existing: dict[str, Any] | None,
    *,
    order_id: str,
) -> ActivationDecision:
    """Decide, idempotently, whether an activation should be applied.

    - An already-active Premium is never rewritten, so retried or replayed
      payment events can never duplicate or reset an entitlement.
    - A fresh order activates only when the entitlement is not currently active.
    """
    if is_active_premium(existing):
        existing_order = (existing or {}).get("orderId")
        if existing_order and existing_order == order_id:
            return ActivationDecision(
                outcome="already_active",
                reason="Premium is already active for this order.",
            )
        return ActivationDecision(
            outcome="already_active",
            reason="Premium is already active; activation is a no-op.",
        )
    return ActivationDecision(
        outcome="activated",
        reason="Activating Premium for the verified purchase.",
    )


def build_subscription_payload(
    *,
    order_id: str,
    transaction_reference: str | None,
) -> dict[str, Any]:
    """Build the entitlement document body (timestamps added by the writer)."""
    return {
        "plan": "premium",
        "status": "active",
        "purchaseType": PREMIUM_CONFIG.purchase_type,
        "amount": PREMIUM_CONFIG.amount,
        "currency": PREMIUM_CONFIG.currency,
        "provider": PREMIUM_CONFIG.provider,
        "orderId": order_id,
        "transactionReference": transaction_reference,
    }


def normalize_subscription(data: dict[str, Any] | None) -> dict[str, Any]:
    """Coerce a raw Firestore document into the canonical entitlement shape."""
    if not data:
        return free_subscription()

    plan = data.get("plan") if data.get("plan") in _VALID_PLANS else "free"
    status = data.get("status") if data.get("status") in _VALID_STATUSES else "expired"
    provider = data.get("provider") if data.get("provider") in _VALID_PROVIDERS else PREMIUM_CONFIG.provider

    return {
        "plan": plan,
        "status": status,
        "purchaseType": PREMIUM_CONFIG.purchase_type,
        "amount": int(data.get("amount") or PREMIUM_CONFIG.amount),
        "currency": str(data.get("currency") or PREMIUM_CONFIG.currency),
        "provider": provider,
        "orderId": _as_optional_str(data.get("orderId")),
        "transactionReference": _as_optional_str(data.get("transactionReference")),
        "activatedAt": _to_iso(data.get("activatedAt")),
        "updatedAt": _to_iso(data.get("updatedAt")),
    }


# --- Activation gating (operator-controlled, pending YouPI-PG audit) ----------


def get_activation_key() -> str:
    """Operator-provisioned secret that enables the activation boundary."""
    return os.getenv("MAX_PREMIUM_ACTIVATION_KEY", "").strip()


def is_activation_enabled() -> bool:
    """True only when the operator has explicitly enabled activation."""
    return bool(get_activation_key())


def activation_key_matches(candidate: str | None) -> bool:
    """Constant-time comparison of the supplied activation key."""
    expected = get_activation_key()
    if not expected or not candidate:
        return False
    return hmac.compare_digest(expected, candidate)


# --- Trusted storage (Firebase Admin SDK) -------------------------------------


def _get_firestore_client() -> Any:
    """Return a trusted Firestore client or raise ``PremiumStorageUnavailable``.

    Reuses the single Firebase Admin app initialized by the authentication layer
    (``authentication.firebase_auth.get_firebase_admin_app``), which loads the
    service-account JSON or Application Default Credentials exactly once.
    """
    from authentication.firebase_auth import FirebaseAuthUnavailable, get_firebase_admin_app

    try:
        from firebase_admin import firestore
    except ImportError as exc:  # pragma: no cover - depends on deployment
        raise PremiumStorageUnavailable(
            "firebase-admin is not installed on the server (deployment requirement)."
        ) from exc

    try:
        get_firebase_admin_app()
    except FirebaseAuthUnavailable as exc:
        raise PremiumStorageUnavailable(str(exc)) from exc

    return firestore.client()


def _subscription_ref(client: Any, uid: str) -> Any:
    return (
        client.collection(USERS_COLLECTION)
        .document(uid)
        .collection(SUBSCRIPTION_SUBCOLLECTION)
        .document(CURRENT_SUBSCRIPTION_DOC_ID)
    )


def read_user_subscription(uid: str) -> dict[str, Any]:
    """Read the canonical entitlement for ``uid`` (free fallback when absent)."""
    client = _get_firestore_client()
    snapshot = _subscription_ref(client, uid).get()
    if not getattr(snapshot, "exists", False):
        return free_subscription()
    return normalize_subscription(snapshot.to_dict() or {})


def require_active_premium_user(
    auth_claims: dict[str, Any] = Depends(require_firebase_claims),
) -> dict[str, Any]:
    """FastAPI dependency enforcing an active server-verified Premium entitlement.

    Never trusts frontend headers, local storage, or request-body flags. Reads
    the authoritative ``users/{uid}/subscription/current`` document for the
    token-verified UID and fails closed when storage is unavailable or when the
    entitlement is missing, free, expired, refunded, or revoked.
    """
    uid = str(auth_claims["uid"])
    try:
        subscription = read_user_subscription(uid)
    except PremiumStorageUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "PREMIUM_STORAGE_UNAVAILABLE",
                "message": str(exc),
            },
        ) from exc

    if not is_active_premium(subscription):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "PREMIUM_REQUIRED",
                "message": "Advanced AI requires an active MAX Premium entitlement.",
            },
        )

    return {
        **auth_claims,
        "subscription": subscription,
    }


def settlement_claim_id(*, order_id: str, transaction_reference: str | None) -> str:
    """Deterministic id for the global settlement-reference uniqueness claim.

    Prefers the bank settlement reference (the UTR). When it is absent there is
    nothing to correlate across accounts, so the claim is scoped to the order —
    the same order can still never activate twice (idempotent activation).
    """
    reference = (transaction_reference or "").strip()
    basis = f"utr:{reference}" if reference else f"order:{order_id}"
    return hashlib.sha256(basis.encode("utf-8")).hexdigest()


def _settlement_claim_payload(
    *,
    uid: str,
    order_id: str,
    transaction_reference: str | None,
    server_timestamp: Any,
) -> dict[str, Any]:
    return {
        "uid": uid,
        "orderId": order_id,
        "transactionReference": transaction_reference,
        "claimedAt": server_timestamp,
    }


def activate_premium_subscription(
    uid: str,
    *,
    order_id: str,
    transaction_reference: str | None,
) -> dict[str, Any]:
    """Idempotently activate Premium for ``uid`` and record an audit entry.

    Returns ``{"outcome": ..., "subscription": ...}``. Outcomes:

    - ``activated`` — the entitlement was written.
    - ``already_active`` — a no-op (same order, or the entitlement is already active).
    - ``duplicate_settlement`` — the settlement reference is already bound to a
      *different* account or order; **no** entitlement is written. This is the
      cross-account guard that ensures one real payment activates one account.

    All reads/writes (entitlement, uniqueness claim, audit) happen in one Firestore
    transaction, so activation is atomic and safe under concurrent retries.
    """
    client = _get_firestore_client()
    from firebase_admin import firestore

    user_ref = client.collection(USERS_COLLECTION).document(uid)
    sub_ref = user_ref.collection(SUBSCRIPTION_SUBCOLLECTION).document(CURRENT_SUBSCRIPTION_DOC_ID)
    audit_ref = (
        user_ref.collection(PREMIUM_ACTIVATIONS_SUBCOLLECTION).document(order_id)
    )
    claim_ref = client.collection(PREMIUM_SETTLEMENTS_COLLECTION).document(
        settlement_claim_id(order_id=order_id, transaction_reference=transaction_reference)
    )

    outcome_box: dict[str, Any] = {}

    @firestore.transactional
    def _apply(transaction: Any) -> None:
        snapshot = sub_ref.get(transaction=transaction)
        existing = snapshot.to_dict() if getattr(snapshot, "exists", False) else None

        claim_snapshot = claim_ref.get(transaction=transaction)
        claim = claim_snapshot.to_dict() if getattr(claim_snapshot, "exists", False) else None

        # Cross-account / cross-order reuse of one settlement reference: refuse to
        # activate and leave any existing entitlement untouched.
        if claim is not None and (
            _as_optional_str(claim.get("uid")) != uid
            or _as_optional_str(claim.get("orderId")) != order_id
        ):
            outcome_box["outcome"] = "duplicate_settlement"
            outcome_box["subscription"] = normalize_subscription(existing or free_subscription())
            return

        decision = decide_activation(existing, order_id=order_id)

        if decision.outcome == "already_active":
            outcome_box["outcome"] = "already_active"
            outcome_box["subscription"] = normalize_subscription(existing or free_subscription())
            # Self-heal the claim for an idempotent replay of the same settled order.
            if claim is None:
                transaction.set(
                    claim_ref,
                    _settlement_claim_payload(
                        uid=uid,
                        order_id=order_id,
                        transaction_reference=transaction_reference,
                        server_timestamp=firestore.SERVER_TIMESTAMP,
                    ),
                )
            return

        payload = build_subscription_payload(
            order_id=order_id,
            transaction_reference=transaction_reference,
        )
        transaction.set(
            sub_ref,
            {
                **payload,
                "activatedAt": firestore.SERVER_TIMESTAMP,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            },
        )
        transaction.set(
            claim_ref,
            _settlement_claim_payload(
                uid=uid,
                order_id=order_id,
                transaction_reference=transaction_reference,
                server_timestamp=firestore.SERVER_TIMESTAMP,
            ),
        )
        transaction.set(
            audit_ref,
            {
                "uid": uid,
                "orderId": order_id,
                "transactionReference": transaction_reference,
                "provider": PREMIUM_CONFIG.provider,
                "amount": PREMIUM_CONFIG.amount,
                "currency": PREMIUM_CONFIG.currency,
                "status": "activated",
                "recordedAt": firestore.SERVER_TIMESTAMP,
            },
        )

        now = _now_iso()
        outcome_box["outcome"] = "activated"
        outcome_box["subscription"] = {**payload, "activatedAt": now, "updatedAt": now}

    _apply(client.transaction())
    return outcome_box


# --- Small helpers ------------------------------------------------------------


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _as_optional_str(value: Any) -> str | None:
    return value if isinstance(value, str) and value.strip() else None


def _to_iso(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, str):
        return value
    if isinstance(value, datetime):
        dt = value if value.tzinfo is not None else value.replace(tzinfo=UTC)
        return dt.isoformat()
    to_datetime = getattr(value, "to_datetime", None)
    if callable(to_datetime):
        try:
            dt = to_datetime(UTC)
            if isinstance(dt, datetime):
                return (dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)).isoformat()
            return dt.isoformat()
        except Exception:  # noqa: BLE001 - tolerate unexpected sentinel values
            return None
    return None
