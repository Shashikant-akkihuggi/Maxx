"""Service adapter connecting FastAPI backend to the independent `ai-engine` package."""

from __future__ import annotations

from collections.abc import Iterator
import sys
import threading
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
    stream_coach_response,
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
    workspace_context: dict[str, Any] | None = None,
    input_language: str | None = None,
    response_language: str | None = None,
    speech_uncertain: bool = False,
    interaction_mode: str = "text",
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
        workspace_context=workspace_context,
        input_language=input_language,
        response_language=response_language,
        speech_uncertain=speech_uncertain,
        interaction_mode=interaction_mode,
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


def stream_ai_coach_analysis(
    prompt: str,
    snapshot: dict[str, Any],
    today_iso: str,
    history: list[dict[str, Any]] | None = None,
    user_context: dict[str, Any] | None = None,
    workspace_context: dict[str, Any] | None = None,
    input_language: str | None = None,
    response_language: str | None = None,
    speech_uncertain: bool = False,
    interaction_mode: str = "voice",
    cancel_event: threading.Event | None = None,
) -> Iterator[dict[str, Any]]:
    """Stream AI coach events and authorize any planned workspace actions cleanly."""
    for event in stream_coach_response(
        user_prompt=prompt,
        snapshot=snapshot,
        today_iso=today_iso,
        history=history,
        user_context=user_context,
        workspace_context=workspace_context,
        input_language=input_language,
        response_language=response_language,
        speech_uncertain=speech_uncertain,
        interaction_mode=interaction_mode,
        cancel_event=cancel_event,
    ):
        ev_type = event.get("type")
        if ev_type in ("immediate", "done"):
            payload = event.get("payload") or {}
            if payload.get("status") == "action_ready":
                valid_actions, rejection_reason = validate_planned_actions(
                    list(payload.get("plannedActions") or []),
                    snapshot,
                )
                if rejection_reason:
                    event["payload"] = {
                        **payload,
                        "status": "needs_clarification",
                        "clarificationQuestion": rejection_reason,
                        "aiGuidance": rejection_reason,
                        "plannedActions": [],
                    }
                else:
                    payload["plannedActions"] = valid_actions
        yield event


def confirm_ai_action_execution(
    prompt: str,
    executed_actions: list[dict[str, Any]],
    today_iso: str,
    input_language: str | None = None,
    response_language: str | None = None,
    interaction_mode: str = "text",
) -> dict[str, Any]:
    """Pass real Firestore execution results back to the AI coach for confirmation."""
    return confirm_action_execution(
        user_prompt=prompt,
        executed_actions=executed_actions,
        today_iso=today_iso,
        input_language=input_language,
        response_language=response_language,
        interaction_mode=interaction_mode,
    )
