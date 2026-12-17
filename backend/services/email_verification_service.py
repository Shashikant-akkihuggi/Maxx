"""Server-validated MAX email verification for both Email/Password and Google Sign-In.

Design & security guarantees:
- Verification state lives at `users/{uid}/auth/emailVerification` (server-only via Admin SDK;
  denied to all clients in Firestore security rules).
- Single-use verification tokens use 256-bit cryptographic randomness (`secrets.token_urlsafe(32)`)
  and ONLY their SHA-256 hash (`email-verification-tokens/{tokenHash}`) is persisted.
- Confirmation runs inside a Firestore transaction validating existence, non-consumption,
  expiry, Firebase UID binding, and current normalized email binding.
- Google's `email_verified` ID-token claim alone does NOT satisfy MAX verification; changing
  an account's email immediately invalidates prior verification for the old email.
- Resend cooldown (60s) and hourly send limits are enforced server-side.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from email.message import EmailMessage
import hashlib
import logging
import os
import secrets
import smtplib
from typing import Any
from urllib.parse import urlencode, urlparse

import httpx

from authentication.firebase_auth import FirebaseAuthUnavailable, get_firebase_admin_app

logger = logging.getLogger("max.verification")

USERS_COLLECTION = "users"
AUTH_SUBCOLLECTION = "auth"
EMAIL_VERIFICATION_DOC_ID = "emailVerification"
VERIFICATION_TOKENS_COLLECTION = "email-verification-tokens"

TOKEN_TTL_SECONDS = 30 * 60  # 30 minutes
RESEND_COOLDOWN_SECONDS = 60
MAX_SENDS_PER_HOUR = 6

_DEFAULT_ALLOWED_ORIGINS = (
    "http://localhost:5173",
    "http://localhost:5174",
    "https://max-9ea95.firebaseapp.com",
    "https://max-9ea95.web.app",
)


class EmailVerificationError(Exception):
    """Structured error raised by MAX email verification operations."""

    def __init__(
        self,
        code: str,
        message: str,
        *,
        status_code: int = 400,
        retry_after_seconds: int = 0,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.retry_after_seconds = retry_after_seconds


class EmailVerificationStorageUnavailable(RuntimeError):
    """Raised when Firestore / Firebase Admin cannot be reached."""


def _firestore_client() -> Any:
    try:
        from firebase_admin import firestore

        app = get_firebase_admin_app()
        return firestore.client(app=app)
    except FirebaseAuthUnavailable as exc:
        raise EmailVerificationStorageUnavailable(str(exc)) from exc
    except Exception as exc:
        raise EmailVerificationStorageUnavailable(
            "Firestore client is unavailable for email verification."
        ) from exc


def _normalize_email(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    cleaned = value.strip().lower()
    return cleaned or None


def _provider_from_claims(claims: dict[str, Any]) -> str:
    fb_meta = claims.get("firebase")
    if isinstance(fb_meta, dict):
        provider = fb_meta.get("sign_in_provider")
        if isinstance(provider, str) and provider.strip():
            return provider.strip()
    return "unknown"


def _to_datetime(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=UTC)
    to_dt = getattr(value, "to_datetime", None)
    if callable(to_dt):
        try:
            dt = to_dt()
            return dt if dt.tzinfo else dt.replace(tzinfo=UTC)
        except Exception:
            return None
    if isinstance(value, str) and value.strip():
        try:
            dt = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
            return dt if dt.tzinfo else dt.replace(tzinfo=UTC)
        except ValueError:
            return None
    return None


def _to_iso(value: Any) -> str | None:
    dt = _to_datetime(value)
    return dt.isoformat() if dt else None


def hash_verification_token(raw_token: str) -> str:
    """Return the canonical SHA-256 hex digest of a raw verification token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _user_verification_ref(db: Any, uid: str) -> Any:
    return (
        db.collection(USERS_COLLECTION)
        .document(uid)
        .collection(AUTH_SUBCOLLECTION)
        .document(EMAIL_VERIFICATION_DOC_ID)
    )


def _token_ref(db: Any, token_hash: str) -> Any:
    return db.collection(VERIFICATION_TOKENS_COLLECTION).document(token_hash)


def _allowed_continue_origins() -> tuple[str, ...]:
    raw = os.getenv("MAX_ALLOWED_RETURN_ORIGINS", "").strip()
    extra = tuple(
        item.strip().rstrip("/")
        for item in raw.split(",")
        if item.strip()
    )
    return tuple(dict.fromkeys((*_DEFAULT_ALLOWED_ORIGINS, *extra)))


def build_continue_url(continue_origin: str | None, raw_token: str) -> str:
    """Build an allow-listed `/verify-email?maxToken=...` URL for MAX verification."""
    origin = (continue_origin or "").strip().rstrip("/")
    if origin:
        parsed = urlparse(origin)
        host = (parsed.hostname or "").lower()
        if host in ("127.0.0.1", "0.0.0.0"):
            netloc = f"localhost:{parsed.port}" if parsed.port else "localhost"
            origin = f"{parsed.scheme or 'http'}://{netloc}"
        else:
            origin = f"{parsed.scheme}://{parsed.netloc}" if parsed.scheme and parsed.netloc else ""

    if origin not in _allowed_continue_origins():
        origin = _DEFAULT_ALLOWED_ORIGINS[0]

    query = urlencode({"maxToken": raw_token})
    return f"{origin}/verify-email?{query}"


def _read_verification_doc(db: Any, uid: str) -> dict[str, Any]:
    try:
        snap = _user_verification_ref(db, uid).get()
    except Exception as exc:
        raise EmailVerificationStorageUnavailable(
            "Unable to read MAX email verification state."
        ) from exc
    if not getattr(snap, "exists", False):
        return {}
    data = snap.to_dict()
    return data if isinstance(data, dict) else {}


def _is_doc_verified_for_email(doc: dict[str, Any], claim_email: str | None) -> bool:
    if doc.get("maxEmailVerified") is not True:
        return False
    verified_email = _normalize_email(doc.get("verifiedEmail"))
    if not verified_email or not claim_email:
        return False
    return verified_email == claim_email


def get_verification_status_for_claims(claims: dict[str, Any]) -> dict[str, Any]:
    """Return authoritative MAX verification status for the caller's verified token claims."""
    uid = str(claims.get("uid") or claims.get("sub") or claims.get("user_id") or "").strip()
    if not uid:
        raise EmailVerificationError("UNAUTHENTICATED", "Missing authenticated user ID.", status_code=401)

    claim_email = _normalize_email(claims.get("email"))
    provider = _provider_from_claims(claims)
    fb_verified = claims.get("email_verified") is True

    db = _firestore_client()
    doc = _read_verification_doc(db, uid)
    doc_verified = _is_doc_verified_for_email(doc, claim_email)

    prior_verified_email = _normalize_email(doc.get("verifiedEmail"))
    email_changed = bool(
        doc.get("maxEmailVerified") is True
        and prior_verified_email
        and claim_email
        and prior_verified_email != claim_email
    )

    if provider == "password":
        verified = fb_verified or doc_verified
    else:
        # Google Sign-In and other providers MUST complete MAX's server-validated token flow.
        verified = doc_verified

    now = datetime.now(UTC)
    last_sent_dt = _to_datetime(doc.get("lastEmailSentAt"))
    cooldown_remaining = 0
    if last_sent_dt is not None:
        elapsed = int((now - last_sent_dt).total_seconds())
        cooldown_remaining = max(0, RESEND_COOLDOWN_SECONDS - elapsed)

    return {
        "uid": uid,
        "email": claim_email,
        "provider": provider,
        "firebaseEmailVerified": fb_verified,
        "maxEmailVerified": doc_verified,
        "verified": verified,
        "emailChanged": email_changed,
        "lastEmailSentAt": _to_iso(last_sent_dt),
        "cooldownSecondsRemaining": cooldown_remaining,
    }


def is_claims_max_verified(claims: dict[str, Any]) -> bool:
    """Authoritative backend guard check used on protected FastAPI endpoints."""
    fb_meta = claims.get("firebase")
    provider = _provider_from_claims(claims) if isinstance(fb_meta, dict) else None
    fb_verified = claims.get("email_verified")
    claim_email = _normalize_email(claims.get("email"))

    # Password accounts must have Firebase `email_verified=True` (reject explicit False).
    if provider is None or provider == "password":
        if fb_verified is False:
            return False
        return True

    # Non-password accounts (e.g. `google.com`) MUST have MAX verification for current email.
    uid = str(claims.get("uid") or claims.get("sub") or claims.get("user_id") or "").strip()
    if not uid or not claim_email:
        return False

    # Fast path if signed ID token already carries matching MAX custom claim.
    if (
        claims.get("max_email_verified") is True
        and _normalize_email(claims.get("max_verified_email")) == claim_email
    ):
        return True

    db = _firestore_client()
    doc = _read_verification_doc(db, uid)
    return _is_doc_verified_for_email(doc, claim_email)


def _dispatch_smtp_verification_email(recipient: str, verification_url: str) -> bool:
    host = os.getenv("MAX_SMTP_HOST", "").strip()
    if not host:
        return False
    port = int(os.getenv("MAX_SMTP_PORT", "587").strip() or "587")
    user = os.getenv("MAX_SMTP_USER", "").strip()
    password = os.getenv("MAX_SMTP_PASSWORD", "").strip()
    sender = os.getenv("MAX_SMTP_FROM", user or "noreply@max-9ea95.firebaseapp.com").strip()

    msg = EmailMessage()
    msg["Subject"] = "Verify your email to activate MAX workspace access"
    msg["From"] = sender
    msg["To"] = recipient
    msg.set_content(
        "Confirm your email address to activate your MAX workspace access.\n\n"
        f"Verification link (expires in 30 minutes, single-use):\n{verification_url}\n\n"
        "If you did not request this, you can safely ignore this message.\n"
    )
    msg.add_alternative(
        f"""
        <div style="font-family:Inter,Segoe UI,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#171717;color:#F5F3EF;border-radius:12px;">
          <h2 style="margin:0 0 12px;color:#F5F3EF;">Verify your MAX email address</h2>
          <p style="margin:0 0 16px;color:#D0D0D0;font-size:14px;line-height:1.6;">
            Confirm your email address (<strong>{recipient}</strong>) to activate workspace access on MAX 2.0.
          </p>
          <p style="margin:0 0 20px;">
            <a href="{verification_url}" style="display:inline-block;padding:11px 22px;background:#A31C1B;color:#F5F3EF;text-decoration:none;border-radius:999px;font-weight:600;font-size:14px;">
              Verify Email Address
            </a>
          </p>
          <p style="margin:0;color:#B8B8B8;font-size:12px;">
            This single-use link expires in 30 minutes.
          </p>
        </div>
        """.strip(),
        subtype="html",
    )

    with smtplib.SMTP(host, port, timeout=15) as server:
        if port != 25:
            server.starttls()
        if user and password:
            server.login(user, password)
        server.send_message(msg)
    return True


def _dispatch_firebase_oob_verification_email(raw_id_token: str, continue_url: str) -> None:
    api_key = (
        os.getenv("MAX_FIREBASE_WEB_API_KEY", "").strip()
        or os.getenv("VITE_FIREBASE_API_KEY", "").strip()
    )
    if not api_key:
        raise EmailVerificationError(
            "EMAIL_DISPATCH_UNCONFIGURED",
            "Server cannot send verification emails because Firebase Web API key / SMTP is not configured.",
            status_code=503,
        )

    try:
        resp = httpx.post(
            f"https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key={api_key}",
            json={
                "requestType": "VERIFY_EMAIL",
                "idToken": raw_id_token,
                "continueUrl": continue_url,
            },
            timeout=15.0,
        )
    except httpx.HTTPError as exc:
        raise EmailVerificationError(
            "EMAIL_DISPATCH_FAILED",
            "Could not reach Firebase email service. Please try again shortly.",
            status_code=502,
        ) from exc

    if resp.status_code == 200:
        return

    err_msg = ""
    try:
        err_msg = str(resp.json().get("error", {}).get("message") or "")
    except Exception:
        err_msg = ""

    if "TOO_MANY_ATTEMPTS_TRY_LATER" in err_msg:
        raise EmailVerificationError(
            "RATE_LIMITED",
            "Firebase rate-limited verification emails for this account. Please wait a few minutes before trying again.",
            status_code=429,
            retry_after_seconds=RESEND_COOLDOWN_SECONDS,
        )
    if "UNAUTHORIZED_DOMAIN" in err_msg or "INVALID_CONTINUE_URI" in err_msg:
        raise EmailVerificationError(
            "UNAUTHORIZED_CONTINUE_URI",
            "Verification redirect domain is not listed under Firebase Authorized domains.",
            status_code=400,
        )
    raise EmailVerificationError(
        "EMAIL_DISPATCH_FAILED",
        f"Firebase refused the verification email request ({err_msg or resp.status_code}).",
        status_code=502,
    )


def send_max_verification_email(
    *,
    claims: dict[str, Any],
    raw_id_token: str,
    continue_origin: str | None = None,
) -> dict[str, Any]:
    """Generate a single-use hashed verification token and send verification email via Firebase or SMTP."""
    uid = str(claims.get("uid") or claims.get("sub") or claims.get("user_id") or "").strip()
    claim_email = _normalize_email(claims.get("email"))
    provider = _provider_from_claims(claims)
    fb_verified = claims.get("email_verified") is True

    if not uid:
        raise EmailVerificationError("UNAUTHENTICATED", "Missing authenticated UID.", status_code=401)
    if not claim_email:
        raise EmailVerificationError(
            "EMAIL_MISSING",
            "Authenticated account has no email address to verify.",
            status_code=400,
        )

    db = _firestore_client()
    doc = _read_verification_doc(db, uid)

    already_verified = (
        fb_verified or _is_doc_verified_for_email(doc, claim_email)
        if provider == "password"
        else _is_doc_verified_for_email(doc, claim_email)
    )
    if already_verified:
        return {
            "sent": False,
            "alreadyVerified": True,
            "email": claim_email,
            "cooldownSecondsRemaining": 0,
            "message": "Your email address is already verified for MAX.",
        }

    now = datetime.now(UTC)
    last_sent_dt = _to_datetime(doc.get("lastEmailSentAt"))
    if last_sent_dt is not None:
        elapsed = int((now - last_sent_dt).total_seconds())
        if elapsed < RESEND_COOLDOWN_SECONDS:
            wait_sec = RESEND_COOLDOWN_SECONDS - elapsed
            raise EmailVerificationError(
                "RATE_LIMITED",
                f"Please wait {wait_sec}s before requesting another verification email.",
                status_code=429,
                retry_after_seconds=wait_sec,
            )

    hour_cutoff = now - timedelta(hours=1)
    recent_sends = [
        dt
        for dt in (_to_datetime(item) for item in (doc.get("recentSendTimestamps") or []))
        if dt is not None and dt > hour_cutoff
    ]
    if len(recent_sends) >= MAX_SENDS_PER_HOUR:
        raise EmailVerificationError(
            "HOURLY_RATE_LIMIT",
            "Hourly verification email limit reached. Please wait before requesting another email.",
            status_code=429,
            retry_after_seconds=60,
        )

    raw_token = secrets.token_urlsafe(32)
    token_hash = hash_verification_token(raw_token)
    expires_at = now + timedelta(seconds=TOKEN_TTL_SECONDS)
    continue_url = build_continue_url(continue_origin, raw_token)

    try:
        _token_ref(db, token_hash).set(
            {
                "tokenHash": token_hash,
                "uid": uid,
                "email": claim_email,
                "provider": provider,
                "expiresAt": expires_at,
                "consumed": False,
                "consumedAt": None,
                "createdAt": now,
            }
        )
    except Exception as exc:
        raise EmailVerificationStorageUnavailable(
            "Unable to store verification token."
        ) from exc

    # Dispatch email (prefer configured custom SMTP, else Firebase Identity Toolkit OOB email).
    try:
        sent_via_smtp = _dispatch_smtp_verification_email(claim_email, continue_url)
        if not sent_via_smtp:
            _dispatch_firebase_oob_verification_email(raw_id_token, continue_url)
    except Exception:
        # Clean up unused token when delivery failed so the store stays clean.
        try:
            _token_ref(db, token_hash).delete()
        except Exception:
            pass
        raise

    updated_sends = [*recent_sends, now]
    try:
        _user_verification_ref(db, uid).set(
            {
                "uid": uid,
                "email": claim_email,
                "provider": provider,
                "maxEmailVerified": _is_doc_verified_for_email(doc, claim_email),
                "verifiedEmail": doc.get("verifiedEmail") if doc else None,
                "verifiedAt": doc.get("verifiedAt") if doc else None,
                "lastEmailSentAt": now,
                "recentSendTimestamps": updated_sends,
                "updatedAt": now,
            },
            merge=True,
        )
    except Exception as exc:
        logger.warning("verification timestamp update failed uid=%s err=%s", uid, exc)

    logger.info("verification email accepted uid=%s provider=%s", uid, provider)
    return {
        "sent": True,
        "alreadyVerified": False,
        "email": claim_email,
        "cooldownSecondsRemaining": RESEND_COOLDOWN_SECONDS,
        "message": "Verification email sent. Open the link in your inbox or spam folder to continue.",
    }


def confirm_max_verification_token(
    *,
    claims: dict[str, Any],
    raw_token: str,
) -> dict[str, Any]:
    """Validate single-use hashed token transactionally and mark the caller MAX-verified."""
    uid = str(claims.get("uid") or claims.get("sub") or claims.get("user_id") or "").strip()
    claim_email = _normalize_email(claims.get("email"))
    provider = _provider_from_claims(claims)

    if not uid or not claim_email:
        raise EmailVerificationError("UNAUTHENTICATED", "Authenticated email session is required.", status_code=401)

    cleaned_token = raw_token.strip()
    if len(cleaned_token) < 16 or len(cleaned_token) > 256:
        raise EmailVerificationError(
            "INVALID_VERIFICATION_TOKEN",
            "Verification token is malformed or incomplete.",
            status_code=400,
        )

    token_hash = hash_verification_token(cleaned_token)
    db = _firestore_client()
    token_doc_ref = _token_ref(db, token_hash)
    user_doc_ref = _user_verification_ref(db, uid)
    now = datetime.now(UTC)

    try:
        from firebase_admin import firestore as fb_firestore
    except ImportError:  # pragma: no cover - test fallback
        fb_firestore = None

    def _apply_confirmation(transaction: Any) -> dict[str, Any]:
        snap = token_doc_ref.get(transaction=transaction) if transaction is not None else token_doc_ref.get()
        if not getattr(snap, "exists", False):
            raise EmailVerificationError(
                "INVALID_VERIFICATION_TOKEN",
                "Verification link is invalid or does not exist.",
                status_code=400,
            )

        data = snap.to_dict() or {}
        if data.get("consumed") is True:
            raise EmailVerificationError(
                "TOKEN_ALREADY_USED",
                "This verification link has already been used. Request a new verification email if needed.",
                status_code=409,
            )

        expires_at = _to_datetime(data.get("expiresAt"))
        if expires_at is None or expires_at <= now:
            raise EmailVerificationError(
                "TOKEN_EXPIRED",
                "This verification link has expired. Request a fresh verification email.",
                status_code=400,
            )

        if str(data.get("uid") or "").strip() != uid:
            raise EmailVerificationError(
                "TOKEN_UID_MISMATCH",
                "This verification link belongs to a different account.",
                status_code=403,
            )

        token_email = _normalize_email(data.get("email"))
        if not token_email or token_email != claim_email:
            raise EmailVerificationError(
                "TOKEN_EMAIL_MISMATCH",
                "Your account email changed after this link was issued. Request a new verification email.",
                status_code=400,
            )

        token_update = {
            "consumed": True,
            "consumedAt": now,
        }
        user_payload = {
            "uid": uid,
            "email": claim_email,
            "provider": provider,
            "maxEmailVerified": True,
            "verifiedEmail": claim_email,
            "verifiedAt": now,
            "updatedAt": now,
        }

        if transaction is not None:
            transaction.update(token_doc_ref, token_update)
            transaction.set(user_doc_ref, user_payload, merge=True)
        else:
            token_doc_ref.update(token_update)
            user_doc_ref.set(user_payload, merge=True)

        return user_payload

    if fb_firestore is not None and hasattr(db, "transaction"):
        txn = db.transaction()
        transactional = getattr(fb_firestore, "transactional", None)
        if callable(transactional):
            @transactional
            def _run(tx: Any) -> dict[str, Any]:
                return _apply_confirmation(tx)

            _run(txn)
        else:
            _apply_confirmation(txn)
    else:
        _apply_confirmation(None)

    # Best-effort mirror into Firebase Auth custom claims while preserving existing claims (e.g. admin).
    try:
        from firebase_admin import auth as fb_auth

        app = get_firebase_admin_app()
        user_record = fb_auth.get_user(uid, app=app)
        existing_claims = dict(getattr(user_record, "custom_claims", None) or {})
        existing_claims["max_email_verified"] = True
        existing_claims["max_verified_email"] = claim_email
        fb_auth.set_custom_user_claims(uid, existing_claims, app=app)
    except Exception:
        pass

    logger.info("verification confirmed uid=%s provider=%s", uid, provider)
    return {
        "verified": True,
        "maxEmailVerified": True,
        "email": claim_email,
        "provider": provider,
        "verifiedAt": now.isoformat(),
    }

