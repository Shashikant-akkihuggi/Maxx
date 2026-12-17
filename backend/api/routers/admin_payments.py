"""Server-side administrator API for manual UPI payment verification.

Every route (except ``GET /access`` which checks whether the caller holds admin
authorization without exposing admin data) requires ``require_admin_user`` and
enforces atomic Firestore settlement transitions in ``admin_payment_service``.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from pydantic import BaseModel, Field

from api.routers.premium import SubscriptionPayload
from api.routers.premium_payments import PaymentRecordResponse
from authentication.firebase_auth import check_bearer_admin_status, require_admin_user
from services import admin_payment_service
from services.premium_service import PremiumStorageUnavailable

router = APIRouter(prefix="/premium/admin", tags=["premium-admin"])


class AdminAccessResponse(BaseModel):
    isAdmin: bool


class AdminPaymentReviewItem(PaymentRecordResponse):
    uid: str
    userEmail: str | None = None
    userDisplayName: str | None = None
    reviewedByUid: str | None = None
    reviewedByEmail: str | None = None


class AdminPaymentSummaryCounts(BaseModel):
    total: int
    pendingVerification: int
    approved: int
    rejected: int
    awaitingUtr: int


class AdminPaymentListResponse(BaseModel):
    payments: list[AdminPaymentReviewItem]
    counts: AdminPaymentSummaryCounts | None = None


class AdminAuditRecordResponse(BaseModel):
    id: str
    action: str
    uid: str
    orderId: str
    utr: str | None = None
    amountPaise: int | None = None
    currency: str | None = None
    adminUid: str | None = None
    adminEmail: str | None = None
    reason: str | None = None
    notes: str | None = None
    createdAt: str | None = None


class AdminAuditListResponse(BaseModel):
    audit: list[AdminAuditRecordResponse]


class AdminApproveRequest(BaseModel):
    notes: str | None = Field(default=None, max_length=500)


class AdminRejectRequest(BaseModel):
    reason: str = Field(min_length=1, max_length=500)


class AdminPaymentDecisionResponse(BaseModel):
    payment: AdminPaymentReviewItem
    subscription: SubscriptionPayload | None = None


def _storage_unavailable(exc: PremiumStorageUnavailable) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail={"code": "PREMIUM_STORAGE_UNAVAILABLE", "message": str(exc)},
    )


@router.get("/access", response_model=AdminAccessResponse)
def get_admin_access(
    authorization: str | None = Header(default=None),
) -> dict[str, bool]:
    """Return whether the authenticated caller has administrator verification access."""
    identity = check_bearer_admin_status(authorization)
    return {"isAdmin": bool(identity["isAdmin"])}


@router.get("/payments", response_model=AdminPaymentListResponse)
def list_admin_payments(
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=100, ge=1, le=200),
    _admin: dict[str, Any] = Depends(require_admin_user),
) -> dict[str, Any]:
    """List manual UPI and Premium payment orders for administrator review."""
    try:
        all_items = admin_payment_service.list_payment_reviews(limit=200, status_filter=None)
        counts = admin_payment_service.compute_payment_counts(all_items)
        if status_filter and status_filter.strip():
            clean = status_filter.strip()
            items = [item for item in all_items if item.get("status") == clean][:limit]
        else:
            items = all_items[:limit]
    except PremiumStorageUnavailable as exc:
        raise _storage_unavailable(exc) from exc
    return {"payments": items, "counts": counts}


@router.get("/audit", response_model=AdminAuditListResponse)
def list_admin_audit(
    limit: int = Query(default=100, ge=1, le=200),
    _admin: dict[str, Any] = Depends(require_admin_user),
) -> dict[str, Any]:
    """List permanent payment verification audit records."""
    try:
        audit = admin_payment_service.list_audit_records(limit=limit)
    except PremiumStorageUnavailable as exc:
        raise _storage_unavailable(exc) from exc
    return {"audit": audit}


@router.post(
    "/payments/{target_uid}/{order_id}/approve",
    response_model=AdminPaymentDecisionResponse,
)
def approve_admin_payment(
    target_uid: str,
    order_id: str,
    body: AdminApproveRequest | None = None,
    admin: dict[str, Any] = Depends(require_admin_user),
) -> dict[str, Any]:
    """Approve a verified manual payment order and atomically activate Premium."""
    try:
        return admin_payment_service.approve_payment(
            uid=target_uid,
            order_id=order_id,
            admin_uid=str(admin["uid"]),
            admin_email=admin.get("email"),
            notes=body.notes if body else None,
        )
    except admin_payment_service.AdminPaymentError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    except PremiumStorageUnavailable as exc:
        raise _storage_unavailable(exc) from exc


@router.post(
    "/payments/{target_uid}/{order_id}/reject",
    response_model=AdminPaymentDecisionResponse,
)
def reject_admin_payment(
    target_uid: str,
    order_id: str,
    body: AdminRejectRequest,
    admin: dict[str, Any] = Depends(require_admin_user),
) -> dict[str, Any]:
    """Reject an unverified payment claim with an explicit reason."""
    try:
        return admin_payment_service.reject_payment(
            uid=target_uid,
            order_id=order_id,
            admin_uid=str(admin["uid"]),
            admin_email=admin.get("email"),
            reason=body.reason,
        )
    except admin_payment_service.AdminPaymentError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    except PremiumStorageUnavailable as exc:
        raise _storage_unavailable(exc) from exc

