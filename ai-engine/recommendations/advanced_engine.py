"""Advanced AI orchestration reusing MAX's shared OllamaClient & lifecycle probe."""

from __future__ import annotations

import urllib.error
from typing import Any

from analysis.advanced_analyzer import build_advanced_intelligence_bundle
from inference.ollama_client import OllamaClient
from models.lifecycle import probe_ollama_status
from prompts.advanced_prompts import build_advanced_ai_prompt


def generate_advanced_ai_report(
    *,
    snapshot: dict[str, Any],
    workspaces: list[dict[str, Any]],
    workspace_items: list[dict[str, Any]],
    habit_completions: list[dict[str, Any]],
    strategy_history: list[dict[str, Any]],
    today_iso: str,
    now_iso: str,
    user_prompt: str | None = None,
    focus_goal_id: str | None = None,
    user_context: dict[str, Any] | None = None,
    client: OllamaClient | None = None,
) -> dict[str, Any]:
    """Compute grounded multi-workspace intelligence and synthesize via local Ollama."""
    active_client = client or OllamaClient()
    bundle = build_advanced_intelligence_bundle(
        snapshot=snapshot,
        workspaces=workspaces,
        workspace_items=workspace_items,
        habit_completions=habit_completions,
        strategy_history=strategy_history,
        today_iso=today_iso,
        now_iso=now_iso,
        focus_goal_id=focus_goal_id,
    )

    status_info = probe_ollama_status(active_client)
    generated_with_ai = False
    unavailable_reason: str | None = None
    answer: str | None = None

    if status_info["available"]:
        system_prompt, prompt_text, temperature, num_predict = build_advanced_ai_prompt(
            bundle=bundle,
            user_prompt=user_prompt,
            user_context=user_context,
        )
        try:
            text = active_client.generate(
                prompt_text,
                system=system_prompt,
                temperature=temperature,
                num_predict=num_predict,
            ).strip()
            if text:
                generated_with_ai = True
                answer = text
                bundle["deepIntelligence"]["narrative"] = text
            else:
                unavailable_reason = f"Local model '{active_client.model}' returned an empty response."
        except (urllib.error.URLError, OSError, TimeoutError, ValueError) as exc:
            unavailable_reason = (
                f"Ollama generation failed for model '{active_client.model}' ({type(exc).__name__})."
            )
    else:
        unavailable_reason = status_info.get("reason")

    return {
        "generatedAt": now_iso,
        "generatedWithAi": generated_with_ai,
        "model": active_client.model,
        "unavailableReason": unavailable_reason,
        "answer": answer,
        "deepIntelligence": bundle["deepIntelligence"],
        "crossWorkspace": bundle["crossWorkspace"],
        "intelligentPlanning": bundle["intelligentPlanning"],
        "predictiveInsights": bundle["predictiveInsights"],
        "personalizedStrategy": bundle["personalizedStrategy"],
    }

