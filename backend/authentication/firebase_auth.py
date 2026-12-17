"""Firebase ID-token verification at the FastAPI boundary.

Authenticated identity is established **only** by verifying a Firebase ID token
with the official Firebase Admin Python SDK
(``firebase_admin.auth.verify_id_token``). The SDK validates the RS256 signature
against Google's rotating public keys and enforces the token's expiration,
issuer (``https://securetoken.google.com/<project>``), audience (the Firebase
project id) and a non-empty subject (UID); revocation checking additionally
rejects tokens whose owner signed out or was disabled.

The previous implementation base64-decoded the JWT payload and trusted its claims
with no signature check. That was insecure and has been removed: an unverified
token is never used to establish identity, and a UID is never taken from a
request body.

Configuration (server-side only; never returned to a client):
- ``FIREBASE_SERVICE_ACCOUNT_JSON`` — the service-account key (JSON string).
- ``FIREBASE_PROJECT_ID``           — the expected Firebase project (audience).
- ``GOOGLE_APPLICATION_CREDENTIALS`` / workload identity / metadata — used via
  Application Default Credentials when no explicit key is supplied.

Failure handling is fail-closed: if Admin cannot be initialized or verification
cannot be performed, protected routes return ``503`` instead of trusting the
caller. Secrets are never logged or returned in a response.
"""

from __future__ import annotations

import json
import logging
import os
import threading
from typing import Any

from fastapi import Header, HTTPException, status

logger = logging.getLogger("max.auth")

_SERVICE_ACCOUNT_ENV = "FIREBASE_SERVICE_ACCOUNT_JSON"
_PROJECT_ID_ENV = "FIREBASE_PROJECT_ID"

# Revocation checking is on for every authenticated request: the backend's
# protected surface (entitlement, payments, AI coach, voice) is security-sensitive.
CHECK_REVOKED = True

_INIT_LOCK = threading.Lock()

# Credential-loading failures (missing/invalid Application Default Credentials or
# service account) surface as google-auth errors from *inside* the SDK during
# verification. They mean "cannot verify", so they must fail closed (503) instead
# of escaping as an unhandled 500. google-auth ships with firebase-admin, but the
# import is guarded defensively so a partial install still degrades to 401.
try:  # pragma: no cover - exercised via the real SDK / test doubles
    from google.auth.exceptions import GoogleAuthError as _GoogleAuthError

    _CREDENTIAL_ERRORS: tuple[type[BaseException], ...] = (_GoogleAuthError,)
except Exception:  # pragma: no cover - google-auth always present with firebase-admin
    _CREDENTIAL_ERRORS = ()


class FirebaseAuthUnavailable(RuntimeError):
    """Raised when Firebase Admin cannot be initialized or used to verify."""


class FirebaseTokenError(Exception):
    """A verified-identity failure that maps to HTTP 401."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def expected_project_id() -> str | None:
    """The Firebase project ID the backend must accept tokens for, if configured."""
    value = os.getenv(_PROJECT_ID_ENV, "").strip()
    return value or None


def get_firebase_admin_app() -> Any:
    """Return the single, process-wide Firebase Admin app, initializing it once.

    Reuses an existing default app when present. Credentials come from an explicit
    service-account JSON or Application Default Credentials. Raises
    ``FirebaseAuthUnavailable`` (never logging secrets) when initialization is not
    possible, so every caller can fail closed — including when the app cannot
    resolve a project ID (see ``_assert_project_id_resolvable``).
    """
    try:
        import firebase_admin
        from firebase_admin import credentials
    except ImportError as exc:  # pragma: no cover - deployment dependent
        raise FirebaseAuthUnavailable("firebase-admin is not installed on the server.") from exc

    try:
        app = firebase_admin.get_app()
    except ValueError:
        app = None  # No default app yet — initialize it below.

    if app is None:
        with _INIT_LOCK:
            try:
                app = firebase_admin.get_app()
            except ValueError:
                options: dict[str, Any] = {}
                project_id = expected_project_id()
                if project_id:
                    options["projectId"] = project_id

                raw = os.getenv(_SERVICE_ACCOUNT_ENV, "").strip()
                if raw:
                    try:
                        credential = credentials.Certificate(json.loads(raw))
                    except Exception as exc:  # noqa: BLE001 - surface as configuration error
                        raise FirebaseAuthUnavailable(
                            "FIREBASE_SERVICE_ACCOUNT_JSON is not valid service-account JSON."
                        ) from exc
                else:
                    try:
                        credential = credentials.ApplicationDefault()
                    except Exception as exc:  # noqa: BLE001 - surface as configuration error
                        raise FirebaseAuthUnavailable(
                            "No Firebase Admin credentials configured (set "
                            "FIREBASE_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS)."
                        ) from exc

                try:
                    app = firebase_admin.initialize_app(credential, options)
                except ValueError:
                    # Lost an initialization race with another thread.
                    app = firebase_admin.get_app()
                except Exception as exc:  # noqa: BLE001 - surface as configuration error
                    raise FirebaseAuthUnavailable(
                        "Firebase Admin initialization failed."
                    ) from exc

    _assert_project_id_resolvable(app)
    return app


def _assert_project_id_resolvable(app: Any) -> None:
    """Fail closed (503) unless the Admin app can resolve a project ID.

    The Admin SDK's ID-token verifier builds the expected issuer and audience from
    the project ID. With none resolvable it raises a bare ``ValueError`` that the
    boundary would otherwise misreport as a malformed *client* token (401). The
    project ID is resolved from ``FIREBASE_PROJECT_ID`` or the app's credentialed
    project (``app.project_id``); when neither yields one this is a server
    configuration error, so it maps to 503 with an actionable message. Signature
    verification is never weakened.
    """
    try:
        resolved = getattr(app, "project_id", None)
    except _CREDENTIAL_ERRORS as exc:
        raise FirebaseAuthUnavailable(
            "Firebase Admin credentials are missing or invalid."
        ) from exc
    except Exception as exc:  # noqa: BLE001 - credential resolution can raise anything
        raise FirebaseAuthUnavailable(
            "Firebase Admin project ID could not be resolved."
        ) from exc

    if resolved or expected_project_id():
        return
    raise FirebaseAuthUnavailable(
        "Firebase Admin has no project ID: set FIREBASE_PROJECT_ID or use a "
        "service-account credential that includes project_id."
    )


def verify_firebase_id_token(
    token: str,
    *,
    check_revoked: bool = CHECK_REVOKED,
) -> dict[str, Any]:
    """Verify a Firebase ID token and return its claims, or raise.

    Raises ``FirebaseTokenError`` for an invalid, expired, revoked, disabled-user
    or wrong-project token, and ``FirebaseAuthUnavailable`` when verification
    cannot be performed at all.
    """
    app = get_firebase_admin_app()
    try:
        from firebase_admin import auth as firebase_auth
    except ImportError as exc:  # pragma: no cover - deployment dependent
        raise FirebaseAuthUnavailable("firebase-admin auth module is unavailable.") from exc

    try:
        claims = firebase_auth.verify_id_token(token, app=app, check_revoked=check_revoked)
    except firebase_auth.ExpiredIdTokenError as exc:
        raise FirebaseTokenError("TOKEN_EXPIRED", "Session token has expired.") from exc
    except firebase_auth.RevokedIdTokenError as exc:
        raise FirebaseTokenError("TOKEN_REVOKED", "Session token has been revoked.") from exc
    except firebase_auth.UserDisabledError as exc:
        raise FirebaseTokenError("USER_DISABLED", "This account has been disabled.") from exc
    except firebase_auth.InvalidIdTokenError as exc:
        raise FirebaseTokenError("INVALID_TOKEN", "Invalid or incorrectly signed token.") from exc
    except firebase_auth.CertificateFetchError as exc:
        raise FirebaseAuthUnavailable("Firebase public certificates could not be fetched.") from exc
    except _CREDENTIAL_ERRORS as exc:
        raise FirebaseAuthUnavailable(
            "Firebase Admin credentials are missing or invalid."
        ) from exc
    except ValueError as exc:
        raise FirebaseTokenError("INVALID_TOKEN", "Malformed authentication token.") from exc

    if not isinstance(claims, dict):
        raise FirebaseTokenError("INVALID_TOKEN", "Unexpected token payload.")

    project_id = expected_project_id()
    if project_id and claims.get("aud") != project_id:
        raise FirebaseTokenError("INVALID_AUDIENCE", "Token audience does not match this project.")

    uid = claims.get("uid") or claims.get("sub") or claims.get("user_id")
    if not isinstance(uid, str) or not uid.strip():
        raise FirebaseTokenError("INVALID_TOKEN", "Token lacks a subject (UID).")

    return claims


def _extract_bearer_token(authorization: str | None) -> str:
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
    if any(ch.isspace() for ch in token):
        # A Firebase ID token is a compact JWS with no whitespace. Internal spaces
        # mean a malformed header (e.g. a doubled "Bearer " prefix, a quoted value
        # or a pasted header); reject before the SDK rather than let it error.
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "UNAUTHENTICATED", "message": "Malformed Bearer token."},
        )
    return token


def _verify_bearer_claims(authorization: str | None) -> dict[str, Any]:
    token = _extract_bearer_token(authorization)

    try:
        return verify_firebase_id_token(token)
    except FirebaseTokenError as exc:
        logger.warning("auth rejected code=%s", exc.code)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": exc.code, "message": exc.message},
        ) from exc
    except FirebaseAuthUnavailable as exc:
        logger.error("auth verification unavailable: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "AUTH_VERIFICATION_UNAVAILABLE",
                "message": "Authentication is temporarily unavailable.",
            },
        ) from exc


def _identity_from_claims(claims: dict[str, Any]) -> dict[str, Any]:
    uid = claims.get("uid") or claims.get("sub") or claims.get("user_id")
    raw_name = claims.get("name")
    display_name = raw_name.strip() if isinstance(raw_name, str) and raw_name.strip() else None
    raw_email = claims.get("email")
    email = raw_email.strip() if isinstance(raw_email, str) and raw_email.strip() else None
    return {"uid": str(uid), "displayName": display_name, "email": email}


def _require_verified_email_claims(claims: dict[str, Any]) -> None:
    """Enforce universal MAX email verification for both Email/Password and Google users.

    - Email/Password (`password` or synthetic claim fixtures without `firebase`):
      rejects `email_verified=False` (`403 EMAIL_NOT_VERIFIED`).
    - Non-password providers (e.g. `google.com`): checks MAX's server-validated
      `users/{uid}/auth/emailVerification` record (or custom claim) via
      `email_verification_service.is_claims_max_verified`, failing closed (`503`)
      if storage is unavailable.
    """
    from services.email_verification_service import (
        EmailVerificationStorageUnavailable,
        is_claims_max_verified,
    )

    try:
        verified = is_claims_max_verified(claims)
    except EmailVerificationStorageUnavailable as exc:
        logger.error("email verification storage unavailable: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "VERIFICATION_STORAGE_UNAVAILABLE",
                "message": "Email verification status is temporarily unavailable.",
            },
        ) from exc

    if not verified:
        logger.warning(
            "unverified account rejected uid=%s",
            claims.get("uid") or claims.get("sub"),
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "EMAIL_NOT_VERIFIED",
                "message": "Verify your email address to activate MAX access.",
            },
        )


def require_firebase_claims(
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    """Verify the Bearer Firebase ID token and return its authenticated identity.

    Returns ``{"uid", "displayName", "email"}`` derived exclusively from the
    **verified** token — never from the request body. Raises ``401`` for an
    invalid/expired/revoked/wrong-project token, ``403`` for an unverified
    email/password account, and ``503`` (fail closed) when verification cannot
    be performed.
    """
    claims = _verify_bearer_claims(authorization)
    _require_verified_email_claims(claims)
    return _identity_from_claims(claims)


def require_firebase_user(
    authorization: str | None = Header(default=None),
) -> str:
    """Verify the Bearer Firebase ID token and return the authenticated ``uid``."""
    return str(require_firebase_claims(authorization)["uid"])


_ADMIN_UIDS_ENV = "MAX_ADMIN_UIDS"
ADMINS_COLLECTION = "admins"


def _configured_admin_uids() -> set[str]:
    raw = os.getenv(_ADMIN_UIDS_ENV, "").strip()
    if not raw:
        return set()
    return {entry.strip() for entry in raw.split(",") if entry.strip()}


def _has_admin_claim(claims: dict[str, Any] | None) -> bool:
    if not isinstance(claims, dict):
        return False
    if claims.get("admin") is True:
        return True
    role = claims.get("role")
    return isinstance(role, str) and role.strip().lower() == "admin"


def _is_firestore_admin(uid: str) -> bool:
    try:
        from firebase_admin import firestore

        app = get_firebase_admin_app()
        client = firestore.client(app=app)
        snapshot = client.collection(ADMINS_COLLECTION).document(uid).get()
        if not getattr(snapshot, "exists", False):
            return False
        data = snapshot.to_dict() or {}
        return data.get("active") is True
    except Exception:  # noqa: BLE001 - fail closed when admin store is unavailable
        return False


def is_admin_identity(uid: str, claims: dict[str, Any] | None = None) -> bool:
    """True only when verified claims, server env allowlist, or trusted Firestore grant admin role."""
    if not uid:
        return False
    if _has_admin_claim(claims):
        return True
    if uid in _configured_admin_uids():
        return True
    return _is_firestore_admin(uid)


def check_bearer_admin_status(authorization: str | None) -> dict[str, Any]:
    """Verify Bearer identity and return ``{"uid", "displayName", "email", "isAdmin"}``."""
    claims = _verify_bearer_claims(authorization)
    identity = _identity_from_claims(claims)
    try:
        _require_verified_email_claims(claims)
    except HTTPException:
        return {**identity, "isAdmin": False}
    return {
        **identity,
        "isAdmin": is_admin_identity(identity["uid"], claims),
    }


def require_admin_user(
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    """Fail-closed admin guard backed by verified Firebase claims and server-only role stores."""
    claims = _verify_bearer_claims(authorization)
    _require_verified_email_claims(claims)
    identity = _identity_from_claims(claims)
    if not is_admin_identity(identity["uid"], claims):
        logger.warning("admin access denied uid=%s", identity["uid"])
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "ADMIN_REQUIRED",
                "message": "Administrator authorization required.",
            },
        )
    return {
        "uid": identity["uid"],
        "displayName": identity["displayName"],
        "email": identity["email"],
    }
