"""Service adapter connecting FastAPI backend to the independent `ai-engine` package."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

_AI_ENGINE_ROOT = Path(__file__).resolve().parents[2] / "ai-engine"
if str(_AI_ENGINE_ROOT) not in sys.path:
    sys.path.insert(0, str(_AI_ENGINE_ROOT))

from models.lifecycle import probe_ollama_status  # noqa: E402
from recommendations.coach_engine import generate_coach_response  # noqa: E402


def get_ai_model_status() -> dict[str, Any]:
    """Return local Ollama availability and installed Gemma model readiness."""
    return probe_ollama_status()


def run_ai_coach_analysis(
    prompt: str,
    snapshot: dict[str, Any],
    today_iso: str,
) -> dict[str, Any]:
    """Delegate productivity analysis + Ollama coaching to `ai-engine`."""
    return generate_coach_response(
        user_prompt=prompt,
        snapshot=snapshot,
        today_iso=today_iso,
    )

