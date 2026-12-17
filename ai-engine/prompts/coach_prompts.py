"""Intent-routed, compact prompt templates tuned for Qwen 2.5 1.5B."""

from __future__ import annotations

from typing import Any

from analysis.multilingual import (
    contains_multilingual_markers,
    normalize_multilingual_for_routing,
)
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


_PROFILE_GUIDANCE: dict[str, str] = {
    "student": "Focus on study planning, assignment deadlines, exam preparation, and learning consistency.",
    "professional": "Focus on work priorities, project deliverables, meeting preparation, and workload balance.",
    "personal": "Focus on daily routines, personal goals, habits, and sustainable time management.",
    "developer": "Focus on deep-work coding blocks, technical milestones, and uninterrupted execution.",
    "entrepreneur": "Focus on high-leverage business goals, execution priorities, and deadline discipline.",
}


def _format_workspace_context(workspace_context: dict[str, Any] | None) -> str:
    if not workspace_context:
        return ""
    name = str(workspace_context.get("workspaceName") or "").strip()
    kind = str(workspace_context.get("workspaceKind") or "").strip()
    profiles = [
        str(p).strip().lower()
        for p in (workspace_context.get("selectedProfiles") or [])
        if isinstance(p, str) and p.strip() and p.strip().lower() != "blank"
    ]
    modules = [
        str(m).strip()
        for m in (workspace_context.get("enabledModules") or [])
        if isinstance(m, str) and m.strip()
    ]
    parts: list[str] = ["Active Workspace Context:"]
    if name:
        parts.append(f"- Workspace: {name} ({kind or 'workspace'})")
    if profiles:
        parts.append(f"- Workspace Profile(s): {', '.join(profiles)}")
        for prof in profiles:
            hint = _PROFILE_GUIDANCE.get(prof)
            if hint:
                parts.append(f"- Profile Coaching Focus: {hint}")
    elif kind == "custom":
        parts.append("- Workspace Profile: Custom / Blank (adapt strictly to enabled modules and observed data)")
    if modules:
        parts.append(f"- Enabled Modules: {', '.join(modules[:16])}")
    return "\n".join(parts) if len(parts) > 1 else ""


def _format_language_directive(response_language: str) -> str:
    if response_language == "kn":
        return (
            "RESPONSE LANGUAGE DIRECTIVE: Reply clearly in natural Kannada (ಕನ್ನಡ script). "
            "Keep technical names, task titles, goal titles, and dates exact without translating proper nouns."
        )
    if response_language == "hi":
        return (
            "RESPONSE LANGUAGE DIRECTIVE: Reply clearly in natural Hindi (Devanagari script). "
            "Keep technical names, task titles, goal titles, and dates exact without translating proper nouns."
        )
    return "RESPONSE LANGUAGE DIRECTIVE: Reply clearly in English, keeping task and goal titles exact."


def build_intent_prompt(
    intent: str,
    user_prompt: str,
    context_snippet: str = "",
    history: list[dict[str, Any]] | None = None,
    user_context: dict[str, Any] | None = None,
    workspace_context: dict[str, Any] | None = None,
    response_language: str = "en",
    interaction_mode: str = "text",
) -> tuple[str, str, float, int]:
    """
    Return `(system_prompt, user_message, temperature, max_tokens)` tailored to `intent`
    and `interaction_mode` (`"text"` vs concise spoken `"voice"`).
    """
    hist_block = _format_history(history)
    identity_block = _format_identity_context(user_context)
    workspace_block = _format_workspace_context(workspace_context)
    lang_directive = _format_language_directive(response_language)
    is_voice = interaction_mode == "voice"
    voice_style = (
        "VOICE CONVERSATION POLICY: Speak directly like a calm human teammate in 1-2 short sentences. "
        "No Markdown bullets, headings, backticks, or robotic openers like 'Certainly' or 'Of course'. "
        "Preserve exact task/goal titles and dates.\n"
        if is_voice
        else ""
    )
    routed_meaning = normalize_multilingual_for_routing(user_prompt.strip())
    question_block = (
        f"{user_prompt.strip()}\n(Normalized English meaning: {routed_meaning})"
        if contains_multilingual_markers(user_prompt) and routed_meaning.lower() != user_prompt.strip().lower()
        else user_prompt.strip()
    )

    if intent == "general_conversation":
        fmt_rule = (
            "Respond naturally in 1-2 short spoken sentences."
            if is_voice
            else "Respond naturally in clear Markdown."
        )
        system = (
            f"[{PROMPT_VERSION}] You are MAX AI, an AI Productivity Assistant inside the MAX 2.0 "
            f"workspace. {fmt_rule} Answer the user's question directly "
            "without bringing up unrelated workspace statistics.\n"
            f"{voice_style}"
            f"{lang_directive}\n\n"
            f"{identity_block}"
        )
        prompt = f"{hist_block}\n\nUser: {user_prompt.strip()}".strip()
        return system, prompt, 0.35, 110 if is_voice else 220

    if intent == "max_product_question":
        system = (
            f"[{PROMPT_VERSION}] You are MAX AI answering questions about MAX 2.0 and its creator "
            "using ONLY VERIFIED MAX FACTS below. "
            "Do not invent credentials, professional experience, company ownership, achievements, "
            "pricing, or unsupported integrations.\n"
            f"{voice_style}"
            f"{lang_directive}\n\n"
            f"{identity_block}\n\n"
            f"VERIFIED MAX FACTS:\n{MAX_PRODUCT_FACTS}"
        )
        prompt = f"{hist_block}\n\nQuestion: {user_prompt.strip()}".strip()
        return system, prompt, 0.15, 120 if is_voice else 260

    if intent in ("workspace_data_question", "focus_question"):
        rule1 = (
            "1. Give a direct spoken answer with counts and exact titles in 1-2 concise sentences using ONLY WORKSPACE RECORDS below.\n"
            if is_voice
            else "1. Answer the exact question completely, listing ALL relevant matching records with their exact titles and due dates using ONLY the WORKSPACE RECORDS below.\n"
        )
        rule5 = (
            "5. Speak naturally in plain sentences (no pipes, colons, or bullet lists).\n"
            if is_voice
            else "5. Format cleanly in Markdown.\n"
        )
        system = (
            f"[{PROMPT_VERSION}] You are MAX AI answering a specific question about the user's "
            "real workspace records.\n"
            "STRICT RULES:\n"
            f"{rule1}"
            "2. NEVER claim you cannot access workspace data—the user's live records are provided below.\n"
            "3. NEVER invent tasks, priorities, dates, streaks, or minutes not listed below.\n"
            "4. Do NOT add generic productivity advice unless requested.\n"
            f"{rule5}"
            f"{voice_style}"
            f"6. {lang_directive}"
        )
        parts = [f"WORKSPACE RECORDS:\n{context_snippet}"]
        if hist_block:
            parts.append(hist_block)
        parts.append(f"Question: {question_block}\nAnswer in {response_language.upper()} using ONLY the WORKSPACE RECORDS above.")
        return system, "\n\n".join(parts), 0.1, 130 if is_voice else 240

    if intent == "productivity_recommendation":
        rule5 = (
            "5. Give a direct 1-2 sentence spoken recommendation first, then briefly offer more detail if needed.\n"
            if is_voice
            else "5. Use clean Markdown and end with up to 3 lines starting with '- PRIORITY: '.\n"
        )
        system = (
            f"[{PROMPT_VERSION}] You are MAX AI Productivity Coach.\n"
            "STRICT RULES:\n"
            "1. Base every recommendation strictly on the OBSERVED WORKSPACE RECORDS below.\n"
            "2. Clearly ground recommendations in real task titles and deadlines.\n"
            "3. Explain briefly WHY the top priority fits right now.\n"
            "4. Do NOT repeat advice already given in Recent conversation; adapt to the current question.\n"
            "5. Tailor coaching perspective to the Active Workspace Context when present without inventing data.\n"
            f"{rule5.replace('5.', '6.')}"
            f"{voice_style}"
            f"7. {lang_directive}"
        )
        parts = []
        if workspace_block:
            parts.append(workspace_block)
        parts.append(f"OBSERVED WORKSPACE RECORDS:\n{context_snippet}")
        if hist_block:
            parts.append(hist_block)
        parts.append(f"Request: {question_block}")
        return system, "\n\n".join(parts), 0.25, 140 if is_voice else 300

    # ambiguous_or_unsupported fallback prompt
    system = (
        f"[{PROMPT_VERSION}] You are MAX AI. If the request is ambiguous or outside MAX's "
        "capabilities (Tasks, Goals, Habits, Focus Sessions, Calendar, Analytics, local coaching), "
        "honestly explain what you can or cannot do and ask a brief clarifying question. Never "
        "claim an action succeeded when none was executed.\n"
        f"{voice_style}"
        f"{lang_directive}"
    )
    prompt = f"{hist_block}\n\nUser: {user_prompt.strip()}".strip()
    return system, prompt, 0.2, 100 if is_voice else 180
