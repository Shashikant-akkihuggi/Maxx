"""Ollama model discovery and readiness probes."""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any

from inference.ollama_client import OllamaClient

_TAGS_TIMEOUT_SECONDS = 2.5


def probe_ollama_status(client: OllamaClient | None = None) -> dict[str, Any]:
    """Query local Ollama `/api/tags` and report exact server + model readiness."""
    active_client = client or OllamaClient()
    url = f"{active_client.base_url}/api/tags"

    try:
        with urllib.request.urlopen(url, timeout=_TAGS_TIMEOUT_SECONDS) as response:
            if response.status != 200:
                return {
                    "available": False,
                    "ollamaBaseUrl": active_client.base_url,
                    "configuredModel": active_client.model,
                    "installedModels": [],
                    "modelPresent": False,
                    "reason": f"Ollama responded with HTTP {response.status}.",
                }
            payload = json.loads(response.read().decode())
    except (urllib.error.URLError, OSError, TimeoutError, ValueError) as exc:
        return {
            "available": False,
            "ollamaBaseUrl": active_client.base_url,
            "configuredModel": active_client.model,
            "installedModels": [],
            "modelPresent": False,
            "reason": (
                f"Local Ollama service is not reachable at {active_client.base_url} "
                f"({type(exc).__name__})."
            ),
        }

    models_raw = payload.get("models") or []
    installed_models = [
        str(item.get("name"))
        for item in models_raw
        if isinstance(item, dict) and item.get("name")
    ]

    configured = active_client.model
    model_present = any(
        name == configured or name.startswith(f"{configured}:")
        for name in installed_models
    )

    if not model_present:
        return {
            "available": False,
            "ollamaBaseUrl": active_client.base_url,
            "configuredModel": configured,
            "installedModels": installed_models,
            "modelPresent": False,
            "reason": (
                f"Ollama is running, but configured model '{configured}' is not installed. "
                f"Run: ollama pull {configured}"
            ),
        }

    return {
        "available": True,
        "ollamaBaseUrl": active_client.base_url,
        "configuredModel": configured,
        "installedModels": installed_models,
        "modelPresent": True,
        "reason": None,
    }

