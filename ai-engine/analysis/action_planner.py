"""Deterministic + LLM-assisted action parser and clarification detector."""

from __future__ import annotations

import calendar
import datetime
import json
import re
from typing import Any

from analysis.multilingual import normalize_multilingual_for_routing
from inference.ollama_client import OllamaClient

_ISO_DATE_RE = re.compile(r"\b(\d{4}-\d{2}-\d{2})\b")
_TIME_24H_RE = re.compile(r"\b([01]?\d|2[0-3]):([0-5]\d)\b")
_PRIORITY_RE = re.compile(r"\b(urgent|high|medium|low)\b", re.IGNORECASE)

_MONTH_NAMES = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}

_WEEKDAYS = {
    "monday": 0, "mon": 0,
    "tuesday": 1, "tue": 1, "tues": 1,
    "wednesday": 2, "wed": 2,
    "thursday": 3, "thu": 3, "thur": 3, "thurs": 3,
    "friday": 4, "fri": 4,
    "saturday": 5, "sat": 5,
    "sunday": 6, "sun": 6,
}


def _shift_iso(iso_date: str, days: int) -> str:
    base = datetime.date.fromisoformat(iso_date)
    return (base + datetime.timedelta(days=days)).isoformat()


def _end_of_month(year: int, month: int) -> datetime.date:
    last_day = calendar.monthrange(year, month)[1]
    return datetime.date(year, month, last_day)


def _extract_date(prompt: str, today_iso: str) -> str | None:
    result = _extract_date_from_text(prompt, today_iso)
    if result:
        return result
    routed = normalize_multilingual_for_routing(prompt)
    if routed != prompt:
        return _extract_date_from_text(routed, today_iso)
    return None


def _extract_date_from_text(prompt: str, today_iso: str) -> str | None:
    m = _ISO_DATE_RE.search(prompt)
    if m:
        return m.group(1)
    lower = prompt.lower()
    base = datetime.date.fromisoformat(today_iso)

    if "tomorrow" in lower:
        return _shift_iso(today_iso, 1)
    if "today" in lower or "tonight" in lower:
        return today_iso
    if "yesterday" in lower:
        return _shift_iso(today_iso, -1)

    if re.search(r"\b(end\s+of\s+(?:this\s+|the\s+)?month|month\s+end|this\s+month)\b", lower):
        return _end_of_month(base.year, base.month).isoformat()
    if re.search(r"\b(end\s+of\s+next\s+month|next\s+month)\b", lower):
        next_month = 1 if base.month == 12 else base.month + 1
        next_year = base.year + 1 if base.month == 12 else base.year
        return _end_of_month(next_year, next_month).isoformat()
    if re.search(r"\b(end\s+of\s+(?:this\s+|the\s+)?year|this\s+year)\b", lower):
        return f"{base.year}-12-31"
    if re.search(r"\b(end\s+of\s+(?:this\s+|the\s+)?week|this\s+weekend)\b", lower):
        days_until_sun = 6 - base.weekday()
        return (base + datetime.timedelta(days=days_until_sun)).isoformat()
    if "next week" in lower:
        return _shift_iso(today_iso, 7)

    in_days = re.search(r"\bin\s+(\d{1,3})\s+days?\b", lower)
    if in_days:
        return (base + datetime.timedelta(days=int(in_days.group(1)))).isoformat()
    in_weeks = re.search(r"\bin\s+(\d{1,2})\s+weeks?\b", lower)
    if in_weeks:
        return (base + datetime.timedelta(weeks=int(in_weeks.group(1)))).isoformat()

    month_day = re.search(
        r"\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\b",
        lower,
    )
    if month_day:
        mon = _MONTH_NAMES[month_day.group(1)]
        day = int(month_day.group(2))
        try:
            candidate = datetime.date(base.year, mon, day)
            if candidate < base:
                candidate = datetime.date(base.year + 1, mon, day)
            return candidate.isoformat()
        except ValueError:
            pass

    for name, wd in _WEEKDAYS.items():
        if re.search(rf"\b(?:on|by|for|this|next)?\s*{name}\b", lower):
            delta = (wd - base.weekday()) % 7
            if delta == 0 and f"next {name}" in lower:
                delta = 7
            elif delta == 0:
                delta = 7 if "next" in lower else 0
            return (base + datetime.timedelta(days=delta)).isoformat()

    return None


def _extract_time(prompt: str) -> str | None:
    m = _TIME_24H_RE.search(prompt)
    if m:
        return f"{int(m.group(1)):02d}:{m.group(2)}"
    am_pm = re.search(r"\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b", prompt, re.IGNORECASE)
    if am_pm:
        hour = int(am_pm.group(1))
        minute = int(am_pm.group(2) or "0")
        meridiem = am_pm.group(3).lower()
        if meridiem == "pm" and hour != 12:
            hour += 12
        elif meridiem == "am" and hour == 12:
            hour = 0
        if 0 <= hour <= 23 and 0 <= minute <= 59:
            return f"{hour:02d}:{minute:02d}"
    return None


_DATE_STOP_RE = (
    r"\s+(?:"
    r"due\b|"
    r"by\s+(?:the\s+|end\b|tomorrow|today|\d|next\b|in\s+\d|"
    r"jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|"
    r"mon|tue|wed|thu|fri|sat|sun)|"
    r"for\s+(?:today|tomorrow|tonight|this\b|next\b|end\b|"
    r"mon|tue|wed|thu|fri|sat|sun|\d)|"
    r"on\s+(?:\d|mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|"
    r"at\s+\d|"
    r"with\s+(?:priority|due)|"
    r"in\s+(?:category|\d+\s+(?:day|week))|"
    r"today\b|tomorrow\b|tonight\b"
    r")"
)


def _clean_extracted_title(raw: str) -> str:
    cleaned = raw.strip(" .!?,;:-")
    if cleaned and cleaned[0].islower():
        cleaned = cleaned[0].upper() + cleaned[1:]
    return cleaned


def _extract_quoted_or_clause_title(prompt: str, kind_words: str) -> str | None:
    quoted = re.search(r'["\']([^"\']{2,140})["\']', prompt)
    if quoted:
        return _clean_extracted_title(quoted.group(1))

    called = re.search(
        rf"\b(?:called|named|titled)\s+(.+?)(?={_DATE_STOP_RE}|$)",
        prompt,
        re.IGNORECASE,
    )
    if called:
        candidate = _clean_extracted_title(called.group(1))
        if _has_substantive_title_words(candidate):
            return candidate

    to_pattern = re.search(
        rf"\b(?:{kind_words})\s+(?:to|for|:|-)\s+(.+?)(?={_DATE_STOP_RE}|$)",
        prompt,
        re.IGNORECASE,
    )
    if to_pattern:
        candidate = _clean_extracted_title(to_pattern.group(1))
        if _has_substantive_title_words(candidate):
            return candidate

    verb_obj = re.search(
        rf"\b(?:create|add|new|make|schedule)\s+(?:an?\s+)?(?:(?:urgent|high|medium|low|daily|weekday|all[\s-]day)\s+)*(?:{kind_words})\s+(?:to\s+)?(.+?)(?={_DATE_STOP_RE}|$)",
        prompt,
        re.IGNORECASE,
    )
    if verb_obj:
        candidate = _clean_extracted_title(verb_obj.group(1))
        if (
            candidate.lower() not in {"it", "this", "that", "one", "for me"}
            and _has_substantive_title_words(candidate)
        ):
            return candidate

    prefix_obj = re.search(
        rf"\b(?:create|add|make)\s+(.+?)\s+to\s+(?:my\s+)?(?:{kind_words})\b",
        prompt,
        re.IGNORECASE,
    )
    if prefix_obj:
        candidate = _clean_extracted_title(prefix_obj.group(1))
        if _has_substantive_title_words(candidate):
            return candidate

    indic_title = _extract_multilingual_title(prompt)
    if indic_title and _has_substantive_title_words(indic_title):
        return indic_title
    return None


_INDIC_BOILERPLATE_RE = re.compile(
    r"(?:ಹೆಸರಿನ|ಎಂಬ|ಇವತ್ತಿಗೆ|ಇವತ್ತು|ಇಂದಿನ|ಇಂದು|ನಾಳೆಗೆ|ನಾಳೆ|ನಿನ್ನೆ|ನನ್ನ|ಒಂದು|ಹೊಸ|"
    r"ಟಾಸ್ಕ್‌ಗಳನ್ನು|ಟಾಸ್ಕ್ಸ್|ಟಾಸ್ಕ್|ಕೆಲಸವನ್ನು|ಕೆಲಸಗಳು|ಕೆಲಸ|ಗುರಿ|ಅಭ್ಯಾಸ|"
    r"ಸೇರಿಸು|ಮಾಡು|ಮಾಡಿ|ರಚಿಸು|ಕ್ರಿಯೇಟ್|ಆಡ್|ಗಾಗಿ|"
    r"इस\s+महीने\s+के\s+अंत\s+तक|इस\s+महीने\s+के\s+अंत|आज\s+के\s+लिए|कल\s+के\s+लिए|"
    r"नाम\s+का|नाम\s+से|के\s+लिए|आज\s+का|आज\s+के|आज|कल|मेरा|मेरी|मेरे|एक|नया|नई|"
    r"टास्क्स|टास्क|काम|लक्ष्य|गोल|आदत|बनाओ|बनाएं|जोड़ो|करो|रखो|क्रिएट|ऐड|"
    r"ಈ\s+ತಿಂಗಳ\s+ಕೊನೆಗೆ?|ಮಹೀನೆ)",
    re.IGNORECASE,
)


def _extract_multilingual_title(prompt: str) -> str | None:
    """Strip Indic/Romanized command scaffolding while preserving the user's actual entity title."""
    cleaned = _ISO_DATE_RE.sub(" ", prompt)
    cleaned = _TIME_24H_RE.sub(" ", cleaned)
    cleaned = _INDIC_BOILERPLATE_RE.sub(" ", cleaned)
    tokens: list[str] = []
    for raw_tok in cleaned.split():
        tok = raw_tok.strip(" .,!?;:\"'()-")
        if not tok:
            continue
        if tok.lower() in _NON_TITLE_WORDS or tok.lower() in _MULTILINGUAL_NON_TITLE:
            continue
        tokens.append(raw_tok.strip(" .,!?;:\"'()"))
    if not tokens:
        return None
    candidate = _clean_extracted_title(" ".join(tokens))
    return candidate if len(candidate) >= 2 else None


def _match_records(
    prompt: str,
    records: list[dict[str, Any]],
    fallback_ids: list[str] | None = None,
) -> list[dict[str, Any]]:
    lower = prompt.lower()
    exact = [r for r in records if str(r.get("title", "")).strip().lower() in lower and len(str(r.get("title", "")).strip()) >= 2]
    if exact:
        return exact

    # Token overlap excluding command boilerplate
    stop = {
        "task", "tasks", "goal", "goals", "habit", "habits", "event", "calendar",
        "create", "add", "update", "edit", "change", "set", "complete", "mark",
        "done", "finish", "reopen", "delete", "remove", "archive", "pause",
        "priority", "status", "due", "date", "category", "the", "a", "an", "to",
        "as", "for", "with", "called", "named", "please", "can", "you", "my",
    }
    words = [w for w in re.findall(r"[^\W_]+", lower, re.UNICODE) if len(w) >= 2 and w not in stop]
    if words:
        scored: list[tuple[int, dict[str, Any]]] = []
        for r in records:
            title_lower = str(r.get("title", "")).lower()
            hits = sum(1 for w in words if w in title_lower)
            if hits > 0:
                scored.append((hits, r))
        if scored:
            scored.sort(key=lambda item: item[0], reverse=True)
            top_score = scored[0][0]
            return [item[1] for item in scored if item[0] == top_score]

    if fallback_ids and re.search(r"\b(it|its|that|this|same)\b", lower):
        id_set = set(fallback_ids)
        return [r for r in records if str(r.get("id")) in id_set]

    return []


def _latest_refs(history: list[dict[str, Any]] | None, key: str) -> list[str]:
    if not history:
        return []
    for turn in reversed(history):
        vals = turn.get(key)
        if isinstance(vals, list) and vals:
            return [str(v) for v in vals]
    return []


_NON_TITLE_WORDS = frozenset(
    {
        "create", "add", "new", "make", "schedule", "task", "tasks", "goal", "goals",
        "habit", "habits", "calendar", "event", "events", "a", "an", "the", "for",
        "me", "please", "with", "due", "today", "tomorrow", "tonight", "yesterday",
        "priority", "urgent", "high", "medium", "low", "on", "at", "in", "by", "to",
        "one", "named", "called", "titled", "end", "month", "week", "year", "this",
        "next", "of",
    }
)

_MULTILINGUAL_NON_TITLE = frozenset(
    {
        "nanna", "ninna", "ivattu", "indu", "nale", "ninne", "kelasa", "guri", "abhyasa",
        "maadu", "maadi", "serisu", "alisu", "torisu", "max",
        "mera", "meri", "mere", "aaj", "kal", "kaam", "lakshya", "aadat",
        "banao", "banana", "jodo", "karo", "dikhao", "do", "ke", "liye", "naam", "ka",
        "ek", "naya", "nayi",
    }
)


def _has_substantive_title_words(prompt: str) -> bool:
    cleaned = _ISO_DATE_RE.sub(" ", prompt.lower())
    cleaned = _TIME_24H_RE.sub(" ", cleaned)
    cleaned = _INDIC_BOILERPLATE_RE.sub(" ", cleaned)
    tokens = [
        w
        for w in re.findall(r"[^\W_]+", cleaned, re.UNICODE)
        if w not in _NON_TITLE_WORDS and w not in _MULTILINGUAL_NON_TITLE
    ]
    return len(tokens) > 0


def _try_llm_extract_title(
    prompt: str,
    entity_kind: str,
    client: OllamaClient | None,
) -> str | None:
    """Use local Ollama JSON extraction only when prompt contains substantive title words."""
    if not _has_substantive_title_words(prompt):
        return None
    if not client or not client.is_available():
        return None
    try:
        raw = client.generate(
            f'Extract the {entity_kind} title from this user request. '
            f'Return JSON {{"title": string | null}}.\nRequest: {prompt}',
            system="You extract structured JSON only. Set title to null if missing.",
            temperature=0.0,
            num_predict=60,
            response_format="json",
        )
        data = json.loads(raw)
        title = data.get("title")
        if isinstance(title, str) and len(title.strip()) >= 2:
            cleaned = title.strip()
            if (
                cleaned.lower() not in {"null", "none", "untitled", entity_kind}
                and _has_substantive_title_words(cleaned)
            ):
                return cleaned
    except Exception:
        return None
    return None


_NAVIGATION_TARGETS: tuple[tuple[str, str, tuple[str, ...]], ...] = (
    ("calendar", "Calendar", ("calendar", "schedule", "month view", "week view")),
    ("tasks", "Tasks", ("tasks", "task list", "task", "to-do", "todos", "to do")),
    ("goals", "Goals", ("goals", "goal", "milestones")),
    ("habits", "Habits", ("habits", "habit", "routines")),
    ("focus", "Focus sessions", ("focus sessions", "focus session", "focus timer", "focus mode", "focus", "pomodoro", "deep work")),
    ("analytics", "Productivity analytics", ("productivity analytics", "analytics", "insights", "stats", "metrics")),
    ("ai-coach", "AI productivity coach", ("ai productivity coach", "ai coach", "coach", "assistant")),
    ("dashboard", "Dashboard", ("dashboard", "home", "overview", "main")),
)

_NAV_PREFIX_RE = re.compile(
    r"^(?:please\s+|can\s+you\s+|could\s+you\s+)?"
    r"(?:open|show|go\s+to|go|navigate\s+to|navigate|switch\s+to|take\s+me\s+to|view|start)"
    r"(?:\s+(?:the|my))?\s*",
    re.IGNORECASE,
)


def _plan_navigation_action(prompt: str) -> dict[str, Any]:
    routed = normalize_multilingual_for_routing(prompt)
    cleaned = _NAV_PREFIX_RE.sub("", routed.strip()).strip(" .!?,")
    cleaned = re.sub(r"\s+(?:open|show)(?:\s+do)?$", "", cleaned, flags=re.IGNORECASE).strip()
    cleaned = re.sub(r"\s+(?:module|page|tab|view|screen|section)$", "", cleaned, flags=re.IGNORECASE).strip()
    lower = cleaned.lower()

    if not lower or lower in {"it", "this", "that", "there", "somewhere", "module", "page", "view"}:
        return {
            "status": "needs_clarification",
            "clarificationQuestion": (
                "Which workspace module would you like to open? "
                "Available destinations: Dashboard, Tasks, Goals, Habits, Focus sessions, "
                "Calendar, Productivity analytics, or AI productivity coach."
            ),
            "plannedActions": [],
            "referencedEntityIds": {},
        }

    matched: list[tuple[str, str]] = []
    for mod_id, label, aliases in _NAVIGATION_TARGETS:
        if any(
            lower == alias
            or re.search(rf"\b{re.escape(alias)}\b", lower)
            for alias in aliases
        ):
            matched.append((mod_id, label))

    # Resolve overlapping matches deterministically by longest/most specific match if clear,
    # while checking for genuinely multi-destination prompts like "open tasks and goals"
    if len(matched) == 1:
        mod_id, label = matched[0]
        return {
            "status": "action_ready",
            "clarificationQuestion": None,
            "plannedActions": [
                {
                    "tool": "navigate_to_module",
                    "summary": f"Opening {label}...",
                    "params": {"moduleId": mod_id, "label": label},
                }
            ],
            "referencedEntityIds": {},
        }

    if len(matched) > 1 and (" and " in lower or "," in lower or " or " in lower):
        names = ", ".join(label for _, label in matched)
        return {
            "status": "needs_clarification",
            "clarificationQuestion": f"Did you want to open {names}? I can open one module at a time.",
            "plannedActions": [],
            "referencedEntityIds": {},
        }

    if len(matched) > 1:
        # Substring overlap such as "ai coach" matching both "ai coach" and "coach" already collapsed per module;
        # choose most specific match if e.g. "productivity analytics" vs anything else
        mod_id, label = matched[0]
        return {
            "status": "action_ready",
            "clarificationQuestion": None,
            "plannedActions": [
                {
                    "tool": "navigate_to_module",
                    "summary": f"Opening {label}...",
                    "params": {"moduleId": mod_id, "label": label},
                }
            ],
            "referencedEntityIds": {},
        }

    return {
        "status": "needs_clarification",
        "clarificationQuestion": (
            f'"{cleaned}" is not a workspace module in MAX. '
            "You can open Dashboard, Tasks, Goals, Habits, Focus sessions, Calendar, "
            "Productivity analytics, or AI productivity coach."
        ),
        "plannedActions": [],
        "referencedEntityIds": {},
    }


def plan_workspace_action(
    intent: str,
    prompt: str,
    snapshot: dict[str, Any],
    today_iso: str,
    history: list[dict[str, Any]] | None = None,
    client: OllamaClient | None = None,
) -> dict[str, Any]:
    """
    Validate and convert an action intent into either:
    - `needs_clarification` (when essential info is missing or target is ambiguous)
    - `action_ready` (with validated `plannedActions` matching existing workspace services)
    Never claims execution already occurred.
    """
    lower = normalize_multilingual_for_routing(prompt).lower()
    tasks: list[dict[str, Any]] = list(snapshot.get("tasks") or [])
    goals: list[dict[str, Any]] = list(snapshot.get("goals") or [])
    habits: list[dict[str, Any]] = list(snapshot.get("habits") or [])

    if intent == "navigation_action":
        return _plan_navigation_action(prompt)

    if intent == "task_action":
        is_create = bool(re.search(r"\b(create|add|new|make)\b", lower))
        is_delete = bool(re.search(r"\b(delete|remove)\b", lower))
        is_complete = bool(re.search(r"\b(complete|finish|mark\s+.*done|check\s+off)\b", lower))
        is_reopen = bool(re.search(r"\breopen\b", lower))
        is_update = bool(re.search(r"\b(update|edit|change|rename|set|move)\b", lower))

        if is_create:
            title = _extract_quoted_or_clause_title(prompt, r"tasks?|to-?dos?|reminders?")
            if not title:
                title = _try_llm_extract_title(prompt, "task", client)
            if not title or len(title.strip()) < 2:
                return {
                    "status": "needs_clarification",
                    "clarificationQuestion": "What title would you like for this new task?",
                    "plannedActions": [],
                    "referencedEntityIds": {},
                }
            prio_m = _PRIORITY_RE.search(prompt)
            priority = prio_m.group(1).lower() if prio_m else "medium"
            due_date = _extract_date(prompt, today_iso)
            due_time = _extract_time(prompt) if due_date else None
            cat_m = re.search(r"\bcategory\s+([a-zA-Z0-9_-]{2,32})", prompt, re.IGNORECASE)
            category = cat_m.group(1).strip() if cat_m else ""

            return {
                "status": "action_ready",
                "clarificationQuestion": None,
                "plannedActions": [
                    {
                        "tool": "create_task",
                        "summary": f'Create task "{title}" (Priority: {priority}' + (f", Due: {due_date})" if due_date else ")"),
                        "params": {
                            "title": title,
                            "description": "",
                            "status": "todo",
                            "priority": priority,
                            "category": category,
                            "tags": [],
                            "dueDate": due_date,
                            "dueTime": due_time,
                            "goalId": None,
                        },
                    }
                ],
                "referencedEntityIds": {},
            }

        # Existing task actions (complete / reopen / delete / update)
        fallback_task_ids = _latest_refs(history, "referencedTaskIds")
        matches = _match_records(prompt, tasks, fallback_task_ids)
        if not matches:
            return {
                "status": "needs_clarification",
                "clarificationQuestion": (
                    "Which task did you mean? Please share the task title so I don't modify the wrong one."
                ),
                "plannedActions": [],
                "referencedEntityIds": {},
            }
        if len(matches) > 1:
            names = ", ".join(f'"{m.get("title")}"' for m in matches[:4])
            return {
                "status": "needs_clarification",
                "clarificationQuestion": f"I found multiple matching tasks ({names}). Which one should I update?",
                "plannedActions": [],
                "referencedEntityIds": {"tasks": [str(m["id"]) for m in matches[:4]]},
            }

        target = matches[0]
        target_id = str(target["id"])
        target_title = str(target.get("title", ""))

        if is_delete:
            return {
                "status": "action_ready",
                "clarificationQuestion": None,
                "plannedActions": [
                    {
                        "tool": "delete_task",
                        "summary": f'Delete task "{target_title}"',
                        "params": {"taskId": target_id, "title": target_title},
                    }
                ],
                "referencedEntityIds": {"tasks": [target_id]},
            }

        if is_reopen:
            return {
                "status": "action_ready",
                "clarificationQuestion": None,
                "plannedActions": [
                    {
                        "tool": "reopen_task",
                        "summary": f'Reopen task "{target_title}"',
                        "params": {"taskId": target_id, "title": target_title},
                    }
                ],
                "referencedEntityIds": {"tasks": [target_id]},
            }

        if is_complete and not _PRIORITY_RE.search(prompt) and "due" not in lower:
            return {
                "status": "action_ready",
                "clarificationQuestion": None,
                "plannedActions": [
                    {
                        "tool": "complete_task",
                        "summary": f'Complete task "{target_title}"',
                        "params": {"taskId": target_id, "title": target_title},
                    }
                ],
                "referencedEntityIds": {"tasks": [target_id]},
            }

        if is_update or _PRIORITY_RE.search(prompt) or _extract_date(prompt, today_iso):
            patch: dict[str, Any] = {"taskId": target_id, "title": target_title}
            changes: list[str] = []

            prio_m = _PRIORITY_RE.search(prompt)
            if prio_m:
                patch["priority"] = prio_m.group(1).lower()
                changes.append(f"priority={patch['priority']}")

            due_d = _extract_date(prompt, today_iso)
            if due_d:
                patch["dueDate"] = due_d
                changes.append(f"dueDate={due_d}")

            if "in progress" in lower:
                patch["status"] = "in_progress"
                changes.append("status=in_progress")
            elif "to do" in lower or "todo" in lower:
                patch["status"] = "todo"
                changes.append("status=todo")

            cat_m = re.search(r"\bcategory\s+(?:to\s+)?([a-zA-Z0-9_-]{2,32})", prompt, re.IGNORECASE)
            if cat_m:
                patch["category"] = cat_m.group(1).strip()
                changes.append(f"category={patch['category']}")

            if not changes:
                return {
                    "status": "needs_clarification",
                    "clarificationQuestion": (
                        f'What would you like to change on task "{target_title}" '
                        "(e.g., priority, due date, status, or category)?"
                    ),
                    "plannedActions": [],
                    "referencedEntityIds": {"tasks": [target_id]},
                }

            return {
                "status": "action_ready",
                "clarificationQuestion": None,
                "plannedActions": [
                    {
                        "tool": "update_task",
                        "summary": f'Update task "{target_title}" ({", ".join(changes)})',
                        "params": patch,
                    }
                ],
                "referencedEntityIds": {"tasks": [target_id]},
            }

        return {
            "status": "needs_clarification",
            "clarificationQuestion": f'Do you want to complete, update, or delete task "{target_title}"?',
            "plannedActions": [],
            "referencedEntityIds": {"tasks": [target_id]},
        }

    if intent == "goal_action":
        is_create = bool(re.search(r"\b(create|add|new|make)\b", lower))
        if is_create:
            title = _extract_quoted_or_clause_title(prompt, r"goals?")
            if not title:
                title = _try_llm_extract_title(prompt, "goal", client)
            if not title:
                return {
                    "status": "needs_clarification",
                    "clarificationQuestion": "What title would you like for your new goal?",
                    "plannedActions": [],
                    "referencedEntityIds": {},
                }
            target_date = _extract_date(prompt, today_iso)
            if target_date and target_date < today_iso:
                return {
                    "status": "needs_clarification",
                    "clarificationQuestion": (
                        f"The target date `{target_date}` is earlier than today (`{today_iso}`). "
                        "What future target date would you like for this goal?"
                    ),
                    "plannedActions": [],
                    "referencedEntityIds": {},
                }
            prio_m = _PRIORITY_RE.search(prompt)
            priority = prio_m.group(1).lower() if prio_m else "medium"
            return {
                "status": "action_ready",
                "clarificationQuestion": None,
                "plannedActions": [
                    {
                        "tool": "create_goal",
                        "summary": f'Create goal "{title}"' + (f" (Target: {target_date})" if target_date else ""),
                        "params": {
                            "title": title,
                            "description": "",
                            "category": "",
                            "startDate": today_iso,
                            "targetDate": target_date,
                            "status": "in_progress",
                            "priority": priority,
                            "targetValue": 100,
                            "currentValue": 0,
                            "unit": "%",
                            "progressMode": "manual",
                            "milestones": [],
                        },
                    }
                ],
                "referencedEntityIds": {},
            }

        matches = _match_records(prompt, goals, _latest_refs(history, "referencedGoalIds"))
        if not matches:
            return {
                "status": "needs_clarification",
                "clarificationQuestion": "Which goal would you like to update? Please share its title.",
                "plannedActions": [],
                "referencedEntityIds": {},
            }
        if len(matches) > 1:
            names = ", ".join(f'"{g.get("title")}"' for g in matches[:4])
            return {
                "status": "needs_clarification",
                "clarificationQuestion": f"I found multiple matching goals ({names}). Which one?",
                "plannedActions": [],
                "referencedEntityIds": {"goals": [str(g["id"]) for g in matches[:4]]},
            }

        goal = matches[0]
        goal_id = str(goal["id"])
        goal_title = str(goal.get("title", ""))
        patch: dict[str, Any] = {"goalId": goal_id, "title": goal_title}
        if re.search(r"\b(complete|finish|done)\b", lower):
            patch["status"] = "completed"
        elif "pause" in lower:
            patch["status"] = "paused"
        elif "in progress" in lower or "resume" in lower:
            patch["status"] = "in_progress"
        target_d = _extract_date(prompt, today_iso)
        if target_d:
            patch["targetDate"] = target_d
        pct_m = re.search(r"\b(\d{1,3})\s*%", prompt)
        if pct_m:
            patch["currentValue"] = min(100, int(pct_m.group(1)))

        if len(patch) <= 2:
            return {
                "status": "needs_clarification",
                "clarificationQuestion": f'What update should I make to goal "{goal_title}"?',
                "plannedActions": [],
                "referencedEntityIds": {"goals": [goal_id]},
            }

        return {
            "status": "action_ready",
            "clarificationQuestion": None,
            "plannedActions": [
                {
                    "tool": "update_goal",
                    "summary": f'Update goal "{goal_title}"',
                    "params": patch,
                }
            ],
            "referencedEntityIds": {"goals": [goal_id]},
        }

    if intent == "habit_action":
        if re.search(r"\b(create|add|new|make)\b", lower):
            title = _extract_quoted_or_clause_title(prompt, r"habits?")
            if not title:
                title = _try_llm_extract_title(prompt, "habit", client)
            if not title:
                return {
                    "status": "needs_clarification",
                    "clarificationQuestion": "What habit would you like to create?",
                    "plannedActions": [],
                    "referencedEntityIds": {},
                }
            freq = "weekdays" if "weekday" in lower else "daily"
            days = [1, 2, 3, 4, 5] if freq == "weekdays" else [0, 1, 2, 3, 4, 5, 6]
            return {
                "status": "action_ready",
                "clarificationQuestion": None,
                "plannedActions": [
                    {
                        "tool": "create_habit",
                        "summary": f'Create {freq} habit "{title}"',
                        "params": {
                            "title": title,
                            "description": "",
                            "category": "",
                            "frequency": freq,
                            "targetDaysOfWeek": days,
                            "weeklyTarget": len(days),
                            "dailyTarget": 1,
                            "startDate": today_iso,
                            "status": "active",
                        },
                    }
                ],
                "referencedEntityIds": {},
            }

        matches = _match_records(prompt, habits, _latest_refs(history, "referencedHabitIds"))
        if not matches:
            return {
                "status": "needs_clarification",
                "clarificationQuestion": "Which habit did you mean? Please share the habit name.",
                "plannedActions": [],
                "referencedEntityIds": {},
            }
        if len(matches) > 1:
            names = ", ".join(f'"{h.get("title")}"' for h in matches[:4])
            return {
                "status": "needs_clarification",
                "clarificationQuestion": f"I found multiple matching habits ({names}). Which one?",
                "plannedActions": [],
                "referencedEntityIds": {"habits": [str(h["id"]) for h in matches[:4]]},
            }

        habit = matches[0]
        habit_id = str(habit["id"])
        habit_title = str(habit.get("title", ""))
        if "undo" in lower or "uncheck" in lower:
            return {
                "status": "action_ready",
                "clarificationQuestion": None,
                "plannedActions": [
                    {
                        "tool": "undo_habit_today",
                        "summary": f'Undo today\'s check-in for "{habit_title}"',
                        "params": {"habitId": habit_id, "title": habit_title, "dateIso": today_iso},
                    }
                ],
                "referencedEntityIds": {"habits": [habit_id]},
            }
        if "archive" in lower:
            return {
                "status": "action_ready",
                "clarificationQuestion": None,
                "plannedActions": [
                    {
                        "tool": "update_habit",
                        "summary": f'Archive habit "{habit_title}"',
                        "params": {"habitId": habit_id, "title": habit_title, "status": "archived"},
                    }
                ],
                "referencedEntityIds": {"habits": [habit_id]},
            }
        return {
            "status": "action_ready",
            "clarificationQuestion": None,
            "plannedActions": [
                {
                    "tool": "complete_habit_today",
                    "summary": f'Check in habit "{habit_title}" for {today_iso}',
                    "params": {"habitId": habit_id, "title": habit_title, "dateIso": today_iso},
                }
            ],
            "referencedEntityIds": {"habits": [habit_id]},
        }

    if intent == "calendar_action":
        title = _extract_quoted_or_clause_title(prompt, r"calendar\s+events?|events?|meetings?|appointments?")
        if not title:
            title = _try_llm_extract_title(prompt, "calendar event", client)
        event_date = _extract_date(prompt, today_iso)
        if not title:
            return {
                "status": "needs_clarification",
                "clarificationQuestion": "What title would you like for this calendar event?",
                "plannedActions": [],
                "referencedEntityIds": {},
            }
        if not event_date:
            return {
                "status": "needs_clarification",
                "clarificationQuestion": f'What date should "{title}" be scheduled on (e.g., today, tomorrow, or YYYY-MM-DD)?',
                "plannedActions": [],
                "referencedEntityIds": {},
            }
        start_time = _extract_time(prompt)
        all_day = start_time is None
        end_time: str | None = None
        if start_time:
            hh, mm = map(int, start_time.split(":"))
            end_hh = min(23, hh + 1)
            end_time = f"{end_hh:02d}:{mm:02d}"

        return {
            "status": "action_ready",
            "clarificationQuestion": None,
            "plannedActions": [
                {
                    "tool": "create_calendar_event",
                    "summary": f'Create calendar event "{title}" on {event_date}' + (f" at {start_time}" if start_time else " (All day)"),
                    "params": {
                        "title": title,
                        "description": "",
                        "date": event_date,
                        "endDate": event_date,
                        "allDay": all_day,
                        "startTime": start_time,
                        "endTime": end_time,
                        "linkedTaskId": None,
                        "linkedGoalId": None,
                    },
                }
            ],
            "referencedEntityIds": {},
        }

    return {
        "status": "needs_clarification",
        "clarificationQuestion": "Could you clarify what action you would like to take in your workspace?",
        "plannedActions": [],
        "referencedEntityIds": {},
    }
