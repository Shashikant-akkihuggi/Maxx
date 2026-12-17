"""Orchestrates intent routing, grounded retrieval, action planning, and local Ollama coaching."""

from __future__ import annotations

import threading
import time
import urllib.error
from typing import Any, Iterator

from analysis.action_planner import plan_workspace_action
from analysis.context_retriever import retrieve_relevant_context
from analysis.identity_resolver import resolve_identity_response
from analysis.intent_classifier import classify_intent
from analysis.multilingual import (
    localized_fallback_confirmation,
    localized_navigation_summary,
    localized_uncertain_speech_clarification,
    resolve_effective_response_language,
)
from analysis.multilingual_responder import build_grounded_indic_response
from analysis.productivity_analyzer import analyze_productivity_snapshot
from inference.ollama_client import OllamaClient
from models.lifecycle import probe_ollama_status
from prompts.coach_prompts import build_intent_prompt
from voice.speech_formatter import format_for_conversational_speech, split_speakable_sentences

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


def _prepare_coach_turn(
    *,
    user_prompt: str,
    snapshot: dict[str, Any],
    today_iso: str,
    history: list[dict[str, Any]] | None,
    user_context: dict[str, Any] | None,
    workspace_context: dict[str, Any] | None = None,
    active_client: OllamaClient,
    input_language: str | None,
    response_language: str | None,
    speech_uncertain: bool,
    interaction_mode: str,
) -> tuple[dict[str, Any] | None, dict[str, Any]]:
    """
    Shared deterministic routing + preparation phase for both standard and streaming coach turns.
    Returns `(immediate_response_or_none, context_bundle)`.
    """
    observed = analyze_productivity_snapshot(snapshot, today_iso)
    eff_lang = resolve_effective_response_language(
        user_prompt,
        input_language=input_language,
        response_language=response_language,
    )
    intent = classify_intent(user_prompt, history=history, client=active_client)
    show_snapshot = intent in _SNAPSHOT_VISIBLE_INTENTS

    if intent == "identity_question":
        identity_reply = resolve_identity_response(
            user_prompt,
            user_context=user_context,
            response_language=eff_lang,
        )
        return (
            {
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
                "responseLanguage": eff_lang,
            },
            {},
        )

    if speech_uncertain and intent in {"task_action", "goal_action", "habit_action", "calendar_action"}:
        clarify_msg = localized_uncertain_speech_clarification(user_prompt, eff_lang)
        return (
            {
                "status": "needs_clarification",
                "intent": intent,
                "generatedWithAi": False,
                "model": active_client.model,
                "unavailableReason": None,
                "observed": observed,
                "aiGuidance": clarify_msg,
                "suggestedPriorities": [],
                "clarificationQuestion": clarify_msg,
                "plannedActions": [],
                "referencedEntityIds": {},
                "showObservedSnapshot": False,
                "responseLanguage": eff_lang,
            },
            {},
        )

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
            return (
                {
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
                    "responseLanguage": eff_lang,
                },
                {},
            )

        planned_actions = plan.get("plannedActions") or []
        if intent == "navigation_action":
            for act in planned_actions:
                label = str((act.get("params") or {}).get("label") or "").strip()
                if label:
                    act["summary"] = localized_navigation_summary(label, eff_lang)
        return (
            {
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
                "responseLanguage": eff_lang,
            },
            {},
        )

    context_snippet, refs = retrieve_relevant_context(
        intent=intent,
        prompt=user_prompt,
        snapshot=snapshot,
        observed=observed,
        today_iso=today_iso,
        history=history,
    )

    indic_grounded = build_grounded_indic_response(
        intent=intent,
        user_prompt=user_prompt,
        snapshot=snapshot,
        observed=observed,
        today_iso=today_iso,
        lang=eff_lang,
        interaction_mode=interaction_mode,
    )
    if indic_grounded is not None:
        return (
            {
                "status": "ok",
                "intent": intent,
                "generatedWithAi": False,
                "model": active_client.model,
                "unavailableReason": None,
                "observed": observed,
                "aiGuidance": indic_grounded["aiGuidance"],
                "suggestedPriorities": indic_grounded["suggestedPriorities"],
                "clarificationQuestion": None,
                "plannedActions": [],
                "referencedEntityIds": refs,
                "showObservedSnapshot": show_snapshot,
                "responseLanguage": eff_lang,
            },
            {},
        )

    status_info = probe_ollama_status(active_client)
    if not status_info["available"]:
        return (
            {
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
                "responseLanguage": eff_lang,
            },
            {},
        )

    system_prompt, prompt_text, temperature, num_predict = build_intent_prompt(
        intent=intent,
        user_prompt=user_prompt,
        context_snippet=context_snippet,
        history=history,
        user_context=user_context,
        workspace_context=workspace_context,
        response_language=eff_lang,
        interaction_mode=interaction_mode,
    )
    return None, {
        "intent": intent,
        "observed": observed,
        "refs": refs,
        "showSnapshot": show_snapshot,
        "effLang": eff_lang,
        "systemPrompt": system_prompt,
        "promptText": prompt_text,
        "temperature": temperature,
        "numPredict": num_predict,
    }


def generate_coach_response(
    user_prompt: str,
    snapshot: dict[str, Any],
    today_iso: str,
    history: list[dict[str, Any]] | None = None,
    user_context: dict[str, Any] | None = None,
    workspace_context: dict[str, Any] | None = None,
    client: OllamaClient | None = None,
    input_language: str | None = None,
    response_language: str | None = None,
    speech_uncertain: bool = False,
    interaction_mode: str = "text",
) -> dict[str, Any]:
    """
    Classify intent and route to either:
    - Authorized workspace action planner (clarifies missing params, prepares validated tools)
    - Targeted local Ollama inference with compact, intent-specific prompts and history
    Never fabricates records, product claims, or offline AI responses.
    """
    active_client = client or OllamaClient()
    immediate, bundle = _prepare_coach_turn(
        user_prompt=user_prompt,
        snapshot=snapshot,
        today_iso=today_iso,
        history=history,
        user_context=user_context,
        workspace_context=workspace_context,
        active_client=active_client,
        input_language=input_language,
        response_language=response_language,
        speech_uncertain=speech_uncertain,
        interaction_mode=interaction_mode,
    )
    if immediate is not None:
        return immediate

    intent = bundle["intent"]
    observed = bundle["observed"]
    refs = bundle["refs"]
    show_snapshot = bundle["showSnapshot"]
    eff_lang = bundle["effLang"]

    try:
        raw_response = active_client.generate(
            bundle["promptText"],
            system=bundle["systemPrompt"],
            temperature=bundle["temperature"],
            num_predict=bundle["numPredict"],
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
            "responseLanguage": eff_lang,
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
            "responseLanguage": eff_lang,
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
        "responseLanguage": eff_lang,
    }


def stream_coach_response(
    user_prompt: str,
    snapshot: dict[str, Any],
    today_iso: str,
    history: list[dict[str, Any]] | None = None,
    user_context: dict[str, Any] | None = None,
    workspace_context: dict[str, Any] | None = None,
    client: OllamaClient | None = None,
    input_language: str | None = None,
    response_language: str | None = None,
    speech_uncertain: bool = False,
    interaction_mode: str = "voice",
    cancel_event: threading.Event | None = None,
) -> Iterator[dict[str, Any]]:
    """
    Yield real-time turn metadata, token deltas, and speakable sentence chunks so
    TTS begins generating on sentence #0 while Ollama streams the remainder.
    """
    active_client = client or OllamaClient()
    started_at = time.perf_counter()

    immediate, bundle = _prepare_coach_turn(
        user_prompt=user_prompt,
        snapshot=snapshot,
        today_iso=today_iso,
        history=history,
        user_context=user_context,
        workspace_context=workspace_context,
        active_client=active_client,
        input_language=input_language,
        response_language=response_language,
        speech_uncertain=speech_uncertain,
        interaction_mode=interaction_mode,
    )
    if immediate is not None:
        yield {"type": "immediate", "payload": immediate}
        reply_text = str(immediate.get("aiGuidance") or immediate.get("clarificationQuestion") or "").strip()
        if reply_text and immediate.get("status") in ("ok", "needs_clarification"):
            spoken = format_for_conversational_speech(reply_text, str(immediate.get("responseLanguage") or "en"))
            sentences, _ = split_speakable_sentences(spoken, flush=True)
            for idx, sent in enumerate(sentences):
                yield {
                    "type": "sentence_ready",
                    "index": idx,
                    "text": sent,
                    "language": immediate.get("responseLanguage") or "en",
                    "sentenceMs": int((time.perf_counter() - started_at) * 1000),
                }
        yield {
            "type": "done",
            "payload": immediate,
            "metrics": {
                "llmTtftMs": 0,
                "llmTotalMs": int((time.perf_counter() - started_at) * 1000),
            },
        }
        return

    intent = bundle["intent"]
    observed = bundle["observed"]
    refs = bundle["refs"]
    show_snapshot = bundle["showSnapshot"]
    eff_lang = bundle["effLang"]

    yield {
        "type": "meta",
        "payload": {
            "status": "ok",
            "intent": intent,
            "generatedWithAi": True,
            "model": active_client.model,
            "unavailableReason": None,
            "observed": observed,
            "suggestedPriorities": [],
            "clarificationQuestion": None,
            "plannedActions": [],
            "referencedEntityIds": refs,
            "showObservedSnapshot": show_snapshot,
            "responseLanguage": eff_lang,
        },
    }

    full_raw = ""
    speak_buffer = ""
    sentence_idx = 0
    ttft_ms: int | None = None
    first_sentence_ms: int | None = None

    try:
        for delta in active_client.generate_stream(
            bundle["promptText"],
            system=bundle["systemPrompt"],
            temperature=bundle["temperature"],
            num_predict=bundle["numPredict"],
        ):
            if cancel_event is not None and cancel_event.is_set():
                return
            if ttft_ms is None:
                ttft_ms = int((time.perf_counter() - started_at) * 1000)
            full_raw += delta
            speak_buffer += delta
            yield {"type": "text_delta", "delta": delta}

            ready_chunks, speak_buffer = split_speakable_sentences(speak_buffer, flush=False)
            for raw_chunk in ready_chunks:
                spoken = format_for_conversational_speech(raw_chunk, eff_lang)
                if not spoken:
                    continue
                if first_sentence_ms is None:
                    first_sentence_ms = int((time.perf_counter() - started_at) * 1000)
                yield {
                    "type": "sentence_ready",
                    "index": sentence_idx,
                    "text": spoken,
                    "language": eff_lang,
                    "sentenceMs": int((time.perf_counter() - started_at) * 1000),
                }
                sentence_idx += 1
    except (urllib.error.URLError, OSError, TimeoutError, ValueError) as exc:
        err_payload = {
            "status": "model_unavailable",
            "intent": intent,
            "generatedWithAi": False,
            "model": active_client.model,
            "unavailableReason": f"Ollama streaming failed for model '{active_client.model}' ({type(exc).__name__}).",
            "observed": observed,
            "aiGuidance": "",
            "suggestedPriorities": [],
            "clarificationQuestion": None,
            "plannedActions": [],
            "referencedEntityIds": refs,
            "showObservedSnapshot": show_snapshot,
            "responseLanguage": eff_lang,
        }
        yield {"type": "immediate", "payload": err_payload}
        yield {"type": "done", "payload": err_payload, "metrics": {"llmTtftMs": ttft_ms or 0, "llmTotalMs": int((time.perf_counter() - started_at) * 1000)}}
        return

    if cancel_event is not None and cancel_event.is_set():
        return

    # Flush final trailing clause cleanly
    tail_chunks, _ = split_speakable_sentences(speak_buffer, flush=True)
    for raw_chunk in tail_chunks:
        spoken = format_for_conversational_speech(raw_chunk, eff_lang)
        if not spoken:
            continue
        if first_sentence_ms is None:
            first_sentence_ms = int((time.perf_counter() - started_at) * 1000)
        yield {
            "type": "sentence_ready",
            "index": sentence_idx,
            "text": spoken,
            "language": eff_lang,
            "sentenceMs": int((time.perf_counter() - started_at) * 1000),
        }
        sentence_idx += 1

    raw_clean = full_raw.strip()
    priorities = _extract_priorities(raw_clean) if intent == "productivity_recommendation" else []
    cleaned_guidance = "\n".join(
        line for line in raw_clean.splitlines() if not line.strip().startswith("- PRIORITY:")
    ).strip() or raw_clean

    final_payload = {
        "status": "ok" if cleaned_guidance else "model_unavailable",
        "intent": intent,
        "generatedWithAi": bool(cleaned_guidance),
        "model": active_client.model,
        "unavailableReason": None if cleaned_guidance else "Model returned an empty response.",
        "observed": observed,
        "aiGuidance": cleaned_guidance,
        "suggestedPriorities": priorities,
        "clarificationQuestion": None,
        "plannedActions": [],
        "referencedEntityIds": refs,
        "showObservedSnapshot": show_snapshot,
        "responseLanguage": eff_lang,
    }
    yield {
        "type": "done",
        "payload": final_payload,
        "metrics": {
            "llmTtftMs": ttft_ms or 0,
            "llmFirstSentenceMs": first_sentence_ms or 0,
            "llmTotalMs": int((time.perf_counter() - started_at) * 1000),
        },
    }


def confirm_action_execution(
    user_prompt: str,
    executed_actions: list[dict[str, Any]],
    today_iso: str,
    client: OllamaClient | None = None,
    input_language: str | None = None,
    response_language: str | None = None,
    interaction_mode: str = "text",
) -> dict[str, Any]:
    """
    Generate a verified Markdown confirmation strictly from real execution results
    (never from the unexecuted plan). Falls back cleanly if Ollama is offline.
    """
    active_client = client or OllamaClient()
    eff_lang = resolve_effective_response_language(
        user_prompt,
        input_language=input_language,
        response_language=response_language,
    )
    succeeded = [a for a in executed_actions if a.get("status") == "succeeded"]
    failed = [a for a in executed_actions if a.get("status") == "failed"]

    if interaction_mode == "voice" and not failed and succeeded:
        summaries = ", ".join(str(item.get("summary") or item.get("tool")) for item in succeeded)
        if eff_lang == "kn":
            voice_msg = f"ಆಯಿತು, ನಿಮ್ಮ ವರ್ಕ್‌ಸ್ಪೇಸ್‌ನಲ್ಲಿ ಪೂರ್ಣಗೊಂಡಿದೆ: {summaries}."
        elif eff_lang == "hi":
            voice_msg = f"हो गया, मैंने इसे अपडेट कर दिया है: {summaries}।"
        else:
            voice_msg = f"Done. {summaries}."
        return {
            "generatedWithAi": False,
            "model": active_client.model,
            "aiGuidance": voice_msg,
            "responseLanguage": eff_lang,
        }

    fallback_text = localized_fallback_confirmation(succeeded, failed, eff_lang)

    status_info = probe_ollama_status(active_client)
    if not status_info["available"] or failed or eff_lang in ("kn", "hi"):
        return {
            "generatedWithAi": False,
            "model": active_client.model,
            "aiGuidance": fallback_text,
            "responseLanguage": eff_lang,
        }

    facts = "\n".join(
        f"- {a.get('tool')}: {a.get('summary')} (status={a.get('status')}, id={a.get('recordId') or 'n/a'})"
        for a in executed_actions
    )
    lang_note = (
        "Respond strictly in natural Kannada (ಕನ್ನಡ script) keeping entity titles exact."
        if eff_lang == "kn"
        else (
            "Respond strictly in natural Hindi (Devanagari script) keeping entity titles exact."
            if eff_lang == "hi"
            else "Respond cleanly in English."
        )
    )
    try:
        raw = active_client.generate(
            f"Today: {today_iso}\nUser request: {user_prompt}\nSaved records:\n{facts}\n\n"
            f"Write 1 concise, friendly sentence in Markdown confirming what was saved in MAX (include title and due/target date if present; do not quote the reply or mention internal status words). {lang_note}",
            system="You are MAX AI confirming real saved database actions cleanly. Never invent items.",
            temperature=0.15,
            num_predict=110,
        ).strip()
        if raw:
            return {
                "generatedWithAi": True,
                "model": active_client.model,
                "aiGuidance": raw,
                "responseLanguage": eff_lang,
            }
    except (urllib.error.URLError, OSError, TimeoutError, ValueError):
        pass

    return {
        "generatedWithAi": False,
        "model": active_client.model,
        "aiGuidance": fallback_text,
        "responseLanguage": eff_lang,
    }
