"""Server-side administrator review, rejection, and atomic settlement for manual UPI orders.

All admin mutations enforce server-verified admin identity (supplied by
``authentication.firebase_auth.require_admin_user``), strict ₹100 / INR checks,
global UTR uniqueness across accounts/orders, and single-transaction Firestore
commits across payment status, UTR/settlement claims, activation audit, admin
audit, and ``users/{uid}/subscription/current``.
"""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime
from typing import Any

from services import premium_payment_service, premium_service
from services.premium_payment_service import (
    PaymentActionError,
    _as_int,
    _as_str,
    _now_iso,
    _payment_ref,
    _sanitize_history,
    _to_iso,
    is_valid_transition,
    normalize_utr,
    to_public_payment,
)
from services.premium_service import (
    CURRENT_SUBSCRIPTION_DOC_ID,
    PREMIUM_ACTIVATIONS_SUBCOLLECTION,
    PREMIUM_ADMIN_AUDIT_COLLECTION,
    PREMIUM_PAYMENTS_SUBCOLLECTION,
    PREMIUM_SETTLEMENTS_COLLECTION,
    PREMIUM_UTR_CLAIMS_COLLECTION,
    SUBSCRIPTION_SUBCOLLECTION,
    USERS_COLLECTION,
    _get_firestore_client,
)

logger = logging.getLogger("max.premium.admin")

_MAX_REASON_LENGTH = 500
_MAX_NOTES_LENGTH = 500


class AdminPaymentError(RuntimeError):
    """Raised when an administrator payment review action violates an invariant."""

    def __init__(self, code: str, message: str, *, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.status_code = status_code


def _user_profile_summary(client: Any, uid: str, cache: dict[str, dict[str, Any]]) -> dict[str, Any]:
    if uid in cache:
        return cache[uid]
    info: dict[str, Any] = {"userEmail": None, "userDisplayName": None}
    try:
        snap = client.collection(USERS_COLLECTION).document(uid).get()
        if getattr(snap, "exists", False):
            data = snap.to_dict() or {}
            info["userEmail"] = _as_str(data.get("email"))
            info["userDisplayName"] = _as_str(data.get("displayName"))
    except Exception:  # noqa: BLE001 - best-effort enrichment only
        pass
    cache[uid] = info
    return info


def _to_admin_review_item(
    record: dict[str, Any],
    *,
    profile: dict[str, Any],
) -> dict[str, Any]:
    public = to_public_payment(record)
    raw_history = record.get("verificationHistory")
    history: list[dict[str, Any]] = []
    if isinstance(raw_history, list):
        for entry in raw_history:
            if not isinstance(entry, dict):
                continue
            action = _as_str(entry.get("action"))
            if not action:
                continue
            history.append(
                {
                    "action": action,
                    "actorUid": _as_str(entry.get("actorUid")),
                    "actorEmail": _as_str(entry.get("actorEmail")),
                    "utr": _as_str(entry.get("utr")),
                    "reason": _as_str(entry.get("reason")),
                    "notes": _as_str(entry.get("notes")),
                    "timestamp": _to_iso(entry.get("timestamp")),
                }
            )
    else:
        history = _sanitize_history(raw_history)

    return {
        **public,
        "uid": _as_str(record.get("uid")) or "",
        "userEmail": profile.get("userEmail"),
        "userDisplayName": profile.get("userDisplayName"),
        "reviewedByUid": _as_str(record.get("reviewedByUid")),
        "reviewedByEmail": _as_str(record.get("reviewedByEmail")),
        "verificationHistory": history,
    }


def list_payment_reviews(
    *,
    limit: int = 100,
    status_filter: str | None = None,
) -> list[dict[str, Any]]:
    """Return payment records across users for administrator verification review."""
    client = _get_firestore_client()
    profile_cache: dict[str, dict[str, Any]] = {}
    items: list[dict[str, Any]] = []

    target_status = _as_str(status_filter)
    for snap in client.collection_group(PREMIUM_PAYMENTS_SUBCOLLECTION).stream():
        data = snap.to_dict() or {}
        uid = _as_str(data.get("uid"))
        order_id = _as_str(data.get("orderId"))
        if not uid or not order_id:
            continue
        status = _as_str(data.get("status")) or "INITIATED"
        if target_status and status != target_status:
            continue
        profile = _user_profile_summary(client, uid, profile_cache)
        items.append(_to_admin_review_item(data, profile=profile))

    def _sort_key(item: dict[str, Any]) -> str:
        return (
            item.get("utrSubmittedAt")
            or item.get("updatedAt")
            or item.get("createdAt")
            or ""
        )

    items.sort(key=_sort_key, reverse=True)
    return items[:limit]


def compute_payment_counts(items: list[dict[str, Any]]) -> dict[str, int]:
    """Compute status summary counts across all payment review items."""
    pending_verification = 0
    approved = 0
    rejected = 0
    awaiting_utr = 0
    for item in items:
        st = _as_str(item.get("status")) or "INITIATED"
        if st in ("PENDING_ADMIN_VERIFICATION", "MANUAL_REVIEW"):
            pending_verification += 1
        elif st == "RECONCILED":
            approved += 1
        elif st in ("FAILED", "EXPIRED", "CANCELLED"):
            rejected += 1
        elif st in ("INITIATED", "ACTIVE"):
            awaiting_utr += 1
    return {
        "total": len(items),
        "pendingVerification": pending_verification,
        "approved": approved,
        "rejected": rejected,
        "awaitingUtr": awaiting_utr,
    }


def list_audit_records(*, limit: int = 100) -> list[dict[str, Any]]:
    """Return permanent verification audit entries from ``premium-admin-audit``."""
    client = _get_firestore_client()
    entries: list[dict[str, Any]] = []
    for snap in client.collection(PREMIUM_ADMIN_AUDIT_COLLECTION).stream():
        data = snap.to_dict() or {}
        doc_id = getattr(snap, "id", None) or f"{data.get('action', 'AUDIT')}-{data.get('orderId', '')}"
        entries.append(
            {
                "id": str(doc_id),
                "action": _as_str(data.get("action")) or "UNKNOWN",
                "uid": _as_str(data.get("uid")) or "",
                "orderId": _as_str(data.get("orderId")) or "",
                "utr": _as_str(data.get("utr")),
                "amountPaise": _as_int(data.get("amountPaise")),
                "currency": _as_str(data.get("currency")),
                "adminUid": _as_str(data.get("adminUid")),
                "adminEmail": _as_str(data.get("adminEmail")),
                "reason": _as_str(data.get("reason")),
                "notes": _as_str(data.get("notes")),
                "createdAt": _to_iso(data.get("createdAt")),
            }
        )
    entries.sort(key=lambda item: item.get("createdAt") or "", reverse=True)
    return entries[:limit]


def approve_payment(
    *,
    uid: str,
    order_id: str,
    admin_uid: str,
    admin_email: str | None = None,
    notes: str | None = None,
) -> dict[str, Any]:
    """Verify invariants and atomically settle + activate Premium for ``uid``."""
    clean_notes = _as_str(notes)
    if clean_notes and len(clean_notes) > _MAX_NOTES_LENGTH:
        raise AdminPaymentError(
            "INVALID_NOTES", "Verification notes exceed maximum length.", status_code=400
        )

    client = _get_firestore_client()
    from firebase_admin import firestore

    payment_ref = _payment_ref(client, uid, order_id)
    user_ref = client.collection(USERS_COLLECTION).document(uid)
    sub_ref = user_ref.collection(SUBSCRIPTION_SUBCOLLECTION).document(CURRENT_SUBSCRIPTION_DOC_ID)
    activation_audit_ref = user_ref.collection(PREMIUM_ACTIVATIONS_SUBCOLLECTION).document(order_id)
    admin_audit_id = f"approve-{order_id}-{uuid.uuid4().hex[:12]}"
    admin_audit_ref = client.collection(PREMIUM_ADMIN_AUDIT_COLLECTION).document(admin_audit_id)

    config = premium_service.PREMIUM_CONFIG
    now_iso = _now_iso()
    box: dict[str, Any] = {}

    @firestore.transactional
    def _apply(transaction: Any) -> None:
        pay_snap = payment_ref.get(transaction=transaction)
        if not getattr(pay_snap, "exists", False):
            raise AdminPaymentError("ORDER_NOT_FOUND", "Payment order not found.", status_code=404)
        data = pay_snap.to_dict() or {}

        if _as_str(data.get("uid")) != uid:
            raise AdminPaymentError(
                "UID_MISMATCH", "Payment order does not belong to this user.", status_code=400
            )

        amount_paise = _as_int(data.get("amountPaise"))
        currency = _as_str(data.get("currency")) or "INR"
        if amount_paise != config.amount or currency != config.currency:
            raise AdminPaymentError(
                "WRONG_AMOUNT",
                f"Order amount must equal {config.amount} {config.currency}.",
                status_code=400,
            )

        current_status = _as_str(data.get("status")) or "INITIATED"
        if current_status == "RECONCILED":
            raise AdminPaymentError(
                "ALREADY_APPROVED",
                "This payment order has already been approved.",
                status_code=409,
            )
        if current_status not in ("PENDING_ADMIN_VERIFICATION", "MANUAL_REVIEW") or not is_valid_transition(
            current_status, "RECONCILED"
        ):
            raise AdminPaymentError(
                "INVALID_STATE",
                f"Order in status '{current_status}' cannot be approved.",
                status_code=409,
            )

        try:
            utr = normalize_utr(data.get("transactionReference"))
        except PaymentActionError as exc:
            raise AdminPaymentError(
                "MISSING_UTR",
                "Order lacks a valid 12-digit numeric UTR for settlement.",
                status_code=400,
            ) from exc

        claim_id = premium_service.settlement_claim_id(
            order_id=order_id, transaction_reference=utr
        )
        claim_ref = client.collection(PREMIUM_SETTLEMENTS_COLLECTION).document(claim_id)
        utr_claim_ref = client.collection(PREMIUM_UTR_CLAIMS_COLLECTION).document(claim_id)

        # Read all transaction dependencies before issuing any writes.
        claim_snap = claim_ref.get(transaction=transaction)
        utr_claim_snap = utr_claim_ref.get(transaction=transaction)
        sub_snap = sub_ref.get(transaction=transaction)

        if getattr(claim_snap, "exists", False):
            claim = claim_snap.to_dict() or {}
            if _as_str(claim.get("uid")) != uid or _as_str(claim.get("orderId")) != order_id:
                raise AdminPaymentError(
                    "DUPLICATE_UTR",
                    "This UTR has already been used to activate another account or order.",
                    status_code=409,
                )

        if getattr(utr_claim_snap, "exists", False):
            utr_claim = utr_claim_snap.to_dict() or {}
            if utr_claim.get("status") != "REJECTED" and (
                _as_str(utr_claim.get("uid")) != uid or _as_str(utr_claim.get("orderId")) != order_id
            ):
                raise AdminPaymentError(
                    "DUPLICATE_UTR",
                    "This UTR is already claimed by another payment order.",
                    status_code=409,
                )

        existing_sub = sub_snap.to_dict() if getattr(sub_snap, "exists", False) else None
        decision = premium_service.decide_activation(existing_sub, order_id=order_id)

        history = list(data.get("verificationHistory") or [])
        history.append(
            {
                "action": "APPROVED",
                "actorUid": admin_uid,
                "actorEmail": admin_email,
                "utr": utr,
                "notes": clean_notes,
                "timestamp": now_iso,
            }
        )

        transaction.update(
            payment_ref,
            {
                "status": "RECONCILED",
                "settlementStatus": premium_payment_service.SETTLEMENT_RECONCILED,
                "verificationSource": "admin_manual_approval",
                "reviewedByUid": admin_uid,
                "reviewedByEmail": admin_email,
                "reviewedAt": firestore.SERVER_TIMESTAMP,
                "updatedAt": firestore.SERVER_TIMESTAMP,
                "verificationHistory": history,
            },
        )
        transaction.set(
            claim_ref,
            {
                "uid": uid,
                "orderId": order_id,
                "transactionReference": utr,
                "amount": config.amount,
                "currency": config.currency,
                "verificationSource": "admin_manual_approval",
                "approvedByUid": admin_uid,
                "claimedAt": firestore.SERVER_TIMESTAMP,
            },
        )
        transaction.set(
            utr_claim_ref,
            {
                "uid": uid,
                "orderId": order_id,
                "utr": utr,
                "status": "APPROVED",
                "approvedByUid": admin_uid,
                "updatedAt": firestore.SERVER_TIMESTAMP,
            },
        )

        if decision.outcome == "activated":
            sub_payload = premium_service.build_subscription_payload(
                order_id=order_id,
                transaction_reference=utr,
            )
            transaction.set(
                sub_ref,
                {
                    **sub_payload,
                    "activatedAt": firestore.SERVER_TIMESTAMP,
                    "updatedAt": firestore.SERVER_TIMESTAMP,
                },
            )
            resulting_sub = {**sub_payload, "activatedAt": now_iso, "updatedAt": now_iso}
        else:
            resulting_sub = premium_service.normalize_subscription(existing_sub)

        transaction.set(
            activation_audit_ref,
            {
                "uid": uid,
                "orderId": order_id,
                "transactionReference": utr,
                "provider": config.provider,
                "amount": config.amount,
                "currency": config.currency,
                "status": decision.outcome,
                "approvedByUid": admin_uid,
                "verificationSource": "admin_manual_approval",
                "recordedAt": firestore.SERVER_TIMESTAMP,
            },
        )
        transaction.set(
            admin_audit_ref,
            {
                "action": "APPROVED",
                "uid": uid,
                "orderId": order_id,
                "utr": utr,
                "amountPaise": config.amount,
                "currency": config.currency,
                "adminUid": admin_uid,
                "adminEmail": admin_email,
                "notes": clean_notes,
                "createdAt": firestore.SERVER_TIMESTAMP,
            },
        )

        updated_record = dict(data)
        updated_record.update(
            {
                "status": "RECONCILED",
                "settlementStatus": premium_payment_service.SETTLEMENT_RECONCILED,
                "reviewedByUid": admin_uid,
                "reviewedByEmail": admin_email,
                "reviewedAt": now_iso,
                "updatedAt": now_iso,
                "verificationHistory": history,
            }
        )
        box["record"] = updated_record
        box["subscription"] = resulting_sub

    _apply(client.transaction())
    profile = _user_profile_summary(client, uid, {})
    logger.info("admin payment approved uid=%s orderId=%s adminUid=%s", uid, order_id, admin_uid)
    return {
        "payment": _to_admin_review_item(box["record"], profile=profile),
        "subscription": box["subscription"],
    }


def reject_payment(
    *,
    uid: str,
    order_id: str,
    admin_uid: str,
    reason: str,
    admin_email: str | None = None,
) -> dict[str, Any]:
    """Reject a pending payment claim, recording the reason without activating Premium."""
    clean_reason = _as_str(reason)
    if not clean_reason:
        raise AdminPaymentError(
            "INVALID_REASON", "A rejection reason is required.", status_code=400
        )
    if len(clean_reason) > _MAX_REASON_LENGTH:
        raise AdminPaymentError(
            "INVALID_REASON", "Rejection reason exceeds maximum length.", status_code=400
        )

    client = _get_firestore_client()
    from firebase_admin import firestore

    payment_ref = _payment_ref(client, uid, order_id)
    admin_audit_id = f"reject-{order_id}-{uuid.uuid4().hex[:12]}"
    admin_audit_ref = client.collection(PREMIUM_ADMIN_AUDIT_COLLECTION).document(admin_audit_id)
    now_iso = _now_iso()
    box: dict[str, Any] = {}

    @firestore.transactional
    def _apply(transaction: Any) -> None:
        pay_snap = payment_ref.get(transaction=transaction)
        if not getattr(pay_snap, "exists", False):
            raise AdminPaymentError("ORDER_NOT_FOUND", "Payment order not found.", status_code=404)
        data = pay_snap.to_dict() or {}
        if _as_str(data.get("uid")) != uid:
            raise AdminPaymentError(
                "UID_MISMATCH", "Payment order does not belong to this user.", status_code=400
            )

        current_status = _as_str(data.get("status")) or "INITIATED"
        if current_status == "RECONCILED":
            raise AdminPaymentError(
                "ALREADY_APPROVED",
                "An already approved payment cannot be rejected.",
                status_code=409,
            )
        if current_status not in ("PENDING_ADMIN_VERIFICATION", "MANUAL_REVIEW") or not is_valid_transition(
            current_status, "FAILED"
        ):
            raise AdminPaymentError(
                "INVALID_STATE",
                f"Order in status '{current_status}' cannot be rejected.",
                status_code=409,
            )

        utr = _as_str(data.get("transactionReference"))
        utr_claim_ref = None
        utr_claim_snap = None
        settlement_snap = None
        if utr:
            claim_id = premium_service.settlement_claim_id(
                order_id=order_id, transaction_reference=utr
            )
            utr_claim_ref = client.collection(PREMIUM_UTR_CLAIMS_COLLECTION).document(claim_id)
            settlement_ref = client.collection(PREMIUM_SETTLEMENTS_COLLECTION).document(claim_id)
            utr_claim_snap = utr_claim_ref.get(transaction=transaction)
            settlement_snap = settlement_ref.get(transaction=transaction)

        history = list(data.get("verificationHistory") or [])
        history.append(
            {
                "action": "REJECTED",
                "actorUid": admin_uid,
                "actorEmail": admin_email,
                "utr": utr,
                "reason": clean_reason,
                "timestamp": now_iso,
            }
        )

        transaction.update(
            payment_ref,
            {
                "status": "FAILED",
                "settlementStatus": "REJECTED",
                "rejectionReason": clean_reason,
                "verificationSource": "admin_manual_rejection",
                "reviewedByUid": admin_uid,
                "reviewedByEmail": admin_email,
                "reviewedAt": firestore.SERVER_TIMESTAMP,
                "updatedAt": firestore.SERVER_TIMESTAMP,
                "verificationHistory": history,
            },
        )
        if (
            utr_claim_ref is not None
            and getattr(utr_claim_snap, "exists", False)
            and not getattr(settlement_snap, "exists", False)
        ):
            claim_data = utr_claim_snap.to_dict() or {}
            if _as_str(claim_data.get("uid")) == uid and _as_str(claim_data.get("orderId")) == order_id:
                transaction.update(
                    utr_claim_ref,
                    {
                        "status": "REJECTED",
                        "rejectedByUid": admin_uid,
                        "rejectionReason": clean_reason,
                        "updatedAt": firestore.SERVER_TIMESTAMP,
                    },
                )

        transaction.set(
            admin_audit_ref,
            {
                "action": "REJECTED",
                "uid": uid,
                "orderId": order_id,
                "utr": utr,
                "adminUid": admin_uid,
                "adminEmail": admin_email,
                "reason": clean_reason,
                "createdAt": firestore.SERVER_TIMESTAMP,
            },
        )

        updated_record = dict(data)
        updated_record.update(
            {
                "status": "FAILED",
                "settlementStatus": "REJECTED",
                "rejectionReason": clean_reason,
                "reviewedByUid": admin_uid,
                "reviewedByEmail": admin_email,
                "reviewedAt": now_iso,
                "updatedAt": now_iso,
                "verificationHistory": history,
            }
        )
        box["record"] = updated_record

    _apply(client.transaction())
    profile = _user_profile_summary(client, uid, {})
    logger.info("admin payment rejected uid=%s orderId=%s adminUid=%s", uid, order_id, admin_uid)
    return {"payment": _to_admin_review_item(box["record"], profile=profile)}

