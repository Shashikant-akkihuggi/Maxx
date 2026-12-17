"""HTTP client for invoking the internal Vercel `ai-engine` service binding.

Reads the bound base URL from ``AI_ENGINE_URL`` (injected at runtime by Vercel
Services via the binding on `backend`). When unset, callers fall back to local
in-process `ai-engine` imports for standalone development and unit tests.
"""

from __future__ import annotations

from collections.abc import Iterator
import json
import os
import threading
from typing import Any
from urllib.parse import urljoin

import httpx

_AI_ENGINE_URL_ENV = "AI_ENGINE_URL"


class AiEngineHttpError(RuntimeError):
    """Structured error surfaced by the internal `ai-engine` service."""

    def __init__(self, code: str, message: str, *, status_code: int = 502) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def get_ai_engine_url() -> str | None:
    """Return the bound `AI_ENGINE_URL` base URL if configured, else ``None``."""
    raw = os.getenv(_AI_ENGINE_URL_ENV, "").strip().rstrip("/")
    return raw or None


def _build_url(path: str) -> str:
    base = get_ai_engine_url()
    if not base:
        raise AiEngineHttpError(
            "AI_ENGINE_UNBOUND",
            "AI_ENGINE_URL binding is not configured.",
            status_code=503,
        )
    return urljoin(f"{base}/", path.lstrip("/"))


def _raise_for_engine_error(response: httpx.Response) -> None:
    if response.status_code < 400:
        return
    code = f"AI_ENGINE_HTTP_{response.status_code}"
    message = f"AI Engine returned HTTP {response.status_code}."
    try:
        body = response.json()
        if isinstance(body, dict):
            detail = body.get("detail") if isinstance(body.get("detail"), dict) else body
            if isinstance(detail.get("code"), str) and detail["code"].strip():
                code = detail["code"].strip()
            if isinstance(detail.get("message"), str) and detail["message"].strip():
                message = detail["message"].strip()
    except Exception:
        pass
    raise AiEngineHttpError(code, message, status_code=response.status_code)


def request_json(
    method: str,
    path: str,
    payload: dict[str, Any] | None = None,
    *,
    timeout: float = 95.0,
) -> Any:
    """Execute a synchronous JSON call against the bound `ai-engine` service."""
    url = _build_url(path)
    try:
        with httpx.Client(timeout=timeout) as client:
            response = client.request(method, url, json=payload)
    except httpx.HTTPError as exc:
        raise AiEngineHttpError(
            "AI_ENGINE_UNREACHABLE",
            f"Unable to reach bound ai-engine service ({type(exc).__name__}).",
            status_code=503,
        ) from exc
    _raise_for_engine_error(response)
    return response.json()


def stream_ndjson(
    path: str,
    payload: dict[str, Any],
    *,
    cancel_event: threading.Event | None = None,
    timeout: float = 120.0,
) -> Iterator[dict[str, Any]]:
    """Stream NDJSON events from the bound `ai-engine` service."""
    url = _build_url(path)
    try:
        with httpx.Client(timeout=timeout) as client:
            with client.stream("POST", url, json=payload) as response:
                _raise_for_engine_error(response)
                for line in response.iter_lines():
                    if cancel_event is not None and cancel_event.is_set():
                        break
                    clean = line.strip()
                    if not clean:
                        continue
                    yield json.loads(clean)
    except AiEngineHttpError:
        raise
    except httpx.HTTPError as exc:
        raise AiEngineHttpError(
            "AI_ENGINE_STREAM_ERROR",
            f"AI Engine stream interrupted ({type(exc).__name__}).",
            status_code=503,
        ) from exc

