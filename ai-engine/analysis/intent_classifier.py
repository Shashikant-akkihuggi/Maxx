"""Deterministic + context-aware intent classification for MAX AI Coach."""

from __future__ import annotations

import json
import re
from typing import Any

from analysis.identity_resolver import is_identity_question
from analysis.multilingual import (
    contains_multilingual_markers,
    normalize_multilingual_for_routing,
)

INTENTS = (
    "general_conversation",
    "identity_question",
    "max_product_question",
    "workspace_data_question",
    "productivity_recommendation",
    "task_action",
    "goal_action",
    "habit_action",
    "calendar_action",
    "navigation_action",
    "focus_question",
    "ambiguous_or_unsupported",
)

_UNSUPPORTED_EXTERNAL_RE = re.compile(
    r"\b(send\s+(an?\s+)?email|book\s+(a\s+)?flight|order\s+food|call\s+uber|"
    r"check\s+the\s+weather|stock\s+price|browse\s+the\s+web|slack\s+message|"
    r"whatsapp|twitter|instagram)\b",
    re.IGNORECASE,
)

_MAX_PRODUCT_RE = re.compile(
    r"\b(what\s+is\s+max|about\s+max|explain\s+max|how\s+does\s+max\s+work|max\s+modules|"
    r"features\s+of\s+max|what\s+can\s+max\s+do|what\s+model\s+does\s+max|why\s+max)\b",
    re.IGNORECASE,
)

_ACTION_VERBS_RE = re.compile(
    r"\b(create|add|new|make|schedule|book|update|edit|change|rename|set|"
    r"complete|finish|mark|check\s+in|undo|reopen|delete|remove|archive|pause)\b",
    re.IGNORECASE,
)

_FOLLOWUP_PRONOUN_RE = re.compile(
    r"\b(it|its|that|this|them|those|that\s+one|same\s+task|same\s+goal|same\s+habit)\b",
    re.IGNORECASE,
)

_RECOMMENDATION_RE = re.compile(
    r"\b(what\s+should\s+i\s+(do|focus|work|prioritize)|prioritize\s+today|"
    r"recommend|recommendations|improve|improvements|advice|coaching|"
    r"suggest\s+(daily\s+)?priorit|what\s+next|how\s+can\s+i\s+be\s+more\s+productive|"
    r"help\s+me\s+plan|organize(?:\s+(?:my\s+)?(?:tasks?|day|week|schedule))?|"
    r"daily\s+plan|plan\s+for\s+today|schedule\s+plan|plan\s+(?:my|today|week|schedule|do))\b",
    re.IGNORECASE,
)

_FOCUS_WORD_RE = re.compile(
    r"\b(focus\s+session|focus\s+sessions|focus\s+history|focus\s+time|"
    r"pomodoro|deep\s+work|minutes\s+did\s+i\s+focus|hours\s+did\s+i\s+focus)\b",
    re.IGNORECASE,
)

_WORKSPACE_QUERY_RE = re.compile(
    r"\b(my\s+tasks?|overdue|due\s+today|pending\s+tasks?|completed\s+tasks?|"
    r"my\s+goals?|active\s+goals?|goal\s+progress|milestones?|"
    r"my\s+habits?|habit\s+consisten|streaks?|"
    r"my\s+calendar|schedule\s+today|upcoming\s+events?|deadlines?|events?|"
    r"my\s+productivity|analytics|stats|summary|summarize\s+my)\b",
    re.IGNORECASE,
)

_NAVIGATION_CMD_RE = re.compile(
    r"^(?:please\s+|can\s+you\s+|could\s+you\s+)?"
    r"(?:open|show|go\s+to|go|navigate\s+to|navigate|switch\s+to|take\s+me\s+to|view)"
    r"(?:\s+(?:the|my))?(?:\s+.*)?$|"
    r"^(?:please\s+)?start\s+focus(?:\s+(?:mode|view|page|timer|sessions?))?[!?. ]*$|"
    r"^(?:my\s+)?(?:dashboard|home|overview|tasks?|goals?|habits?|focus(?:\s+sessions?)?|calendar|schedule|analytics|productivity\s+analytics|ai\s+coach|coach)\s+(?:open|show)(?:\s+do)?[!?. ]*$",
    re.IGNORECASE,
)

_DATA_QUALIFIER_RE = re.compile(
    r"\b(overdue|due\s+today|pending|completed|priority|progress|summary|summarize|"
    r"how\s+many|streaks?|consistency|history|what\s+tasks?|which\s+|scheduled)\b",
    re.IGNORECASE,
)

_MUTATION_PREFIX_RE = re.compile(
    r"^(?:please\s+|can\s+you\s+|could\s+you\s+)?"
    r"(?:create|add|new|make|schedule|update|edit|change|rename|set|complete|"
    r"finish|mark|check\s+in|undo|reopen|delete|remove|archive|pause)\b",
    re.IGNORECASE,
)

_SMALLTALK_RE = re.compile(
    r"^(hi|hello|hey|good\s+(morning|afternoon|evening)|how\s+are\s+you|"
    r"thank\s+you|thanks|who\s+are\s+you|help|what\s+can\s+you\s+do)[!?. ]*$",
    re.IGNORECASE,
)


def _infer_followup_domain(history: list[dict[str, Any]]) -> str | None:
    """Inspect the latest assistant/user turn in reverse to resolve pronoun targets."""
    for turn in reversed(history):
        if turn.get("referencedTaskIds"):
            return "task"
        if turn.get("referencedGoalIds"):
            return "goal"
        if turn.get("referencedHabitIds"):
            return "habit"
        if turn.get("referencedEventIds"):
            return "calendar"
        intent = turn.get("intent")
        if intent == "task_action":
            return "task"
        if intent == "goal_action":
            return "goal"
        if intent == "habit_action":
            return "habit"
        if intent == "calendar_action":
            return "calendar"
        if intent == "focus_question":
            return "focus"
    return None


def _llm_classify_multilingual_fallback(prompt: str, client: Any) -> str | None:
    """Use local Ollama JSON classification only when deterministic multilingual rules are inconclusive."""
    try:
        if not client or not client.is_available():
            return None
        allowed = ", ".join(INTENTS)
        raw = client.generate(
            f"Classify this user message (which may be in English, Kannada, Hindi, or mixed language) "
            f'into exactly one intent from [{allowed}]. Return JSON {{"intent": "<intent>"}}.\nMessage: {prompt}',
            system="Return valid JSON only with key 'intent'.",
            temperature=0.0,
            num_predict=40,
            response_format="json",
        )
        parsed = json.loads(raw)
        candidate = str(parsed.get("intent", "")).strip()
        if candidate in INTENTS:
            return candidate
    except Exception:
        return None
    return None


def classify_intent(
    prompt: str,
    history: list[dict[str, Any]] | None = None,
    client: Any | None = None,
) -> str:
    """Classify the user's message into one of the supported MAX AI Coach intents."""
    text = prompt.strip()
    hist = history or []

    if not text:
        return "ambiguous_or_unsupported"

    routed = normalize_multilingual_for_routing(text)
    lower = routed.lower()

    if _UNSUPPORTED_EXTERNAL_RE.search(lower):
        return "ambiguous_or_unsupported"

    # Explicit user / assistant / developer identity questions (handled deterministically)
    if is_identity_question(text):
        return "identity_question"

    # Explicit MAX product questions (including "what can you do" / "what is MAX")
    if _MAX_PRODUCT_RE.search(lower) or (
        "max" in re.findall(r"\b[a-z]+\b", lower)
        and any(w in lower for w in ("what", "explain", "tell", "describe", "how", "module"))
    ):
        # Exclude "max priority" / "max workspace tasks" if asking about personal data
        if not any(
            personal in lower
            for personal in ("my task", "my goal", "my habit", "my calendar", "overdue")
        ):
            return "max_product_question"

    # Explicit navigation commands ("open calendar", "show tasks", "start focus", "go to dashboard", "open settings")
    # Evaluated before action verbs / workspace queries, while excluding explicit CRUD mutations or filtered data queries.
    if (
        _NAVIGATION_CMD_RE.match(lower)
        and not _MUTATION_PREFIX_RE.match(lower)
        and not _DATA_QUALIFIER_RE.search(lower)
        and not (
            re.match(r"^show\b", lower)
            and (
                any(w in lower for w in ("my task", "my goal", "my habit", "my event"))
                or bool(re.search(r"\b(?:what|how)\b", lower))
            )
        )
    ):
        return "navigation_action"

    has_action_verb = bool(_ACTION_VERBS_RE.search(lower))
    is_question_form = bool(
        re.match(r"^(what|which|when|where|who|why|how|show|list|tell|summarize|analyze|review|do\s+i|are\s+there|is\s+there)\b", lower)
        or lower.endswith("?")
    )

    # Pure action commands (distinguished carefully from questions like "Did I complete my habit?" or "What is my task?")
    if has_action_verb and not (
        is_question_form
        and not re.match(r"^(can\s+you|please|could\s+you|would\s+you)\s+(create|add|make|update|edit|change|set|mark|complete|finish|reopen|delete|remove|schedule)\b", lower)
    ):
        if re.search(r"\b(calendar|event|meeting|appointment)\b", lower):
            return "calendar_action"
        if re.search(r"\b(habit|habits|check[\s-]?in|streak)\b", lower):
            return "habit_action"
        if re.search(r"\b(goal|goals|milestone|milestones)\b", lower):
            return "goal_action"
        if re.search(r"\b(task|tasks|to-?do|todo|reminder)\b", lower):
            return "task_action"
        # Polite or direct mutation follow-up like "mark it done", "set its priority to high", "delete it"
        if _FOLLOWUP_PRONOUN_RE.search(lower):
            domain = _infer_followup_domain(hist)
            if domain == "task":
                return "task_action"
            if domain == "goal":
                return "goal_action"
            if domain == "habit":
                return "habit_action"
            if domain == "calendar":
                return "calendar_action"
            return "ambiguous_or_unsupported"
        # Short bare command like "delete everything" or "do it" without target domain
        if re.match(r"^(create|add|delete|remove|update|complete|schedule)\s+(it|this|that|everything|all)\b", lower):
            return "ambiguous_or_unsupported"

    # Focus-specific questions (when not asking for general recommendations across everything)
    if _FOCUS_WORD_RE.search(lower) and not _RECOMMENDATION_RE.search(lower):
        return "focus_question"

    # Productivity recommendations (before generic workspace queries so "organize my tasks" / "plan my schedule" route here)
    if _RECOMMENDATION_RE.search(lower):
        return "productivity_recommendation"

    # Workspace data queries & follow-ups
    if _WORKSPACE_QUERY_RE.search(lower):
        return "workspace_data_question"

    if _FOLLOWUP_PRONOUN_RE.search(lower) and (
        is_question_form
        or any(
            k in lower
            for k in ("priority", "status", "due", "deadline", "category", "description", "progress", "detail")
        )
    ):
        domain = _infer_followup_domain(hist)
        if domain == "focus":
            return "focus_question"
        if domain is not None:
            return "workspace_data_question"
        return "ambiguous_or_unsupported"

    # Explicit greetings / capability query
    if _SMALLTALK_RE.match(lower):
        if "what can you do" in lower:
            return "max_product_question"
        if "who are you" in lower:
            return "identity_question"
        return "general_conversation"

    # Very vague 1-2 word ambiguous prompt like "maybe" or "stuff"
    if len(re.findall(r"\w+", lower)) == 1 and lower in {"it", "that", "this", "more", "do", "fix"}:
        return "ambiguous_or_unsupported"

    # Optional Qwen fallback strictly for ambiguous multilingual / code-switched utterances
    if client is not None and contains_multilingual_markers(text) and len(text.split()) >= 2:
        fallback = _llm_classify_multilingual_fallback(text, client)
        if fallback:
            return fallback

    return "general_conversation"

