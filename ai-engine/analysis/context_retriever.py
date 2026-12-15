"""Targeted workspace retrieval & follow-up entity resolution."""

from __future__ import annotations

from typing import Any

from analysis.multilingual import normalize_multilingual_for_routing


def _match_by_keywords(items: list[dict[str, Any]], query: str, field: str = "title") -> list[dict[str, Any]]:
    tokens = [tok for tok in query.lower().split() if len(tok) >= 3]
    if not tokens:
        return []
    scored: list[tuple[int, dict[str, Any]]] = []
    for item in items:
        text = str(item.get(field, "")).lower()
        hits = sum(1 for tok in tokens if tok in text)
        if hits > 0:
            scored.append((hits, item))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [pair[1] for pair in scored]


def resolve_referenced_entities(
    prompt: str,
    snapshot: dict[str, Any],
    today_iso: str,
    history: list[dict[str, Any]] | None = None,
) -> dict[str, list[str]]:
    """Resolve explicit record IDs mentioned in prompt or carried from previous turns."""
    lower = normalize_multilingual_for_routing(prompt).lower()
    hist = history or []

    tasks: list[dict[str, Any]] = list(snapshot.get("tasks") or [])
    goals: list[dict[str, Any]] = list(snapshot.get("goals") or [])
    habits: list[dict[str, Any]] = list(snapshot.get("habits") or [])
    events: list[dict[str, Any]] = list(snapshot.get("calendarEvents") or [])

    task_ids: list[str] = []
    goal_ids: list[str] = []
    habit_ids: list[str] = []
    event_ids: list[str] = []

    if "overdue" in lower:
        task_ids = [
            str(t["id"])
            for t in tasks
            if t.get("status") != "completed"
            and isinstance(t.get("dueDate"), str)
            and str(t["dueDate"]) < today_iso
        ]
    elif "pending" in lower:
        task_ids = [str(t["id"]) for t in tasks if t.get("status") != "completed"]
    elif "due today" in lower or ("today" in lower and "task" in lower):
        task_ids = [
            str(t["id"])
            for t in tasks
            if t.get("status") != "completed" and t.get("dueDate") == today_iso
        ]
    elif "completed task" in lower:
        task_ids = [str(t["id"]) for t in tasks if t.get("status") == "completed"]
    else:
        matched_tasks = _match_by_keywords(tasks, prompt)
        if matched_tasks:
            task_ids = [str(matched_tasks[0]["id"])]

    matched_goals = _match_by_keywords(goals, prompt)
    if matched_goals:
        goal_ids = [str(matched_goals[0]["id"])]
    elif "goal" in lower:
        goal_ids = [str(g["id"]) for g in goals[:5]]

    matched_habits = _match_by_keywords(habits, prompt)
    if matched_habits:
        habit_ids = [str(matched_habits[0]["id"])]
    elif "habit" in lower:
        habit_ids = [str(h["id"]) for h in habits[:5]]

    matched_events = _match_by_keywords(events, prompt)
    if matched_events:
        event_ids = [str(matched_events[0]["id"])]
    elif "calendar" in lower or "event" in lower:
        event_ids = [str(e["id"]) for e in events[:5]]

    # Carry forward entities when query uses pronouns and didn't explicitly name new items
    if not any([task_ids, goal_ids, habit_ids, event_ids]):
        for turn in reversed(hist):
            if turn.get("referencedTaskIds"):
                task_ids = list(turn["referencedTaskIds"])
                break
            if turn.get("referencedGoalIds"):
                goal_ids = list(turn["referencedGoalIds"])
                break
            if turn.get("referencedHabitIds"):
                habit_ids = list(turn["referencedHabitIds"])
                break
            if turn.get("referencedEventIds"):
                event_ids = list(turn["referencedEventIds"])
                break

    return {
        "tasks": task_ids[:8],
        "goals": goal_ids[:8],
        "habits": habit_ids[:8],
        "events": event_ids[:8],
    }


def retrieve_relevant_context(
    intent: str,
    prompt: str,
    snapshot: dict[str, Any],
    observed: dict[str, Any],
    today_iso: str,
    history: list[dict[str, Any]] | None = None,
) -> tuple[str, dict[str, list[str]]]:
    """
    Build a concise, human-readable Markdown context snippet containing ONLY the records
    relevant to the classified intent + conversation follow-ups.
    """
    lower = normalize_multilingual_for_routing(prompt).lower()
    tasks: list[dict[str, Any]] = list(snapshot.get("tasks") or [])
    goals: list[dict[str, Any]] = list(snapshot.get("goals") or [])
    habits: list[dict[str, Any]] = list(snapshot.get("habits") or [])
    sessions: list[dict[str, Any]] = list(snapshot.get("focusSessions") or [])
    events: list[dict[str, Any]] = list(snapshot.get("calendarEvents") or [])

    refs = resolve_referenced_entities(prompt, snapshot, today_iso, history)

    if intent in ("general_conversation", "identity_question", "max_product_question", "ambiguous_or_unsupported"):
        return "", {"tasks": [], "goals": [], "habits": [], "events": []}

    lines: list[str] = [f"Today's local date: {today_iso}"]

    if intent == "focus_question":
        completed = [s for s in sessions if s.get("status") == "completed" and s.get("mode") == "focus"]
        active = [s for s in sessions if s.get("status") in ("running", "paused")]
        lines.append(
            f"Focus Totals: {len(completed)} completed sessions, {observed.get('totalFocusMinutes', 0)} total min, "
            f"{observed.get('dailyFocusMinutes', 0)} min today, {observed.get('weeklyFocusMinutes', 0)} min this week."
        )
        if active:
            lines.append(f"Active Timer: {active[0].get('mode')} ({active[0].get('status')}), task: {active[0].get('taskTitle') or 'none'}")
        for s in completed[:8]:
            lines.append(
                f"- [{s.get('date')}] {s.get('durationMinutes', 0)}m ({s.get('mode')})"
                + (f" — Task: {s.get('taskTitle')}" if s.get("taskTitle") else "")
                + (f" — Notes: {s.get('notes')}" if s.get("notes") else "")
            )
        if not completed and not active:
            lines.append("No focus sessions are recorded yet.")
        return "\n".join(lines), refs

    # Focused task / goal / habit / calendar retrieval for workspace_data_question or recommendations
    include_all_domains = intent == "productivity_recommendation" or any(
        w in lower for w in ("summary", "summarize", "overview", "everything", "workspace")
    )

    if include_all_domains or refs["tasks"] or any(w in lower for w in ("task", "pending", "overdue", "due", "priority", "deadline")):
        task_map = {str(t["id"]): t for t in tasks}
        selected_tasks = (
            [task_map[tid] for tid in refs["tasks"] if tid in task_map]
            if refs["tasks"]
            else tasks[:12]
        )
        lines.append(
            f"Tasks Summary: {observed.get('totalTasks', 0)} total, {observed.get('pendingTasks', 0)} pending, "
            f"{observed.get('overdueTasks', 0)} overdue, {observed.get('dueTodayTasks', 0)} due today, "
            f"{observed.get('completedTasks', 0)} completed."
        )
        if selected_tasks:
            lines.append("Matching Tasks:")
            for t in selected_tasks[:12]:
                is_overdue = (
                    t.get("status") != "completed"
                    and isinstance(t.get("dueDate"), str)
                    and str(t["dueDate"]) < today_iso
                )
                lines.append(
                    f"- Title: {t.get('title')} | Status: {t.get('status')} | Priority: {t.get('priority')} | "
                    f"Due: {t.get('dueDate') or 'none'}{' (OVERDUE)' if is_overdue else ''} | "
                    f"Category: {t.get('category') or 'none'}"
                )
                if not refs["tasks"]:
                    refs["tasks"].append(str(t["id"]))
        else:
            lines.append("Matching Tasks: None.")

    if include_all_domains or refs["goals"] or any(w in lower for w in ("goal", "milestone", "deadline")):
        lines.append(
            f"Goals Summary: {observed.get('activeGoals', 0)} active, {observed.get('completedGoals', 0)} completed."
        )
        if goals:
            lines.append("Goals:")
            for g in goals[:10]:
                lines.append(
                    f"- Title: {g.get('title')} | Status: {g.get('status')} | Priority: {g.get('priority')} | "
                    f"Progress: {g.get('progressPercent', 0)}% | Target Date: {g.get('targetDate') or 'none'}"
                )
        else:
            lines.append("Goals: None recorded.")

    if include_all_domains or refs["habits"] or any(w in lower for w in ("habit", "streak", "consisten", "routine")):
        lines.append(
            f"Habits Summary: {observed.get('activeHabits', 0)} active, "
            f"weekly consistency: {observed.get('habitConsistencyPercent', 0)}%, "
            f"top streak: {observed.get('topHabitStreak', 0)}."
        )
        if habits:
            lines.append("Habits:")
            for h in habits[:10]:
                lines.append(
                    f"- Title: {h.get('title')} | Frequency: {h.get('frequency')} | Status: {h.get('status')} | "
                    f"Done today: {'yes' if h.get('completedToday') else 'no'} | "
                    f"Streak: {h.get('currentStreak', 0)} (Best: {h.get('bestStreak', 0)}) | Weekly: {h.get('weeklyRate', 0)}%"
                )
        else:
            lines.append("Habits: None recorded.")

    if include_all_domains or refs["events"] or any(w in lower for w in ("calendar", "event", "schedule", "today")):
        lines.append(f"Calendar Events ({len(events)} total):")
        if events:
            for e in events[:10]:
                when = f"{e.get('date')} ({'All day' if e.get('allDay') else (e.get('startTime') or 'timed')})"
                lines.append(f"- Event: {e.get('title')} | Date: {when}")
        else:
            lines.append("- No custom calendar events recorded.")

    if include_all_domains:
        lines.append(
            f"Focus Summary: {observed.get('completedFocusSessions', 0)} completed sessions, "
            f"{observed.get('dailyFocusMinutes', 0)}m today, {observed.get('weeklyFocusMinutes', 0)}m this week."
        )

    return "\n".join(lines), refs

