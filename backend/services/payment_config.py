"""Backend-only Direct UPI & payment configuration for MAX Premium.

All receiving-account configuration lives in server-side environment variables
and is never embedded in frontend bundles or scattered across code.

Required environment variables for Direct UPI + Manual UTR Verification:
- ``MAX_UPI_ENABLED``    — truthy (``true``/``1``) to enable checkout.
- ``MAX_UPI_VPA``        — receiving UPI VPA (e.g. ``merchant@bank``).
- ``MAX_UPI_PAYEE_NAME`` — payee display name shown in UPI apps.
"""

from __future__ import annotations

import logging
import os
import re
from dataclasses import dataclass
from typing import Any

logger = logging.getLogger("max.config")

# Direct UPI environment variables (receiving account configuration)
_ENV_UPI_ENABLED = "MAX_UPI_ENABLED"
_ENV_UPI_VPA = "MAX_UPI_VPA"
_ENV_UPI_PAYEE_NAME = "MAX_UPI_PAYEE_NAME"

# Legacy YouPI-PG variables (retained only for unused/legacy compatibility paths)
_ENV_BASE_URL = "YOU_PI_PG_BASE_URL"
_ENV_MERCHANT_ID = "YOU_PI_PG_MERCHANT_ID"
_ENV_MERCHANT_API_KEY = "YOU_PI_PG_MERCHANT_API_KEY"
_ENV_WEBHOOK_SECRET = "YOU_PI_PG_WEBHOOK_SECRET"
_ENV_WEBHOOK_URL = "YOU_PI_PG_WEBHOOK_URL"
_ENV_ENABLED = "YOU_PI_PG_ENABLED"

_TRUTHY = {"1", "true", "yes", "on"}
_VPA_RE = re.compile(r"^[A-Za-z0-9._-]{2,}@[A-Za-z0-9.-]{2,}$")

# Where a user is returned after external redirects (origin allow-list).
_DEFAULT_ALLOWED_RETURN_ORIGINS = (
    "http://localhost:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5174",
    "tauri://localhost",
    "http://tauri.localhost",
)

_RETURN_PATH = "/app"


@dataclass(frozen=True)
class DirectUpiConfig:
    """Immutable snapshot of server-controlled Direct UPI receiving settings."""

    payee_vpa: str
    payee_name: str
    enabled: bool


@dataclass(frozen=True)
class YouPiPgConfig:
    """Immutable snapshot of legacy YouPI-PG settings (unused by Direct UPI checkout)."""

    base_url: str
    merchant_id: str
    merchant_api_key: str
    webhook_secret: str
    webhook_url: str
    enabled: bool

    @property
    def create_payment_url(self) -> str:
        return f"{self.base_url.rstrip('/')}/api/v1/payments"

    def payment_status_url(self, payment_id: str) -> str:
        return f"{self.base_url.rstrip('/')}/api/v1/payments/{payment_id}"


def load_direct_upi_config() -> DirectUpiConfig:
    """Read Direct UPI receiving-account configuration strictly from server env."""
    return DirectUpiConfig(
        payee_vpa=os.getenv(_ENV_UPI_VPA, "").strip(),
        payee_name=os.getenv(_ENV_UPI_PAYEE_NAME, "").strip(),
        enabled=os.getenv(_ENV_UPI_ENABLED, "").strip().lower() in _TRUTHY,
    )


def missing_direct_upi_config(config: DirectUpiConfig | None = None) -> list[str]:
    """Return missing or invalid Direct UPI configuration variable names."""
    cfg = config or load_direct_upi_config()
    missing: list[str] = []
    if not cfg.payee_vpa or not _VPA_RE.fullmatch(cfg.payee_vpa):
        missing.append(_ENV_UPI_VPA)
    if not cfg.payee_name:
        missing.append(_ENV_UPI_PAYEE_NAME)
    return missing


def is_direct_upi_enabled() -> bool:
    """True only when Direct UPI is enabled and receiving account config is valid."""
    cfg = load_direct_upi_config()
    return cfg.enabled and not missing_direct_upi_config(cfg)


def load_youpi_pg_config() -> YouPiPgConfig:
    """Read legacy YouPI-PG configuration from the environment."""
    return YouPiPgConfig(
        base_url=os.getenv(_ENV_BASE_URL, "").strip(),
        merchant_id=os.getenv(_ENV_MERCHANT_ID, "").strip(),
        merchant_api_key=os.getenv(_ENV_MERCHANT_API_KEY, "").strip(),
        webhook_secret=os.getenv(_ENV_WEBHOOK_SECRET, "").strip(),
        webhook_url=os.getenv(_ENV_WEBHOOK_URL, "").strip(),
        enabled=os.getenv(_ENV_ENABLED, "").strip().lower() in _TRUTHY,
    )


def missing_payment_config(config: YouPiPgConfig | None = None) -> list[str]:
    """Legacy YouPI-PG missing variable check (not used by Direct UPI checkout)."""
    cfg = config or load_youpi_pg_config()
    missing: list[str] = []
    if not cfg.base_url:
        missing.append(_ENV_BASE_URL)
    if not cfg.merchant_id:
        missing.append(_ENV_MERCHANT_ID)
    if not cfg.merchant_api_key:
        missing.append(_ENV_MERCHANT_API_KEY)
    if not cfg.webhook_secret:
        missing.append(_ENV_WEBHOOK_SECRET)
    return missing


def is_payment_integration_enabled() -> bool:
    """True when MAX Premium Direct UPI checkout is enabled and configured."""
    return is_direct_upi_enabled()


def payment_startup_diagnostic() -> dict[str, Any]:
    """Secret-free snapshot of whether Direct UPI Premium checkout is ready."""
    config = load_direct_upi_config()
    missing = missing_direct_upi_config(config)
    return {
        "enabled": config.enabled,
        "checkout_ready": config.enabled and not missing,
        "missing": missing,
        "mode": "direct_upi",
    }


def log_checkout_startup_status(log: logging.Logger | None = None) -> None:
    """Emit a clear, secret-free startup line describing Direct UPI readiness."""
    target = log or logger
    diagnostic = payment_startup_diagnostic()
    missing = diagnostic["missing"]
    assert isinstance(missing, list)
    missing_text = ", ".join(missing) if missing else "none"

    if diagnostic["checkout_ready"]:
        target.info("Premium checkout is ENABLED (Direct UPI + manual UTR verification).")
    elif diagnostic["enabled"]:
        target.warning(
            "Premium checkout is DISABLED: MAX_UPI_ENABLED=true but required "
            "configuration is missing or invalid: %s",
            missing_text,
        )
    else:
        target.info(
            "Premium checkout is DISABLED (set MAX_UPI_ENABLED=true to enable). "
            "Missing required configuration: %s",
            missing_text,
        )


def allowed_return_origins() -> tuple[str, ...]:
    """Return-origin allow-list (operator-overridable, dev origins by default)."""
    raw = os.getenv("MAX_ALLOWED_RETURN_ORIGINS", "").strip()
    if raw:
        return tuple(origin.strip() for origin in raw.split(",") if origin.strip())
    return _DEFAULT_ALLOWED_RETURN_ORIGINS


def resolve_return_url(origin: str | None) -> str | None:
    """Map a validated browser ``Origin`` to the MAX return URL, else ``None``."""
    if not origin:
        return None
    candidate = origin.strip().rstrip("/")
    for allowed in allowed_return_origins():
        if candidate == allowed.rstrip("/"):
            return f"{candidate}{_RETURN_PATH}"
    return None
