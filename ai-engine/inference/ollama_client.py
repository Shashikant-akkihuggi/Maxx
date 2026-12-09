"""Minimal Ollama HTTP client.

Talks to a local Ollama server (default ``http://localhost:11434``) hosting a
configured instruct model (default ``qwen2.5:1.5b``). Standard library only — no third-party
dependency.
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request

DEFAULT_BASE_URL = "http://localhost:11434"
DEFAULT_MODEL = "qwen2.5:1.5b"
DEFAULT_TIMEOUT_SECONDS = 120.0
_PROBE_TIMEOUT_SECONDS = 3.0


class OllamaClient:
    """Thin, dependency-free wrapper around the Ollama HTTP API."""

    def __init__(
        self,
        base_url: str | None = None,
        model: str | None = None,
        timeout: float = DEFAULT_TIMEOUT_SECONDS,
    ) -> None:
        self.base_url = (
            base_url or os.getenv("OLLAMA_BASE_URL") or DEFAULT_BASE_URL
        ).rstrip("/")
        self.model = model or os.getenv("OLLAMA_MODEL") or DEFAULT_MODEL
        self.timeout = timeout

    def is_available(self) -> bool:
        """Return whether a local Ollama server responds to a probe."""
        try:
            with urllib.request.urlopen(
                f"{self.base_url}/api/tags", timeout=_PROBE_TIMEOUT_SECONDS
            ) as response:
                return bool(response.status == 200)
        except (urllib.error.URLError, OSError):
            return False

    def generate(self, prompt: str) -> str:
        """Run a single non-streaming generation and return the model's text."""
        payload = json.dumps(
            {"model": self.model, "prompt": prompt, "stream": False}
        ).encode()
        request = urllib.request.Request(
            f"{self.base_url}/api/generate",
            data=payload,
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=self.timeout) as response:
            body = json.loads(response.read().decode())
        return str(body.get("response", ""))
