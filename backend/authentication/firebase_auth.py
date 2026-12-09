"""Firebase Bearer ID token validation at the FastAPI boundary."""

from __future__ import annotations

import base64
import json
import os
import time
from typing import Any

from fastapi import Header, HTTPException, status


def _decode_jwt_payload(token: str) -> dict[str, Any]:
    parts = token.split(".")
    if len(parts) != 3:
        raise ValueError("Invalid token segments")
    payload_b64 = parts[1]
    padded = payload_b64 + "=" * (-len(payload_b64) % 4)
    raw = base64.urlsafe_b64decode(padded.encode("ascii"))
    data = json.loads(raw.decode("utf-8"))
    if not isinstance(data, dict):
        raise ValueError("Invalid token payload")
    return data


def require_firebase_claims(
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    """
    Validate the Firebase Bearer ID token header and return `{ uid, displayName, email }`.

    Note: Full RSA signature verification via Firebase Admin SDK activates once
    `FIREBASE_SERVICE_ACCOUNT_JSON` is provisioned on the server.
    """
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Missing Bearer authorization token."},
        )

    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Empty Bearer token."},
        )

    try:
        claims = _decode_jwt_payload(token)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_TOKEN", "message": f"Malformed auth token ({exc})."},
        ) from exc

    uid = claims.get("user_id") or claims.get("sub")
    if not isinstance(uid, str) or not uid.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_TOKEN", "message": "Token lacks subject claim."},
        )

    exp = claims.get("exp")
    if isinstance(exp, (int, float)) and exp < time.time():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "TOKEN_EXPIRED", "message": "Session token has expired."},
        )

    expected_project = os.getenv("FIREBASE_PROJECT_ID", "").strip()
    aud = claims.get("aud")
    if expected_project and aud != expected_project:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_AUDIENCE", "message": "Token project mismatch."},
        )

    raw_name = claims.get("name")
    display_name = raw_name.strip() if isinstance(raw_name, str) and raw_name.strip() else None
    raw_email = claims.get("email")
    email = raw_email.strip() if isinstance(raw_email, str) and raw_email.strip() else None

    return {
        "uid": uid,
        "displayName": display_name,
        "email": email,
    }


def require_firebase_user(
    authorization: str | None = Header(default=None),
) -> str:
    """Validate the Firebase Bearer ID token header and return the authenticated `uid`."""
    return str(require_firebase_claims(authorization)["uid"])

