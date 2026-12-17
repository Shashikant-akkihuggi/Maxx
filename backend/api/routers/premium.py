"""Global Premium entitlement API.

Premium is a **user-level** entitlement keyed by the verified Firebase UID — never
by a workspace. It therefore behaves identically in every workspace type (pre-built,
student, professional, developer, entrepreneur, personal-life, blank and custom).

The response shapes mirror ``@max/contracts`` (``PremiumEntitlementResponse``).

Automatic activation happens out-of-band on a verified ``RECONCILED`` settlement
event (see ``services/premium_payment_service.stage_b_activation_hook``).
``POST /premium/activate`` is an additional operator-only, idempotent activation
boundary: it is inert (HTTP 503) until an operator provisions
``MAX_PREMIUM_ACTIVATION_KEY`` and always derives the target UID from the verified
auth token — never from the request body.
"""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field

from authentication.firebase_auth import require_firebase_user
from services import premium_service

router = APIRouter(prefix="/premium", tags=["premium"])


class SubscriptionPayload(BaseModel):
    plan: Literal["free", "premium"]
    status: Literal["pending", "active", "expired", "refunded", "revoked"]
    purchaseType: Literal["one_time"]
    amount: int
    currency: str
    provider: Literal["direct_upi", "youpi_pg"]
    orderId: str | None = None
    transactionReference: str | None = None
    activatedAt: str | None = None
    updatedAt: str | None = None


class PremiumEntitlementResponse(BaseModel):
    subscription: SubscriptionPayload


class PremiumActivationRequest(BaseModel):
    """Operator-only payload for the trusted activation boundary.

    No YouPI-PG field is interpreted here; these are the auditable identifiers a
    verified payment event will supply once the YouPI-PG audit lands.
    """

    orderId: str = Field(min_length=1, max_length=200)
    transactionReference: str | None = Field(default=None, max_length=200)


class PremiumActivationResponse(BaseModel):
    outcome: Literal["activated", "already_active", "duplicate_settlement"]
    subscription: SubscriptionPayload


def _get_entitlement(uid: str) -> dict[str, Any]:
    try:
        return premium_service.read_user_subscription(uid)
    except premium_service.PremiumStorageUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "PREMIUM_STORAGE_UNAVAILABLE",
                "message": str(exc),
            },
        ) from exc


@router.get("/entitlement", response_model=PremiumEntitlementResponse)
def get_entitlement(
    uid: str = Depends(require_firebase_user),
) -> dict[str, Any]:
    """Return the authenticated user's Premium entitlement (free when absent).

    The UID is derived from the verified auth token, so a caller can only ever
    read their own entitlement.
    """
    return {"subscription": _get_entitlement(uid)}


@router.post("/activate", response_model=PremiumActivationResponse)
def activate_premium(
    payload: PremiumActivationRequest,
    uid: str = Depends(require_firebase_user),
    x_max_activation_key: str | None = Header(default=None),
) -> dict[str, Any]:
    """Trusted, idempotent Premium activation — operator-gated, not client-callable.

    Disabled (HTTP 503) until ``MAX_PREMIUM_ACTIVATION_KEY`` is provisioned. This is
    a manual operator escape hatch; automatic activation on a verified settlement
    happens out-of-band via ``stage_b_activation_hook``. The frontend never calls
    this, the target UID comes from the verified token (never the body), repeat
    orders are no-ops, and a settlement reference already used by another account is
    refused (``duplicate_settlement``).
    """
    if not premium_service.is_activation_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "PREMIUM_ACTIVATION_DISABLED",
                "message": (
                    "Premium activation is disabled pending the YouPI-PG "
                    "compatibility/security audit."
                ),
            },
        )

    if not premium_service.activation_key_matches(x_max_activation_key):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "FORBIDDEN",
                "message": "Invalid activation key.",
            },
        )

    try:
        result = premium_service.activate_premium_subscription(
            uid,
            order_id=payload.orderId,
            transaction_reference=payload.transactionReference,
        )
    except premium_service.PremiumStorageUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "PREMIUM_STORAGE_UNAVAILABLE",
                "message": str(exc),
            },
        ) from exc

    return result
