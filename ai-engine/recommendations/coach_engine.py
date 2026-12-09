"""Orchestrates intent routing, grounded retrieval, action planning, and local Ollama coaching."""

from __future__ import annotations

import urllib.error
from typing import Any

from analysis.action_planner import plan_workspace_action
from analysis.context_retriever import retrieve_relevant_context
from analysis.identity_resolver import resolve_identity_response
from analysis.intent_classifier import classify_intent
from analysis.productivity_analyzer import analyze_productivity_snapshot
from inference.ollama_client import OllamaClient
from models.lifecycle import probe_ollama_status
from prompts.coach_prompts import build_intent_prompt

_ACTION_INTENTS = frozenset(
    {"task_action", "goal_action", "habit_action", "calendar_action", "navigation_action"}
)
_SNAPSHOT_VISIBLE_INTENTS = frozenset(
    {
        "workspace_data_question",
        "productivity_recommendation",
        "focus_question",
        "task_action",
        "goal_action",
        "habit_action",
        "calendar_action",
    }
)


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
    history: list[dict[str, Any]] | None = None,
    user_context: dict[str, Any] | None = None,
    client: OllamaClient | None = None,
) -> dict[str, Any]:
    """
    Classify intent and route to either:
    - Authorized workspace action planner (clarifies missing params, prepares validated tools)
    - Targeted local Ollama inference with compact, intent-specific prompts and history
    Never fabricates records, product claims, or offline AI responses.
    """
    active_client = client or OllamaClient()
    observed = analyze_productivity_snapshot(snapshot, today_iso)
    intent = classify_intent(user_prompt, history=history)
    show_snapshot = intent in _SNAPSHOT_VISIBLE_INTENTS

    # 0. Handle user / assistant / developer identity questions deterministically
    if intent == "identity_question":
        identity_reply = resolve_identity_response(user_prompt, user_context=user_context)
        return {
            "status": identity_reply["status"],
            "intent": intent,
            "generatedWithAi": False,
            "model": active_client.model,
            "unavailableReason": None,
            "observed": observed,
            "aiGuidance": identity_reply["aiGuidance"],
            "suggestedPriorities": [],
            "clarificationQuestion": identity_reply["clarificationQuestion"],
            "plannedActions": [],
            "referencedEntityIds": {},
            "showObservedSnapshot": False,
        }

    # 1. Handle workspace mutation requests via validated action planning + clarification gate
    if intent in _ACTION_INTENTS:
        plan = plan_workspace_action(
            intent=intent,
            prompt=user_prompt,
            snapshot=snapshot,
            today_iso=today_iso,
            history=history,
            client=active_client,
        )
        if plan["status"] == "needs_clarification":
            question = str(plan["clarificationQuestion"] or "Could you clarify what you want to do?")
            return {
                "status": "needs_clarification",
                "intent": intent,
                "generatedWithAi": False,
                "model": active_client.model,
                "unavailableReason": None,
                "observed": observed,
                "aiGuidance": question,
                "suggestedPriorities": [],
                "clarificationQuestion": question,
                "plannedActions": [],
                "referencedEntityIds": plan.get("referencedEntityIds") or {},
                "showObservedSnapshot": False,
            }

        planned_actions = plan.get("plannedActions") or []
        return {
            "status": "action_ready",
            "intent": intent,
            "generatedWithAi": False,
            "model": active_client.model,
            "unavailableReason": None,
            "observed": observed,
            "aiGuidance": "",
            "suggestedPriorities": [],
            "clarificationQuestion": None,
            "plannedActions": planned_actions,
            "referencedEntityIds": plan.get("referencedEntityIds") or {},
            "showObservedSnapshot": False,
        }

    # 2. Retrieve only intent-relevant context + resolve conversation references
    context_snippet, refs = retrieve_relevant_context(
        intent=intent,
        prompt=user_prompt,
        snapshot=snapshot,
        observed=observed,
        today_iso=today_iso,
        history=history,
    )

    # Check local Ollama readiness honestly before attempting inference
    status_info = probe_ollama_status(active_client)
    if not status_info["available"]:
        return {
            "status": "model_unavailable",
            "intent": intent,
            "generatedWithAi": False,
            "model": active_client.model,
            "unavailableReason": status_info["reason"],
            "observed": observed,
            "aiGuidance": "",
            "suggestedPriorities": [],
            "clarificationQuestion": None,
            "plannedActions": [],
            "referencedEntityIds": refs,
            "showObservedSnapshot": show_snapshot,
        }

    system_prompt, prompt_text, temperature, num_predict = build_intent_prompt(
        intent=intent,
        user_prompt=user_prompt,
        context_snippet=context_snippet,
        history=history,
        user_context=user_context,
    )

    try:
        raw_response = active_client.generate(
            prompt_text,
            system=system_prompt,
            temperature=temperature,
            num_predict=num_predict,
        ).strip()
    except (urllib.error.URLError, OSError, TimeoutError, ValueError) as exc:
        return {
            "status": "model_unavailable",
            "intent": intent,
            "generatedWithAi": False,
            "model": active_client.model,
            "unavailableReason": (
                f"Ollama generation failed for model '{active_client.model}' "
                f"({type(exc).__name__})."
            ),
            "observed": observed,
            "aiGuidance": "",
            "suggestedPriorities": [],
            "clarificationQuestion": None,
            "plannedActions": [],
            "referencedEntityIds": refs,
            "showObservedSnapshot": show_snapshot,
        }

    if not raw_response:
        return {
            "status": "model_unavailable",
            "intent": intent,
            "generatedWithAi": False,
            "model": active_client.model,
            "unavailableReason": "Model returned an empty response.",
            "observed": observed,
            "aiGuidance": "",
            "suggestedPriorities": [],
            "clarificationQuestion": None,
            "plannedActions": [],
            "referencedEntityIds": refs,
            "showObservedSnapshot": show_snapshot,
        }

    priorities = _extract_priorities(raw_response) if intent == "productivity_recommendation" else []
    cleaned_guidance = "\n".join(
        line for line in raw_response.splitlines() if not line.strip().startswith("- PRIORITY:")
    ).strip() or raw_response

    return {
        "status": "ok",
        "intent": intent,
        "generatedWithAi": True,
        "model": active_client.model,
        "unavailableReason": None,
        "observed": observed,
        "aiGuidance": cleaned_guidance,
        "suggestedPriorities": priorities,
        "clarificationQuestion": None,
        "plannedActions": [],
        "referencedEntityIds": refs,
        "showObservedSnapshot": show_snapshot,
    }


def confirm_action_execution(
    user_prompt: str,
    executed_actions: list[dict[str, Any]],
    today_iso: str,
    client: OllamaClient | None = None,
) -> dict[str, Any]:
    """
    Generate a verified Markdown confirmation strictly from real execution results
    (never from the unexecuted plan). Falls back cleanly if Ollama is offline.
    """
    active_client = client or OllamaClient()
    succeeded = [a for a in executed_actions if a.get("status") == "succeeded"]
    failed = [a for a in executed_actions if a.get("status") == "failed"]

    fallback_lines: list[str] = []
    if succeeded:
        fallback_lines.append("Completed in your workspace:")
        for item in succeeded:
            rid = f" (`id: {item['recordId']}`)" if item.get("recordId") else ""
            fallback_lines.append(f"- **{item.get('summary', item.get('tool'))}**{rid}")
    if failed:
        fallback_lines.append(
            "\nFailed actions:" if succeeded else "Could not complete the requested action:"
        )
        for item in failed:
            fallback_lines.append(
                f"- {item.get('summary', item.get('tool'))}: {item.get('error', 'Unknown error')}"
            )
    fallback_text = "\n".join(fallback_lines) or "No actions were executed."

    status_info = probe_ollama_status(active_client)
    if not status_info["available"] or failed:
        return {
            "generatedWithAi": False,
            "model": active_client.model,
            "aiGuidance": fallback_text,
        }

    facts = "\n".join(
        f"- {a.get('tool')}: {a.get('summary')} (status={a.get('status')}, id={a.get('recordId') or 'n/a'})"
        for a in executed_actions
    )
    try:
        raw = active_client.generate(
            f"Today: {today_iso}\nUser request: {user_prompt}\nSaved records:\n{facts}\n\n"
            "Write 1 concise, friendly sentence in Markdown confirming what was saved in MAX (include title and due/target date if present; do not quote the reply or mention internal status words).",
            system="You are MAX AI confirming real saved database actions cleanly. Never invent items.",
            temperature=0.15,
            num_predict=110,
        ).strip()
        if raw:
            return {
                "generatedWithAi": True,
                "model": active_client.model,
                "aiGuidance": raw,
            }
    except (urllib.error.URLError, OSError, TimeoutError, ValueError):
        pass

    return {
        "generatedWithAi": False,
        "model": active_client.model,
        "aiGuidance": fallback_text,
    }
