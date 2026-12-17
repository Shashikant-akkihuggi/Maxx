"""Service adapter connecting FastAPI backend to the independent `ai-engine` package or Vercel binding."""

from __future__ import annotations

from collections.abc import Iterator
import sys
import threading
from pathlib import Path
from typing import Any

from services import ai_engine_client
from services.workspace_tools import validate_planned_actions

_AI_ENGINE_ROOT = Path(__file__).resolve().parents[2] / "ai-engine"
if _AI_ENGINE_ROOT.is_dir() and str(_AI_ENGINE_ROOT) not in sys.path:
    sys.path.insert(0, str(_AI_ENGINE_ROOT))

try:
    from models.lifecycle import probe_ollama_status
    from recommendations.coach_engine import (
        confirm_action_execution,
        generate_coach_response,
        stream_coach_response,
    )
except ImportError:  # Isolated Vercel backend service without bundled `ai-engine/` directory
    probe_ollama_status = None  # type: ignore[assignment]
    confirm_action_execution = None  # type: ignore[assignment]
    generate_coach_response = None  # type: ignore[assignment]
    stream_coach_response = None  # type: ignore[assignment]


def get_ai_model_status() -> dict[str, Any]:
    """Return local Ollama availability and configured model readiness."""
    if ai_engine_client.get_ai_engine_url():
        try:
            return dict(ai_engine_client.request_json("GET", "/status", timeout=8.0))
        except ai_engine_client.AiEngineHttpError as exc:
            return {
                "available": False,
                "ollamaBaseUrl": "http://localhost:11434",
                "configuredModel": "qwen2.5:1.5b",
                "installedModels": [],
                "modelPresent": False,
                "reason": exc.message,
            }
    if probe_ollama_status is None:
        return {
            "available": False,
            "ollamaBaseUrl": "http://localhost:11434",
            "configuredModel": "qwen2.5:1.5b",
            "installedModels": [],
            "modelPresent": False,
            "reason": "AI Engine binding (AI_ENGINE_URL) is not configured.",
        }
    return probe_ollama_status()


def _apply_action_validation(result: dict[str, Any], snapshot: dict[str, Any]) -> dict[str, Any]:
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
    if ai_engine_client.get_ai_engine_url():
        result = dict(
            ai_engine_client.request_json(
                "POST",
                "/coach/analyze",
                {
                    "prompt": prompt,
                    "snapshot": snapshot,
                    "todayIso": today_iso,
                    "history": history or [],
                    "userContext": user_context,
                    "workspaceContext": workspace_context,
                    "inputLanguage": input_language,
                    "responseLanguage": response_language,
                    "speechUncertain": speech_uncertain,
                    "interactionMode": interaction_mode,
                },
            )
        )
        return _apply_action_validation(result, snapshot)

    if generate_coach_response is None:
        raise RuntimeError("AI Engine is not available (AI_ENGINE_URL unset and no local ai-engine package).")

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
    return _apply_action_validation(result, snapshot)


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
    if ai_engine_client.get_ai_engine_url():
        events = ai_engine_client.stream_ndjson(
            "/coach/stream",
            {
                "prompt": prompt,
                "snapshot": snapshot,
                "todayIso": today_iso,
                "history": history or [],
                "userContext": user_context,
                "workspaceContext": workspace_context,
                "inputLanguage": input_language,
                "responseLanguage": response_language,
                "speechUncertain": speech_uncertain,
                "interactionMode": interaction_mode,
            },
            cancel_event=cancel_event,
        )
    elif stream_coach_response is not None:
        events = stream_coach_response(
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
        )
    else:
        raise RuntimeError("AI Engine is not available (AI_ENGINE_URL unset and no local ai-engine package).")

    for event in events:
        ev_type = event.get("type")
        if ev_type in ("immediate", "done"):
            payload = event.get("payload") or {}
            event["payload"] = _apply_action_validation(dict(payload), snapshot)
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
    if ai_engine_client.get_ai_engine_url():
        return dict(
            ai_engine_client.request_json(
                "POST",
                "/coach/confirm",
                {
                    "prompt": prompt,
                    "executedActions": executed_actions,
                    "todayIso": today_iso,
                    "inputLanguage": input_language,
                    "responseLanguage": response_language,
                    "interactionMode": interaction_mode,
                },
            )
        )
    if confirm_action_execution is None:
        raise RuntimeError("AI Engine is not available (AI_ENGINE_URL unset and no local ai-engine package).")
    return confirm_action_execution(
        user_prompt=prompt,
        executed_actions=executed_actions,
        today_iso=today_iso,
        input_language=input_language,
        response_language=response_language,
        interaction_mode=interaction_mode,
    )
