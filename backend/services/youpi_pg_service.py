"""Thin server-side client for the YouPI-PG public payments API.

Only the documented endpoints are used (``POST /api/v1/payments`` per the YouPI-PG
merchant integration guide). Merchant credentials are sent as the ``X-Merchant-Id``
public identifier and the secret ``X-Merchant-Key`` header, and never leave the
backend. MAX sends a YouPI-PG **rupees string** (e.g. ``"100.00"``) because the
gateway rejects any other amount format.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any

import httpx

from services.payment_config import YouPiPgConfig, load_youpi_pg_config

logger = logging.getLogger("max.premium.youpi_pg")

REQUEST_TIMEOUT_SECONDS = 15.0

PRODUCT_METADATA_KEY = "max_uid"

_SAFE_ERROR_KEYS = (
    "code",
    "error",
    "message",
    "smsHealthy",
    "gmailHealthy",
    "retryAfterSeconds",
    "recovery",
    "action",
)
_MAX_LOG_FIELD_LEN = 240
_BEARER_RE = re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~+/=-]+")
_SECRET_KV_RE = re.compile(
    r"(?i)\b(api[_-]?key|secret|token|authorization|x-merchant-key)\s*[:=]\s*\S+"
)
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")


class YouPiPgError(RuntimeError):
    """Raised when YouPI-PG cannot create a payment session."""

    def __init__(
        self,
        message: str,
        *,
        code: str,
        status_code: int | None = None,
        provider_code: str | None = None,
        provider_detail: str | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.status_code = status_code
        self.provider_code = provider_code
        self.provider_detail = provider_detail


def _scrub_sensitive_text(text: str, *, limit: int = _MAX_LOG_FIELD_LEN) -> str:
    """Collapse whitespace, redact accidental credentials/emails, and bound length."""
    cleaned = " ".join(text.split())
    cleaned = _BEARER_RE.sub("Bearer [REDACTED]", cleaned)
    cleaned = _SECRET_KV_RE.sub(r"\1=[REDACTED]", cleaned)
    cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", cleaned)
    if len(cleaned) > limit:
        return cleaned[: limit - 3] + "..."
    return cleaned


def _sanitize_provider_error(response: httpx.Response) -> tuple[str | None, str]:
    """Extract non-sensitive provider error diagnostics for server logs."""
    try:
        parsed = response.json()
    except ValueError:
        parsed = None

    if isinstance(parsed, dict):
        safe_payload: dict[str, Any] = {}
        for key in _SAFE_ERROR_KEYS:
            if key not in parsed:
                continue
            val = parsed[key]
            if isinstance(val, str):
                safe_payload[key] = _scrub_sensitive_text(val)
            elif isinstance(val, (bool, int, float)) or val is None:
                safe_payload[key] = val
        raw_code = safe_payload.get("code")
        provider_code = str(raw_code) if raw_code else None
        if safe_payload:
            return provider_code, json.dumps(safe_payload, ensure_ascii=True, separators=(",", ":"))
        return None, f"(json error keys={sorted(str(k) for k in parsed.keys())[:10]})"

    body_text = _scrub_sensitive_text(response.text or "")
    return None, body_text or "(empty body)"


def rupees_string(amount_paise: int) -> str:
    """Convert an integer paise amount to YouPI-PG's rupees string.

    ``10000`` paise -> ``"100.00"``. The gateway's ``toPaise`` parser accepts only
    a plain decimal with at most two places, so this is the single conversion path
    from MAX's canonical minor-unit amount.
    """
    if not isinstance(amount_paise, int) or isinstance(amount_paise, bool) or amount_paise <= 0:
        raise ValueError("amount_paise must be a positive integer")
    return f"{amount_paise / 100:.2f}"


def build_create_payload(
    *,
    order_id: str,
    amount_paise: int,
    currency: str,
    uid: str,
    return_url: str | None = None,
    method: str = "MANUAL_UPI",
) -> dict[str, Any]:
    """Build the documented ``CreatePaymentRequest`` body (no invented fields)."""
    payload: dict[str, Any] = {
        "orderId": order_id,
        "amount": rupees_string(amount_paise),
        "currency": currency,
        "method": method,
        "description": "MAX Premium (one-time)",
        # Preserved verbatim by YouPI-PG and echoed back on every webhook, which
        # is how the trusted server associates the payment with the Firebase user.
        "metadata": {
            PRODUCT_METADATA_KEY: uid,
            "product": "max_premium",
            "purchase_type": "one_time",
        },
    }
    if return_url:
        payload["returnUrl"] = return_url
    return payload


def create_payment_order(
    *,
    order_id: str,
    amount_paise: int,
    currency: str,
    uid: str,
    return_url: str | None = None,
    idempotency_key: str | None = None,
    config: YouPiPgConfig | None = None,
) -> dict[str, Any]:
    """Create a YouPI-PG payment session and return the parsed gateway response.

    Raises ``YouPiPgError`` on any transport, HTTP or contract failure so the API
    layer can degrade gracefully when the provider is down.
    """
    cfg = config or load_youpi_pg_config()

    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "X-Merchant-Id": cfg.merchant_id,
        "X-Merchant-Key": cfg.merchant_api_key,
    }
    if idempotency_key:
        headers["Idempotency-Key"] = idempotency_key

    payload = build_create_payload(
        order_id=order_id,
        amount_paise=amount_paise,
        currency=currency,
        uid=uid,
        return_url=return_url,
    )

    try:
        response = httpx.post(
            cfg.create_payment_url,
            json=payload,
            headers=headers,
            timeout=REQUEST_TIMEOUT_SECONDS,
        )
    except httpx.HTTPError as exc:
        raise YouPiPgError(
            "YouPI-PG is unreachable.", code="PROVIDER_UNAVAILABLE"
        ) from exc

    if response.status_code >= 400:
        provider_code, sanitized_body = _sanitize_provider_error(response)
        logger.warning(
            "youpi_pg payment error status=%s provider_code=%s body=%s",
            response.status_code,
            provider_code or "-",
            sanitized_body,
        )
        raise YouPiPgError(
            "YouPI-PG rejected the payment request.",
            code="PROVIDER_ERROR",
            status_code=response.status_code,
            provider_code=provider_code,
            provider_detail=sanitized_body,
        )

    try:
        data = response.json()
    except ValueError as exc:
        raise YouPiPgError(
            "YouPI-PG returned a non-JSON response.", code="PROVIDER_INVALID_RESPONSE"
        ) from exc

    if not isinstance(data, dict) or not data.get("paymentId") or not data.get("checkoutUrl"):
        raise YouPiPgError(
            "YouPI-PG response is missing paymentId or checkoutUrl.",
            code="PROVIDER_INVALID_RESPONSE",
        )
    return data


def submit_manual_utr(
    *,
    payment_id: str,
    utr: str,
    config: YouPiPgConfig | None = None,
) -> dict[str, Any]:
    """Submit a customer-claimed UTR to YouPI-PG's manual-UPI checkout endpoint."""
    cfg = config or load_youpi_pg_config()
    url = f"{cfg.base_url.rstrip('/')}/api/v1/checkout/{payment_id}/manual-utr"
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    try:
        response = httpx.post(
            url,
            json={"utr": utr},
            headers=headers,
            timeout=REQUEST_TIMEOUT_SECONDS,
        )
    except httpx.HTTPError as exc:
        raise YouPiPgError(
            "YouPI-PG is unreachable.", code="PROVIDER_UNAVAILABLE"
        ) from exc

    if response.status_code >= 400:
        provider_code, sanitized_body = _sanitize_provider_error(response)
        logger.warning(
            "youpi_pg manual-utr error status=%s provider_code=%s body=%s",
            response.status_code,
            provider_code or "-",
            sanitized_body,
        )
        mapped_code = "DUPLICATE_UTR" if response.status_code == 409 else "PROVIDER_ERROR"
        raise YouPiPgError(
            "YouPI-PG rejected the UTR submission.",
            code=mapped_code,
            status_code=response.status_code,
            provider_code=provider_code,
            provider_detail=sanitized_body,
        )

    try:
        data = response.json()
    except ValueError as exc:
        raise YouPiPgError(
            "YouPI-PG returned a non-JSON response.", code="PROVIDER_INVALID_RESPONSE"
        ) from exc
    return data if isinstance(data, dict) else {}
