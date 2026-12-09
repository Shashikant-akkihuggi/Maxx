"""Orchestrates grounded productivity coaching using local Ollama inference."""

from __future__ import annotations

import urllib.error
from typing import Any

from analysis.productivity_analyzer import analyze_productivity_snapshot
from inference.ollama_client import OllamaClient
from models.lifecycle import probe_ollama_status
from prompts.coach_prompts import build_coach_prompt


def _extract_priorities(ai_text: str) -> list[str]:
    priorities: list[str] = []
    for line in ai_text.splitlines():
        stripped = line.strip()
        if stripped.startswith("- PRIORITY:"):
            item = stripped.removeprefix("- PRIORITY:").strip()
            if item:
                priorities.append(item)
    return priorities[:5]


def generate_coach_response(
    user_prompt: str,
    snapshot: dict[str, Any],
    today_iso: str,
    client: OllamaClient | None = None,
) -> dict[str, Any]:
    """
    Analyze actual productivity records and invoke local Ollama if available.
    Never invents records or pretends AI text was generated when offline.
    """
    active_client = client or OllamaClient()
    observed = analyze_productivity_snapshot(snapshot, today_iso)
    status_info = probe_ollama_status(active_client)

    if not status_info["available"]:
        return {
            "status": "model_unavailable",
            "generatedWithAi": False,
            "model": active_client.model,
            "unavailableReason": status_info["reason"],
            "observed": observed,
            "aiGuidance": "",
            "suggestedPriorities": [],
        }

    prompt = build_coach_prompt(user_prompt, observed, snapshot)
    try:
        raw_response = active_client.generate(prompt).strip()
    except (urllib.error.URLError, OSError, TimeoutError, ValueError) as exc:
        return {
            "status": "model_unavailable",
            "generatedWithAi": False,
            "model": active_client.model,
            "unavailableReason": (
                f"Ollama generation failed for model '{active_client.model}' "
                f"({type(exc).__name__})."
            ),
            "observed": observed,
            "aiGuidance": "",
            "suggestedPriorities": [],
        }

    if not raw_response:
        return {
            "status": "model_unavailable",
            "generatedWithAi": False,
            "model": active_client.model,
            "unavailableReason": "Model returned an empty response.",
            "observed": observed,
            "aiGuidance": "",
            "suggestedPriorities": [],
        }

    return {
        "status": "ok",
        "generatedWithAi": True,
        "model": active_client.model,
        "unavailableReason": None,
        "observed": observed,
        "aiGuidance": raw_response,
        "suggestedPriorities": _extract_priorities(raw_response),
    }

