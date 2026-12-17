"""MAX Premium payment API — YouPI-PG checkout + secure webhook.

Endpoints (all under ``/premium/payments``):

- ``POST /orders``   — authenticated; creates a server-owned order and returns the
  YouPI-PG ``checkoutUrl``. The amount/currency come from the canonical Premium
  config, never from the client.
- ``GET  /{orderId}`` — authenticated; returns the caller's own verified status.
- ``GET  ""``         — authenticated; lists the caller's own recent payments.
- ``POST /webhook``  — unauthenticated by token, verified by HMAC-SHA256 over the
  raw body; records the observed payment outcome.

The webhook never activates Premium on an observed success. Premium activates only
on a genuine ``RECONCILED`` transition — the bank-statement settlement truth — via
``premium_payment_service.stage_b_activation_hook`` (see ARCHITECTURE.md §11).
"""

from __future__ import annotations

import json
import logging
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from pydantic import BaseModel, Field

from authentication.firebase_auth import require_firebase_user
from services import payment_config, premium_payment_service, youpi_pg_service
from services.premium_service import PremiumStorageUnavailable

logger = logging.getLogger("max.premium.payments")

router = APIRouter(prefix="/premium/payments", tags=["premium-payments"])

_MAX_IDEMPOTENCY_KEY_LENGTH = 200


class PaymentInstructionsResponse(BaseModel):
    payeeVpa: str
    payeeName: str
    upiUri: str | None = None
    qrSvg: str | None = None
    amount: str
    currency: str


class VerificationHistoryEntryResponse(BaseModel):
    action: str
    actorUid: str | None = None
    actorEmail: str | None = None
    utr: str | None = None
    reason: str | None = None
    notes: str | None = None
    timestamp: str | None = None


class PaymentOrderResponse(BaseModel):
    orderId: str
    paymentId: str | None = None
    status: str
    amountPaise: int
    currency: str
    provider: str
    checkoutUrl: str | None = None
    paymentInstructions: PaymentInstructionsResponse | None = None
    transactionReference: str | None = None
    utrSubmittedAt: str | None = None
    createdAt: str | None = None
    message: str


class PaymentRecordResponse(BaseModel):
    orderId: str | None = None
    paymentId: str | None = None
    status: str
    amountPaise: int
    currency: str
    provider: str
    observedStatus: str | None = None
    settlementStatus: str | None = None
    paymentMethod: str | None = None
    transactionReference: str | None = None
    utrSubmittedAt: str | None = None
    rejectionReason: str | None = None
    reviewedAt: str | None = None
    paymentInstructions: PaymentInstructionsResponse | None = None
    verificationHistory: list[VerificationHistoryEntryResponse] = []
    createdAt: str | None = None
    updatedAt: str | None = None
    lastWebhookAt: str | None = None


class SubmitUtrRequest(BaseModel):
    utr: str = Field(min_length=1, max_length=64)


class PaymentStatusResponse(BaseModel):
    payment: PaymentRecordResponse


class PaymentListResponse(BaseModel):
    payments: list[PaymentRecordResponse]


class WebhookResponse(BaseModel):
    received: bool
    duplicate: bool
    status: str | None = None


def _storage_unavailable(exc: PremiumStorageUnavailable) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail={"code": "PREMIUM_STORAGE_UNAVAILABLE", "message": str(exc)},
    )


@router.post("/orders", response_model=PaymentOrderResponse, status_code=status.HTTP_201_CREATED)
def create_payment_order(
    request: Request,
    uid: str = Depends(require_firebase_user),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
) -> dict[str, Any]:
    """Initiate a MAX Premium checkout for the authenticated user.

    The Firebase UID comes exclusively from the verified Bearer token; any UID in
    a request body is ignored (the body accepts none). The order id is generated
    server-side and is unique and unpredictable.
    """
    if not payment_config.is_payment_integration_enabled():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "PAYMENT_INTEGRATION_DISABLED",
                "message": "Premium checkout is not enabled on this deployment.",
            },
        )

    key = idempotency_key.strip() if idempotency_key else None
    if key and len(key) > _MAX_IDEMPOTENCY_KEY_LENGTH:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_IDEMPOTENCY_KEY", "message": "Idempotency-Key too long."},
        )

    return_url = payment_config.resolve_return_url(request.headers.get("origin"))

    try:
        result = premium_payment_service.create_premium_order(
            uid=uid,
            return_url=return_url,
            idempotency_key=key,
        )
    except youpi_pg_service.YouPiPgError as exc:
        logger.warning(
            "payment create failed code=%s provider_status=%s provider_code=%s",
            exc.code,
            exc.status_code,
            exc.provider_code or "-",
        )
        code = (
            status.HTTP_503_SERVICE_UNAVAILABLE
            if exc.code == "PROVIDER_UNAVAILABLE"
            else status.HTTP_502_BAD_GATEWAY
        )
        raise HTTPException(
            status_code=code,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    except PremiumStorageUnavailable as exc:
        raise _storage_unavailable(exc) from exc

    logger.info(
        "payment order created orderId=%s paymentId=%s",
        result["orderId"],
        result.get("paymentId"),
    )
    return result


@router.post(
    "/orders/{order_id}/utr",
    response_model=PaymentStatusResponse,
    status_code=status.HTTP_200_OK,
)
def submit_order_utr(
    order_id: str,
    body: SubmitUtrRequest,
    uid: str = Depends(require_firebase_user),
) -> dict[str, Any]:
    """Record a user-submitted 12-digit UTR and place the order in admin review.

    Never activates Premium and never lets a user modify their own status
    beyond submitting a UTR claim on an open order.
    """
    try:
        payment = premium_payment_service.submit_user_utr(
            uid=uid,
            order_id=order_id,
            utr=body.utr,
        )
    except premium_payment_service.PaymentActionError as exc:
        logger.warning("utr submission rejected code=%s orderId=%s", exc.code, order_id)
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    except youpi_pg_service.YouPiPgError as exc:
        logger.warning(
            "utr submission gateway failed code=%s provider_status=%s provider_code=%s",
            exc.code,
            exc.status_code,
            exc.provider_code or "-",
        )
        code = (
            status.HTTP_503_SERVICE_UNAVAILABLE
            if exc.code == "PROVIDER_UNAVAILABLE"
            else status.HTTP_502_BAD_GATEWAY
        )
        raise HTTPException(
            status_code=code,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    except PremiumStorageUnavailable as exc:
        raise _storage_unavailable(exc) from exc

    logger.info("utr submitted orderId=%s status=%s", order_id, payment.get("status"))
    return {"payment": payment}


@router.post("/webhook", response_model=WebhookResponse, status_code=status.HTTP_200_OK)
async def youpi_pg_webhook(
    request: Request,
    x_gateway_signature: str | None = Header(default=None, alias="X-Gateway-Signature"),
    x_gateway_signature_v2: str | None = Header(default=None, alias="X-Gateway-Signature-V2"),
    x_gateway_delivery_id: str | None = Header(default=None, alias="X-Gateway-Delivery-Id"),
    x_gateway_timestamp: str | None = Header(default=None, alias="X-Gateway-Timestamp"),
    x_gateway_event: str | None = Header(default=None, alias="X-Gateway-Event"),
) -> dict[str, Any]:
    """Receive a YouPI-PG webhook and record the observed outcome.

    Security-critical: the original raw body is verified against the YouPI-PG
    HMAC-SHA256 signature before any parsing, and only then validated and applied
    transactionally. A browser redirect is never accepted as proof of payment.
    """
    raw_body = await request.body()
    config = payment_config.load_youpi_pg_config()

    verification = premium_payment_service.verify_webhook_signature(
        raw_body=raw_body,
        secret=config.webhook_secret,
        signature=x_gateway_signature,
        signature_v2=x_gateway_signature_v2,
        timestamp=x_gateway_timestamp,
    )
    if not verification.ok:
        logger.warning("webhook rejected reason=%s", verification.reason)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_SIGNATURE",
                "reason": verification.reason,
                "message": "Webhook signature verification failed.",
            },
        )

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except (ValueError, UnicodeDecodeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_PAYLOAD", "message": "Malformed webhook body."},
        ) from exc
    if not isinstance(payload, dict):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_PAYLOAD", "message": "Webhook body must be a JSON object."},
        )

    event = x_gateway_event or payload.get("event")
    delivery_id = x_gateway_delivery_id or payload.get("deliveryId")

    try:
        result = premium_payment_service.record_webhook_event(
            event=event if isinstance(event, str) else None,
            delivery_id=delivery_id if isinstance(delivery_id, str) else None,
            payload=payload,
        )
    except premium_payment_service.PaymentValidationError as exc:
        logger.warning("webhook rejected code=%s deliveryId=%s", exc.code, delivery_id)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    except PremiumStorageUnavailable as exc:
        raise _storage_unavailable(exc) from exc

    logger.info(
        "webhook accepted orderId=%s deliveryId=%s status=%s duplicate=%s",
        payload.get("orderId"),
        delivery_id,
        result.get("status"),
        result.get("duplicate"),
    )
    return {
        "received": True,
        "duplicate": bool(result.get("duplicate")),
        "status": result.get("status"),
    }


@router.get("", response_model=PaymentListResponse)
def list_payments(
    uid: str = Depends(require_firebase_user),
    limit: int = Query(default=10, ge=1, le=50),
) -> dict[str, Any]:
    """List the authenticated user's own recent payment records (safe fields)."""
    try:
        records = premium_payment_service.list_user_payments(uid, limit=limit)
    except PremiumStorageUnavailable as exc:
        raise _storage_unavailable(exc) from exc
    return {"payments": [premium_payment_service.to_public_payment(record) for record in records]}


@router.get("/{order_id}", response_model=PaymentStatusResponse)
def get_payment_status(
    order_id: str,
    uid: str = Depends(require_firebase_user),
) -> dict[str, Any]:
    """Return the caller's own payment status (never anyone else's)."""
    try:
        record = premium_payment_service.read_payment(uid, order_id)
    except PremiumStorageUnavailable as exc:
        raise _storage_unavailable(exc) from exc
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "PAYMENT_NOT_FOUND", "message": "Payment not found."},
        )
    return {"payment": premium_payment_service.to_public_payment(record)}
