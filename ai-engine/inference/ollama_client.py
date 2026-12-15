"""Minimal Ollama HTTP client.

Talks to a local Ollama server (default ``http://localhost:11434``) hosting a
configured instruct model (default ``qwen2.5:1.5b``). Standard library only — no
third-party dependency.
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from typing import Any, Iterator

DEFAULT_BASE_URL = "http://localhost:11434"
DEFAULT_MODEL = "qwen2.5:1.5b"
DEFAULT_TIMEOUT_SECONDS = 90.0
_PROBE_TIMEOUT_SECONDS = 3.0


class OllamaClient:
    """Thin, dependency-free wrapper around the Ollama HTTP API."""

    def __init__(
        self,
        base_url: str | None = None,
        model: str | None = None,
        timeout: float | None = None,
    ) -> None:
        self.base_url = (
            base_url or os.getenv("OLLAMA_BASE_URL") or DEFAULT_BASE_URL
        ).rstrip("/")
        self.model = model or os.getenv("OLLAMA_MODEL") or DEFAULT_MODEL
        if timeout is not None:
            self.timeout = timeout
        else:
            env_timeout = os.getenv("OLLAMA_TIMEOUT_SECONDS", "").strip()
            try:
                self.timeout = float(env_timeout) if env_timeout else DEFAULT_TIMEOUT_SECONDS
            except ValueError:
                self.timeout = DEFAULT_TIMEOUT_SECONDS

    def is_available(self) -> bool:
        """Return whether a local Ollama server responds to a probe."""
        try:
            with urllib.request.urlopen(
                f"{self.base_url}/api/tags", timeout=_PROBE_TIMEOUT_SECONDS
            ) as response:
                return bool(response.status == 200)
        except (urllib.error.URLError, OSError):
            return False

    def generate(
        self,
        prompt: str,
        *,
        system: str | None = None,
        temperature: float = 0.25,
        num_predict: int = 280,
        response_format: str | None = None,
    ) -> str:
        """Run a non-streaming generation tuned for lightweight local models."""
        body_dict: dict[str, Any] = {
            "model": self.model,
            "prompt": prompt,
            "stream": False,
            "keep_alive": "10m",
            "options": {
                "temperature": temperature,
                "num_predict": num_predict,
                "top_p": 0.9,
            },
        }
        if system:
            body_dict["system"] = system
        if response_format == "json":
            body_dict["format"] = "json"

        payload = json.dumps(body_dict).encode()
        request = urllib.request.Request(
            f"{self.base_url}/api/generate",
            data=payload,
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=self.timeout) as response:
            body = json.loads(response.read().decode())
        return str(body.get("response", ""))

    def generate_stream(
        self,
        prompt: str,
        *,
        system: str | None = None,
        temperature: float = 0.25,
        num_predict: int = 280,
    ) -> Iterator[str]:
        """Yield incremental text deltas from Ollama `/api/generate` (`stream=True`)."""
        body_dict: dict[str, Any] = {
            "model": self.model,
            "prompt": prompt,
            "stream": True,
            "keep_alive": "10m",
            "options": {
                "temperature": temperature,
                "num_predict": num_predict,
                "top_p": 0.9,
            },
        }
        if system:
            body_dict["system"] = system

        payload = json.dumps(body_dict).encode()
        request = urllib.request.Request(
            f"{self.base_url}/api/generate",
            data=payload,
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=self.timeout) as response:
            for raw_line in response:
                line = raw_line.decode("utf-8", errors="replace").strip()
                if not line:
                    continue
                chunk = json.loads(line)
                delta = str(chunk.get("response", ""))
                if delta:
                    yield delta
                if chunk.get("done"):
                    break
