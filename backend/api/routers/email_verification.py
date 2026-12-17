"""MAX universal email verification API routes under `/auth/verification`."""

from __future__ import annotations

from fastapi import APIRouter, Header, HTTPException, status
from pydantic import BaseModel, Field

from authentication.firebase_auth import _extract_bearer_token, _verify_bearer_claims
from services.email_verification_service import (
    EmailVerificationError,
    EmailVerificationStorageUnavailable,
    confirm_max_verification_token,
    get_verification_status_for_claims,
    send_max_verification_email,
)

router = APIRouter(prefix="/auth/verification", tags=["auth-verification"])


class SendVerificationRequest(BaseModel):
    continueOrigin: str | None = Field(default=None, max_length=256)


class ConfirmVerificationRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)


def _storage_unavailable(exc: EmailVerificationStorageUnavailable) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail={"code": "VERIFICATION_STORAGE_UNAVAILABLE", "message": str(exc)},
    )


def _verification_error(exc: EmailVerificationError) -> HTTPException:
    headers = (
        {"Retry-After": str(exc.retry_after_seconds)}
        if exc.retry_after_seconds > 0
        else None
    )
    return HTTPException(
        status_code=exc.status_code,
        detail={
            "code": exc.code,
            "message": exc.message,
            "retryAfterSeconds": exc.retry_after_seconds,
        },
        headers=headers,
    )


@router.get("/status")
def verification_status(
    authorization: str | None = Header(default=None),
) -> dict[str, object]:
    """Return authoritative server-side MAX email verification state for the caller."""
    claims = _verify_bearer_claims(authorization)
    try:
        return get_verification_status_for_claims(claims)
    except EmailVerificationStorageUnavailable as exc:
        raise _storage_unavailable(exc) from exc
    except EmailVerificationError as exc:
        raise _verification_error(exc) from exc


@router.post("/send")
def send_verification(
    payload: SendVerificationRequest | None = None,
    authorization: str | None = Header(default=None),
) -> dict[str, object]:
    """Generate a single-use hashed token and send a MAX verification email."""
    raw_token = _extract_bearer_token(authorization)
    claims = _verify_bearer_claims(authorization)
    try:
        return send_max_verification_email(
            claims=claims,
            raw_id_token=raw_token,
            continue_origin=payload.continueOrigin if payload else None,
        )
    except EmailVerificationStorageUnavailable as exc:
        raise _storage_unavailable(exc) from exc
    except EmailVerificationError as exc:
        raise _verification_error(exc) from exc


@router.post("/confirm")
def confirm_verification(
    payload: ConfirmVerificationRequest,
    authorization: str | None = Header(default=None),
) -> dict[str, object]:
    """Consume a single-use verification token atomically after UID & email validation."""
    claims = _verify_bearer_claims(authorization)
    try:
        return confirm_max_verification_token(
            claims=claims,
            raw_token=payload.token,
        )
    except EmailVerificationStorageUnavailable as exc:
        raise _storage_unavailable(exc) from exc
    except EmailVerificationError as exc:
        raise _verification_error(exc) from exc

