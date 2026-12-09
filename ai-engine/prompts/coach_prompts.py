"""Intent-routed, compact prompt templates tuned for Qwen 2.5 1.5B."""

from __future__ import annotations

from typing import Any

from prompts.product_knowledge import MAX_PRODUCT_FACTS

PROMPT_VERSION = "max-coach-v2"


def _format_history(history: list[dict[str, Any]] | None, max_turns: int = 6) -> str:
    if not history:
        return ""
    recent = history[-max_turns:]
    lines = ["Recent conversation:"]
    for msg in recent:
        role = "User" if msg.get("role") == "user" else "Assistant"
        content = str(msg.get("content", "")).strip()
        if len(content) > 260:
            content = content[:257] + "..."
        lines.append(f"- {role}: {content}")
    return "\n".join(lines)


def _format_identity_context(user_context: dict[str, Any] | None) -> str:
    ctx = user_context or {}
    raw_name = ctx.get("displayName")
    display_name = raw_name.strip() if isinstance(raw_name, str) and raw_name.strip() else None
    user_label = display_name if display_name else "Not configured (do not guess or invent a name)"
    return (
        "Identity Context:\n"
        "- Assistant: MAX AI (AI Productivity Assistant for MAX 2.0)\n"
        "- Developer: Shashikant Shrishail Akkihuggi (Creator and developer of MAX 2.0)\n"
        f"- Current signed-in user: {user_label}\n"
        "Never confuse these three separate identities."
    )


def build_intent_prompt(
    intent: str,
    user_prompt: str,
    context_snippet: str = "",
    history: list[dict[str, Any]] | None = None,
    user_context: dict[str, Any] | None = None,
) -> tuple[str, str, float, int]:
    """
    Return `(system_prompt, user_message, temperature, max_tokens)` tailored to `intent`.
    Keeping prompts short and role-focused dramatically improves Qwen 2.5 1.5B accuracy.
    """
    hist_block = _format_history(history)
    identity_block = _format_identity_context(user_context)

    if intent == "general_conversation":
        system = (
            f"[{PROMPT_VERSION}] You are MAX AI, an AI Productivity Assistant inside the MAX 2.0 "
            "workspace. Respond naturally in clear Markdown. Answer the user's question directly "
            "without bringing up unrelated workspace statistics.\n\n"
            f"{identity_block}"
        )
        prompt = f"{hist_block}\n\nUser: {user_prompt.strip()}".strip()
        return system, prompt, 0.4, 220

    if intent == "max_product_question":
        system = (
            f"[{PROMPT_VERSION}] You are MAX AI answering questions about MAX 2.0 and its creator "
            "using ONLY VERIFIED MAX FACTS below. "
            "Do not invent credentials, professional experience, company ownership, achievements, "
            "pricing, or unsupported integrations.\n\n"
            f"{identity_block}\n\n"
            f"VERIFIED MAX FACTS:\n{MAX_PRODUCT_FACTS}"
        )
        prompt = f"{hist_block}\n\nQuestion: {user_prompt.strip()}".strip()
        return system, prompt, 0.15, 260

    if intent in ("workspace_data_question", "focus_question"):
        system = (
            f"[{PROMPT_VERSION}] You are MAX AI answering a specific question about the user's "
            "real workspace records.\n"
            "STRICT RULES:\n"
            "1. Answer the exact question in your FIRST sentence using ONLY the WORKSPACE RECORDS below.\n"
            "2. NEVER claim you cannot access workspace data—the user's live records are provided below.\n"
            "3. NEVER invent tasks, priorities, dates, streaks, or minutes not listed below.\n"
            "4. Do NOT add generic productivity advice unless requested.\n"
            "5. Format cleanly in Markdown."
        )
        parts = [f"WORKSPACE RECORDS:\n{context_snippet}"]
        if hist_block:
            parts.append(hist_block)
        parts.append(f"Question: {user_prompt.strip()}")
        return system, "\n\n".join(parts), 0.1, 240

    if intent == "productivity_recommendation":
        system = (
            f"[{PROMPT_VERSION}] You are MAX AI Productivity Coach.\n"
            "STRICT RULES:\n"
            "1. Base every recommendation strictly on the OBSERVED WORKSPACE RECORDS below.\n"
            "2. Clearly separate Observed Facts from Suggested Recommendations.\n"
            "3. Explain WHY each suggestion fits the user's real deadlines, priorities, or habits.\n"
            "4. Do NOT repeat advice already given in Recent conversation; adapt to the current question.\n"
            "5. Use clean Markdown and end with up to 3 lines starting with '- PRIORITY: '."
        )
        parts = [f"OBSERVED WORKSPACE RECORDS:\n{context_snippet}"]
        if hist_block:
            parts.append(hist_block)
        parts.append(f"Request: {user_prompt.strip()}")
        return system, "\n\n".join(parts), 0.3, 300

    # ambiguous_or_unsupported fallback prompt
    system = (
        f"[{PROMPT_VERSION}] You are MAX AI. If the request is ambiguous or outside MAX's "
        "capabilities (Tasks, Goals, Habits, Focus Sessions, Calendar, Analytics, local coaching), "
        "honestly explain what you can or cannot do and ask a brief clarifying question. Never "
        "claim an action succeeded when none was executed."
    )
    prompt = f"{hist_block}\n\nUser: {user_prompt.strip()}".strip()
    return system, prompt, 0.2, 180
