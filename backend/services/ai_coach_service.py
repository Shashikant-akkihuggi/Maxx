"""Service adapter connecting FastAPI backend to the independent `ai-engine` package."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

from services.workspace_tools import validate_planned_actions

_AI_ENGINE_ROOT = Path(__file__).resolve().parents[2] / "ai-engine"
if str(_AI_ENGINE_ROOT) not in sys.path:
    sys.path.insert(0, str(_AI_ENGINE_ROOT))

from models.lifecycle import probe_ollama_status  # noqa: E402
from recommendations.coach_engine import (  # noqa: E402
    confirm_action_execution,
    generate_coach_response,
)


def get_ai_model_status() -> dict[str, Any]:
    """Return local Ollama availability and configured model readiness."""
    return probe_ollama_status()


def run_ai_coach_analysis(
    prompt: str,
    snapshot: dict[str, Any],
    today_iso: str,
    history: list[dict[str, Any]] | None = None,
    user_context: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """
    Delegate intent routing, analysis, action planning, and Ollama inference to `ai-engine`,
    then authorize any proposed workspace actions at the backend boundary.
    """
    result = generate_coach_response(
        user_prompt=prompt,
        snapshot=snapshot,
        today_iso=today_iso,
        history=history,
        user_context=user_context,
    )

    if result.get("status") == "action_ready":
        valid_actions, rejection_reason = validate_planned_actions(
            list(result.get("plannedActions") or []),
            snapshot,
        )
        if rejection_reason:
            return {
                **result,
                "status": "needs_clarification",
                "clarificationQuestion": rejection_reason,
                "aiGuidance": rejection_reason,
                "plannedActions": [],
            }
        result["plannedActions"] = valid_actions

    return result


def confirm_ai_action_execution(
    prompt: str,
    executed_actions: list[dict[str, Any]],
    today_iso: str,
) -> dict[str, Any]:
    """Pass real Firestore execution results back to the AI coach for confirmation."""
    return confirm_action_execution(
        user_prompt=prompt,
        executed_actions=executed_actions,
        today_iso=today_iso,
    )
