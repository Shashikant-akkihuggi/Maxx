"""Deterministic multi-workspace & historical analyzer for MAX Advanced AI.

Strictly grounded in actual Firestore records owned by the authenticated user.
Never fabricates productivity history, timestamps, conflicts, or effectiveness claims
when insufficient data exists.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from typing import Any

from analysis.productivity_analyzer import analyze_productivity_snapshot

_PRIORITY_WEIGHT = {
    "urgent": 40,
    "high": 28,
    "medium": 16,
    "low": 8,
}

_TIME_WINDOWS = (
    ("morning", "Morning (05:00-11:59)", 5, 11),
    ("afternoon", "Afternoon (12:00-16:59)", 12, 16),
    ("evening", "Evening (17:00-21:59)", 17, 21),
    ("night", "Night (22:00-04:59)", 22, 4),
)

_WEEKDAY_NAMES = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")


def _parse_iso_date(value: Any) -> date | None:
    if not isinstance(value, str):
        return None
    clean = value.strip()[:10]
    if len(clean) != 10:
        return None
    try:
        return date.fromisoformat(clean)
    except ValueError:
        return None


def _parse_datetime(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=UTC)
    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            return None
        if raw.endswith("Z"):
            raw = raw[:-1] + "+00:00"
        try:
            parsed = datetime.fromisoformat(raw)
            return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)
        except ValueError:
            return None
    to_dt = getattr(value, "to_datetime", None)
    if callable(to_dt):
        try:
            parsed = to_dt(UTC)
            if isinstance(parsed, datetime):
                return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)
        except Exception:
            return None
    return None


def _window_for_hour(hour: int) -> str:
    for key, _label, start, end in _TIME_WINDOWS:
        if start <= end:
            if start <= hour <= end:
                return key
        else:
            if hour >= start or hour <= end:
                return key
    return "morning"


def _parse_minutes_of_day(hhmm: Any) -> int | None:
    if not isinstance(hhmm, str) or ":" not in hhmm:
        return None
    parts = hhmm.strip().split(":", 1)
    try:
        hours = int(parts[0])
        mins = int(parts[1])
    except ValueError:
        return None
    if 0 <= hours <= 23 and 0 <= mins <= 59:
        return hours * 60 + mins
    return None


def _compute_deep_intelligence(
    *,
    tasks: list[dict[str, Any]],
    habits: list[dict[str, Any]],
    habit_completions: list[dict[str, Any]],
    focus_sessions: list[dict[str, Any]],
    today: date,
) -> dict[str, Any]:
    window_metrics: dict[str, dict[str, int]] = {
        key: {"completedTasks": 0, "completedHabits": 0, "focusMinutes": 0}
        for key, _label, _s, _e in _TIME_WINDOWS
    }
    weekday_metrics: dict[int, dict[str, int]] = {
        idx: {"completedTasks": 0, "completedHabits": 0, "focusMinutes": 0}
        for idx in range(7)
    }

    observed_dates: set[date] = set()
    timestamped_records = 0

    for task in tasks:
        created_dt = _parse_datetime(task.get("createdAt"))
        if created_dt:
            observed_dates.add(created_dt.date())
        due_d = _parse_iso_date(task.get("dueDate"))
        if due_d:
            observed_dates.add(due_d)
        if task.get("status") == "completed":
            comp_dt = _parse_datetime(task.get("completedAt"))
            if comp_dt:
                timestamped_records += 1
                observed_dates.add(comp_dt.date())
                win = _window_for_hour(comp_dt.hour)
                window_metrics[win]["completedTasks"] += 1
                weekday_metrics[comp_dt.weekday()]["completedTasks"] += 1

    habit_targets = {str(h.get("id", "")): int(h.get("dailyTarget") or 1) for h in habits}
    for comp in habit_completions:
        d = _parse_iso_date(comp.get("date"))
        if not d:
            continue
        observed_dates.add(d)
        target = habit_targets.get(str(comp.get("habitId", "")), 1)
        if int(comp.get("count") or 0) >= target:
            weekday_metrics[d.weekday()]["completedHabits"] += 1

    for sess in focus_sessions:
        if sess.get("status") != "completed" or sess.get("mode") != "focus":
            continue
        mins = int(sess.get("durationMinutes") or round(int(sess.get("completedDurationSeconds") or 0) / 60))
        d = _parse_iso_date(sess.get("date"))
        if d:
            observed_dates.add(d)
            weekday_metrics[d.weekday()]["focusMinutes"] += mins
        started_ms = sess.get("startedAtMs")
        if isinstance(started_ms, (int, float)) and started_ms > 0:
            started_dt = datetime.fromtimestamp(started_ms / 1000.0, tz=UTC)
            timestamped_records += 1
            win = _window_for_hour(started_dt.hour)
            window_metrics[win]["focusMinutes"] += mins

    data_span_days = (
        (max(observed_dates) - min(observed_dates)).days + 1 if len(observed_dates) >= 2 else (1 if observed_dates else 0)
    )
    total_records = len(tasks) + len(habit_completions) + len(focus_sessions)
    sufficient_data = len(observed_dates) >= 2 and (timestamped_records >= 3 or len(habit_completions) >= 4)

    productive_periods = [
        {
            "period": key,
            "label": label,
            "completedTasks": window_metrics[key]["completedTasks"],
            "completedHabits": window_metrics[key]["completedHabits"],
            "focusMinutes": window_metrics[key]["focusMinutes"],
        }
        for key, label, _s, _e in _TIME_WINDOWS
    ]
    weekday_activity = [
        {
            "period": str(idx),
            "label": _WEEKDAY_NAMES[idx],
            "completedTasks": weekday_metrics[idx]["completedTasks"],
            "completedHabits": weekday_metrics[idx]["completedHabits"],
            "focusMinutes": weekday_metrics[idx]["focusMinutes"],
        }
        for idx in range(7)
    ]

    most_window: str | None = None
    least_window: str | None = None
    best_weekday: str | None = None

    if timestamped_records >= 2:
        scored_windows = [
            (
                item["label"],
                item["completedTasks"] * 20 + item["focusMinutes"],
            )
            for item in productive_periods
        ]
        non_zero_windows = [pair for pair in scored_windows if pair[1] > 0]
        if non_zero_windows:
            non_zero_windows.sort(key=lambda x: x[1], reverse=True)
            most_window = non_zero_windows[0][0]
            if len(non_zero_windows) > 1:
                least_window = non_zero_windows[-1][0]

    scored_days = [
        (
            item["label"],
            item["completedTasks"] * 20 + item["completedHabits"] * 12 + item["focusMinutes"],
        )
        for item in weekday_activity
    ]
    active_days = [pair for pair in scored_days if pair[1] > 0]
    if active_days:
        active_days.sort(key=lambda x: x[1], reverse=True)
        best_weekday = active_days[0][0]

    # Recurring task completion problems (purely observed)
    problems: list[dict[str, str]] = []
    pending_tasks = [t for t in tasks if t.get("status") != "completed"]
    overdue_tasks = [
        t for t in pending_tasks if (_d := _parse_iso_date(t.get("dueDate"))) is not None and _d < today
    ]
    if overdue_tasks:
        high_overdue = [t for t in overdue_tasks if t.get("priority") in ("high", "urgent")]
        problems.append(
            {
                "id": "overdue-backlog",
                "category": "Deadlines",
                "title": f"{len(overdue_tasks)} overdue pending task(s)",
                "detail": (
                    f"{len(high_overdue)} marked High/Urgent. Top overdue: "
                    + ", ".join(str(t.get("title", "")) for t in overdue_tasks[:3])
                ),
                "severity": "high" if (len(overdue_tasks) >= 3 or high_overdue) else "medium",
            }
        )

    # Category bottleneck detection
    by_category: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for t in tasks:
        cat = str(t.get("category") or "Uncategorized").strip() or "Uncategorized"
        by_category[cat].append(t)
    for cat, cat_tasks in by_category.items():
        if len(cat_tasks) >= 2:
            cat_pending = sum(1 for t in cat_tasks if t.get("status") != "completed")
            cat_overdue = sum(
                1
                for t in cat_tasks
                if t.get("status") != "completed"
                and (_d := _parse_iso_date(t.get("dueDate"))) is not None
                and _d < today
            )
            if cat_overdue >= 2 or (cat_pending == len(cat_tasks) and cat_pending >= 3):
                problems.append(
                    {
                        "id": f"category-stall-{cat.lower().replace(' ', '-')}",
                        "category": cat,
                        "title": f"Completion stall in '{cat}'",
                        "detail": f"{cat_pending} of {len(cat_tasks)} tasks remain incomplete ({cat_overdue} overdue).",
                        "severity": "high" if cat_overdue >= 2 else "medium",
                    }
                )

    stale_tasks = []
    for t in pending_tasks:
        created_dt = _parse_datetime(t.get("createdAt"))
        if created_dt and (today - created_dt.date()).days >= 7:
            stale_tasks.append(t)
    if stale_tasks:
        problems.append(
            {
                "id": "stale-open-tasks",
                "category": "Follow-through",
                "title": f"{len(stale_tasks)} task(s) open 7+ days",
                "detail": "Oldest pending items: "
                + ", ".join(str(t.get("title", "")) for t in stale_tasks[:3]),
                "severity": "medium",
            }
        )

    if not sufficient_data:
        sufficiency_note = (
            f"Insufficient timestamped history yet ({len(observed_dates)} active day(s), "
            f"{timestamped_records} completed timestamped task/focus records). "
            "Complete a few tasks or focus sessions across multiple days to unlock reliable time-of-day patterns."
        )
    else:
        sufficiency_note = (
            f"Grounded in {total_records} observed records spanning {data_span_days} day(s)."
        )

    return {
        "sufficientData": sufficient_data,
        "sufficiencyNote": sufficiency_note,
        "dataSpanDays": data_span_days,
        "totalObservedRecords": total_records,
        "productivePeriods": productive_periods,
        "weekdayActivity": weekday_activity,
        "mostProductiveWindow": most_window,
        "leastProductiveWindow": least_window,
        "bestWeekday": best_weekday,
        "recurringProblems": problems[:5],
        "narrative": None,
    }


def _compute_cross_workspace(
    *,
    workspaces: list[dict[str, Any]],
    workspace_items: list[dict[str, Any]],
    tasks: list[dict[str, Any]],
    goals: list[dict[str, Any]],
    calendar_events: list[dict[str, Any]],
    today: date,
) -> dict[str, Any]:
    today_iso = today.isoformat()
    ws_map: dict[str, dict[str, Any]] = {}
    category_to_ws: dict[str, str] = {}

    for ws in workspaces:
        ws_id = str(ws.get("id") or "")
        if not ws_id:
            continue
        ws_map[ws_id] = ws
        for cat in ws.get("customCategories") or []:
            if isinstance(cat, str) and cat.strip():
                category_to_ws.setdefault(cat.strip().lower(), ws_id)

    pending_by_ws: dict[str, int] = defaultdict(int)
    overdue_by_ws: dict[str, int] = defaultdict(int)
    due_items_by_date: dict[str, list[dict[str, str]]] = defaultdict(list)

    for item in workspace_items:
        ws_id = str(item.get("workspaceId") or "")
        status = str(item.get("status") or "active").lower()
        is_done = status in ("completed", "done", "archived")
        if not is_done and ws_id:
            pending_by_ws[ws_id] += 1
        due_d = _parse_iso_date(item.get("dueDate"))
        if not is_done and due_d:
            if due_d < today and ws_id:
                overdue_by_ws[ws_id] += 1
            ws_label = str(ws_map.get(ws_id, {}).get("name") or ws_id or "Workspace")
            due_items_by_date[due_d.isoformat()].append(
                {
                    "title": f"[{ws_label}] {item.get('title', 'Workspace item')}",
                    "time": "",
                }
            )

    for task in tasks:
        if task.get("status") == "completed":
            continue
        ws_id = str(task.get("workspaceId") or "").strip()
        if not ws_id:
            cat_key = str(task.get("category") or "").strip().lower()
            ws_id = category_to_ws.get(cat_key, "")
        if not ws_id and len(ws_map) == 1:
            ws_id = next(iter(ws_map.keys()))
        if ws_id:
            pending_by_ws[ws_id] += 1
        due_d = _parse_iso_date(task.get("dueDate"))
        if due_d:
            if due_d < today and ws_id:
                overdue_by_ws[ws_id] += 1
            ws_label = str(ws_map.get(ws_id, {}).get("name") or task.get("category") or "Tasks")
            due_items_by_date[due_d.isoformat()].append(
                {
                    "title": f"[{ws_label}] {task.get('title', 'Task')}",
                    "time": str(task.get("dueTime") or ""),
                }
            )

    for goal in goals:
        if goal.get("status") == "completed":
            continue
        target_d = _parse_iso_date(goal.get("targetDate"))
        if target_d and target_d >= today:
            due_items_by_date[target_d.isoformat()].append(
                {"title": f"[Goal] {goal.get('title', 'Goal')}", "time": ""}
            )

    events_by_date: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for ev in calendar_events:
        d = _parse_iso_date(ev.get("date"))
        if d:
            events_by_date[d.isoformat()].append(ev)

    workspace_loads: list[dict[str, Any]] = []
    for ws in workspaces:
        ws_id = str(ws.get("id") or "")
        pending_cnt = pending_by_ws.get(ws_id, 0)
        overdue_cnt = overdue_by_ws.get(ws_id, 0)
        enabled_modules = list(ws.get("enabledModules") or [])
        workspace_loads.append(
            {
                "workspaceId": ws_id,
                "workspaceName": str(ws.get("name") or ws_id),
                "kind": "custom" if ws.get("kind") == "custom" else "prebuilt",
                "status": str(ws.get("status") or "active"),
                "profiles": list(ws.get("selectedProfiles") or []),
                "pendingItems": pending_cnt,
                "overdueItems": overdue_cnt,
                "activeModulesCount": len(enabled_modules),
                "loadScore": pending_cnt * 2 + overdue_cnt * 3,
            }
        )
    workspace_loads.sort(key=lambda w: w["loadScore"], reverse=True)

    conflicts: list[dict[str, Any]] = []
    all_dates = sorted(set(due_items_by_date.keys()) | set(events_by_date.keys()))
    for d_iso in all_dates:
        if d_iso < today_iso:
            continue
        day_due = due_items_by_date.get(d_iso, [])
        day_events = events_by_date.get(d_iso, [])
        total_commitments = len(day_due) + len(day_events)

        # Check explicit time overlaps between timed calendar events
        timed_slots: list[tuple[int, int, str]] = []
        for ev in day_events:
            if ev.get("allDay"):
                continue
            start_m = _parse_minutes_of_day(ev.get("startTime"))
            end_m = _parse_minutes_of_day(ev.get("endTime"))
            if start_m is not None:
                effective_end = end_m if (end_m is not None and end_m > start_m) else start_m + 60
                timed_slots.append((start_m, effective_end, str(ev.get("title") or "Event")))
        for item in day_due:
            t_start = _parse_minutes_of_day(item.get("time"))
            if t_start is not None:
                timed_slots.append((t_start, t_start + 30, item["title"]))

        timed_slots.sort(key=lambda x: x[0])
        overlapping_titles: list[str] = []
        for idx in range(len(timed_slots) - 1):
            s1, e1, t1 = timed_slots[idx]
            s2, _e2, t2 = timed_slots[idx + 1]
            if s2 < e1:
                overlapping_titles.extend([t1, t2])

        if overlapping_titles:
            conflicts.append(
                {
                    "date": d_iso,
                    "severity": "high",
                    "reason": "Overlapping scheduled times detected on calendar/task due times.",
                    "involvedItems": list(dict.fromkeys(overlapping_titles))[:5],
                }
            )
        elif total_commitments >= 3:
            combined_titles = [item["title"] for item in day_due] + [
                f"[Calendar] {ev.get('title', 'Event')}" for ev in day_events
            ]
            conflicts.append(
                {
                    "date": d_iso,
                    "severity": "medium",
                    "reason": f"{total_commitments} deadlines/commitments stacked on {d_iso}.",
                    "involvedItems": combined_titles[:5],
                }
            )

    active_ws = [w for w in workspace_loads if w["status"] == "active"]
    sufficient_multi = len(active_ws) >= 2

    recs: list[str] = []
    if not active_ws:
        recs.append("No active workspaces found yet. Complete onboarding or create a workspace to track cross-workspace load.")
    elif len(active_ws) == 1:
        only = active_ws[0]
        recs.append(
            f"1 active workspace ('{only['workspaceName']}') with {only['pendingItems']} pending item(s) and {only['overdueItems']} overdue."
        )
        if conflicts:
            recs.append("Spread upcoming stacked deadlines across lighter days in your weekly plan.")
    else:
        heaviest = active_ws[0]
        lightest = active_ws[-1]
        if heaviest["loadScore"] > lightest["loadScore"] + 2:
            recs.append(
                f"'{heaviest['workspaceName']}' carries the highest pending load ({heaviest['pendingItems']} pending, "
                f"{heaviest['overdueItems']} overdue) compared to '{lightest['workspaceName']}' ({lightest['pendingItems']} pending)."
            )
        if conflicts:
            recs.append(
                f"Resolve {len(conflicts)} cross-workspace deadline/schedule congestion day(s) starting with {conflicts[0]['date']}."
            )
        if not recs:
            recs.append("Workload is balanced across your active workspaces based on current records.")

    summary_note = (
        f"Analyzed {len(active_ws)} active workspace(s) ({len(workspaces)} total including archived)."
        if sufficient_multi
        else (
            f"Only {len(active_ws)} active workspace exists. Cross-workspace conflict detection includes tasks, goals, and calendar items."
        )
    )

    return {
        "workspaceCount": len(workspaces),
        "activeWorkspaceCount": len(active_ws),
        "sufficientMultiWorkspaceData": sufficient_multi,
        "summaryNote": summary_note,
        "workspaces": workspace_loads,
        "conflicts": conflicts[:6],
        "workloadRecommendations": recs,
        "narrative": None,
    }


def _compute_intelligent_planning(
    *,
    tasks: list[dict[str, Any]],
    goals: list[dict[str, Any]],
    calendar_events: list[dict[str, Any]],
    today: date,
    focus_goal_id: str | None = None,
) -> dict[str, Any]:
    pending_tasks = [t for t in tasks if t.get("status") != "completed"]
    scored: list[tuple[int, dict[str, Any], str]] = []

    for t in pending_tasks:
        score = _PRIORITY_WEIGHT.get(str(t.get("priority") or "medium").lower(), 12)
        reasons: list[str] = [f"{str(t.get('priority') or 'medium').capitalize()} priority"]
        due_d = _parse_iso_date(t.get("dueDate"))
        if due_d is not None:
            delta = (due_d - today).days
            if delta < 0:
                score += 45 + min(15, abs(delta) * 2)
                reasons.append(f"Overdue by {abs(delta)}d")
            elif delta == 0:
                score += 35
                reasons.append("Due today")
            elif delta <= 3:
                score += 22
                reasons.append(f"Due in {delta}d")
            elif delta <= 7:
                score += 10
                reasons.append("Due within 7d")
        if t.get("goalId"):
            score += 8
            reasons.append("Linked to active goal")
        scored.append((score, t, " · ".join(reasons)))

    scored.sort(key=lambda pair: pair[0], reverse=True)
    prioritized_queue = [
        {
            "id": str(t.get("id") or ""),
            "title": str(t.get("title") or ""),
            "priority": str(t.get("priority") or "medium"),
            "dueDate": t.get("dueDate"),
            "scoreReason": reason,
        }
        for _score, t, reason in scored[:8]
    ]

    events_by_date: dict[str, int] = defaultdict(int)
    for ev in calendar_events:
        d = _parse_iso_date(ev.get("date"))
        if d:
            events_by_date[d.isoformat()] += 1

    # Allocate top pending tasks across the next 7 days while balancing due dates & calendar load
    weekly_buckets: dict[str, list[dict[str, str]]] = {
        (today + timedelta(days=offset)).isoformat(): [] for offset in range(7)
    }
    for _score, t, reason in scored[:18]:
        due_d = _parse_iso_date(t.get("dueDate"))
        target_iso: str
        if due_d is not None and due_d.isoformat() in weekly_buckets:
            target_iso = due_d.isoformat()
        elif due_d is not None and due_d < today:
            # Put overdue catch-up on today or tomorrow depending on load
            today_iso = today.isoformat()
            tmrw_iso = (today + timedelta(days=1)).isoformat()
            target_iso = today_iso if len(weekly_buckets[today_iso]) < 3 else tmrw_iso
        else:
            # Pick lightest day in the next 7 days (considering existing calendar events)
            target_iso = min(
                weekly_buckets.keys(),
                key=lambda d_k: len(weekly_buckets[d_k]) * 2 + events_by_date.get(d_k, 0),
            )
        if len(weekly_buckets[target_iso]) < 4:
            weekly_buckets[target_iso].append(
                {
                    "id": str(t.get("id") or ""),
                    "title": str(t.get("title") or ""),
                    "priority": str(t.get("priority") or "medium"),
                    "reason": reason,
                }
            )

    weekly_strategy: list[dict[str, Any]] = []
    for offset in range(7):
        d = today + timedelta(days=offset)
        d_iso = d.isoformat()
        planned = weekly_buckets[d_iso]
        ev_count = events_by_date.get(d_iso, 0)
        load_units = len(planned) + ev_count
        est_load = "heavy" if load_units >= 4 else ("balanced" if load_units >= 2 else "light")
        if offset == 0 and planned:
            focus_rec = f"Tackle '{planned[0]['title']}' first before lower-urgency work."
        elif planned:
            focus_rec = f"Focus block for {len(planned)} planned task(s) ({est_load} schedule)."
        elif ev_count > 0:
            focus_rec = f"Calendar-heavy day ({ev_count} scheduled event(s)); keep discretionary tasks light."
        else:
            focus_rec = "Open capacity — reserve for deep goal progress or catch-up."

        weekly_strategy.append(
            {
                "dateIso": d_iso,
                "dayLabel": "Today" if offset == 0 else ("Tomorrow" if offset == 1 else d.strftime("%a %d %b")),
                "focusRecommendation": focus_rec,
                "plannedTasks": planned,
                "existingEventsCount": ev_count,
                "estimatedLoad": est_load,
            }
        )

    # Goal-to-milestone & actionable task breakdown
    selected_goal: dict[str, Any] | None = None
    if focus_goal_id:
        selected_goal = next((g for g in goals if str(g.get("id")) == focus_goal_id), None)
    if selected_goal is None:
        active_goals = [g for g in goals if g.get("status") in ("in_progress", "not_started")]
        if active_goals:
            active_goals.sort(
                key=lambda g: (
                    -_PRIORITY_WEIGHT.get(str(g.get("priority") or "medium"), 12),
                    str(g.get("targetDate") or "9999-12-31"),
                )
            )
            selected_goal = active_goals[0]

    goal_breakdown: dict[str, Any] | None = None
    if selected_goal is not None:
        g_id = str(selected_goal.get("id") or "")
        g_title = str(selected_goal.get("title") or "Selected Goal")
        g_priority = str(selected_goal.get("priority") or "high")
        if g_priority not in ("low", "medium", "high", "urgent"):
            g_priority = "medium"
        raw_milestones = list(selected_goal.get("milestones") or [])
        incomplete_milestones = [
            str(m.get("title") or "").strip()
            for m in raw_milestones
            if isinstance(m, dict) and not m.get("completed") and str(m.get("title") or "").strip()
        ]
        linked_pending = [
            t for t in pending_tasks if str(t.get("goalId") or "") == g_id
        ]
        suggested_milestones = incomplete_milestones[:4] or [
            f"Define concrete scope & next deliverable for {g_title}",
            f"Complete primary execution block for {g_title}",
            f"Review outcomes & finalize {g_title}",
        ]
        suggested_tasks: list[dict[str, Any]] = []
        target_iso = selected_goal.get("targetDate") if _parse_iso_date(selected_goal.get("targetDate")) else (today + timedelta(days=3)).isoformat()
        if incomplete_milestones:
            for idx, m_title in enumerate(incomplete_milestones[:3]):
                suggested_tasks.append(
                    {
                        "title": f"{g_title}: {m_title}"[:120],
                        "priority": g_priority,
                        "dueDate": (today + timedelta(days=idx + 1)).isoformat(),
                        "goalId": g_id,
                        "rationale": f"Directly advances uncompleted milestone '{m_title}'.",
                    }
                )
        elif not linked_pending:
            suggested_tasks = [
                {
                    "title": f"Outline first milestone for {g_title}"[:120],
                    "priority": g_priority,
                    "dueDate": (today + timedelta(days=1)).isoformat(),
                    "goalId": g_id,
                    "rationale": "This goal currently has no linked pending tasks.",
                },
                {
                    "title": f"Execute first 45m work block on {g_title}"[:120],
                    "priority": "medium",
                    "dueDate": target_iso,
                    "goalId": g_id,
                    "rationale": "Builds measurable momentum toward your goal target date.",
                },
            ]
        goal_breakdown = {
            "goalId": g_id or None,
            "goalTitle": g_title,
            "suggestedMilestones": suggested_milestones,
            "suggestedTasks": suggested_tasks,
        }

    return {
        "weeklyStrategy": weekly_strategy,
        "prioritizedQueue": prioritized_queue,
        "goalBreakdown": goal_breakdown,
        "narrative": None,
    }


def _compute_predictive_insights(
    *,
    tasks: list[dict[str, Any]],
    habits: list[dict[str, Any]],
    conflicts: list[dict[str, Any]],
    today: date,
) -> dict[str, Any]:
    pending_tasks = [t for t in tasks if t.get("status") != "completed"]
    overdue_days: list[int] = []
    upcoming_7d = 0

    for t in pending_tasks:
        due_d = _parse_iso_date(t.get("dueDate"))
        if not due_d:
            continue
        delta = (due_d - today).days
        if delta < 0:
            overdue_days.append(abs(delta))
        elif delta <= 7:
            upcoming_7d += 1

    overdue_count = len(overdue_days)
    avg_overdue = round(sum(overdue_days) / overdue_count, 1) if overdue_count else 0.0

    # Measure recent 14-day observed completion velocity
    completed_recent_14d = 0
    for t in tasks:
        if t.get("status") != "completed":
            continue
        comp_dt = _parse_datetime(t.get("completedAt"))
        if comp_dt and 0 <= (today - comp_dt.date()).days <= 13:
            completed_recent_14d += 1

    sufficient_history = completed_recent_14d >= 2
    velocity: float | None = round(completed_recent_14d / 2.0, 1) if sufficient_history else None

    demand = overdue_count + upcoming_7d
    if not sufficient_history:
        pressure_label = "insufficient_data"
        pressure_explanation = (
            f"You have {demand} task(s) overdue or due in the next 7 days, "
            f"but only {completed_recent_14d} timestamped completion(s) in the last 14 days — "
            "not enough historical pace data to forecast capacity ratio reliably."
        )
    else:
        ratio = demand / max(velocity or 1.0, 0.5)
        if ratio <= 0.8:
            pressure_label = "low"
        elif ratio <= 1.25:
            pressure_label = "moderate"
        elif ratio <= 1.8:
            pressure_label = "high"
        else:
            pressure_label = "overloaded"
        pressure_explanation = (
            f"Upcoming 7-day demand ({demand} task(s): {overdue_count} overdue + {upcoming_7d} due soon) "
            f"against observed 14-day pace of {velocity} completed task(s)/week."
        )

    if overdue_count == 0:
        overdue_trend_label = "Clear — 0 overdue tasks"
    elif overdue_count <= 2:
        overdue_trend_label = f"Manageable — {overdue_count} overdue (avg {avg_overdue}d)"
    else:
        overdue_trend_label = f"Elevated — {overdue_count} overdue (avg {avg_overdue}d late)"

    warnings: list[dict[str, str]] = []
    if overdue_count >= 3:
        warnings.append(
            {
                "level": "critical",
                "title": "Overdue backlog risk",
                "evidence": f"{overdue_count} tasks are past due by an average of {avg_overdue} day(s).",
                "recommendedAction": "Reschedule low-impact tasks or clear the top 2 overdue items today.",
            }
        )
    elif overdue_count > 0:
        warnings.append(
            {
                "level": "warning",
                "title": "Overdue tasks need triage",
                "evidence": f"{overdue_count} pending task(s) are already past their due date.",
                "recommendedAction": "Clear or re-date overdue items before adding new commitments.",
            }
        )

    if pressure_label in ("high", "overloaded"):
        warnings.append(
            {
                "level": "critical" if pressure_label == "overloaded" else "warning",
                "title": "Workload exceeds recent completion pace",
                "evidence": pressure_explanation,
                "recommendedAction": "Defer non-urgent due dates next week to match realistic throughput.",
            }
        )

    if conflicts:
        warnings.append(
            {
                "level": "warning" if conflicts[0]["severity"] == "medium" else "critical",
                "title": "Schedule conflict / stacked deadlines detected",
                "evidence": f"{len(conflicts)} upcoming day(s) show congested or overlapping commitments (earliest: {conflicts[0]['date']}).",
                "recommendedAction": "Rebalance deadlines on heavy days using your weekly plan.",
            }
        )

    at_risk_habits = [
        h
        for h in habits
        if h.get("status") == "active"
        and int(h.get("currentStreak") or 0) >= 3
        and not h.get("completedToday")
    ]
    if at_risk_habits:
        warnings.append(
            {
                "level": "info",
                "title": f"{len(at_risk_habits)} active habit streak(s) uncompleted today",
                "evidence": "Habit streaks at risk today: "
                + ", ".join(str(h.get("title", "")) for h in at_risk_habits[:3]),
                "recommendedAction": "Reserve 10 minutes today to preserve your existing habit streaks.",
            }
        )

    return {
        "sufficientHistory": sufficient_history,
        "overdueCount": overdue_count,
        "averageDaysOverdue": avg_overdue,
        "overdueTrendLabel": overdue_trend_label,
        "upcoming7dDueCount": upcoming_7d,
        "weeklyCompletionVelocity": velocity,
        "workloadPressureLabel": pressure_label,
        "workloadPressureExplanation": pressure_explanation,
        "scheduleConflicts": conflicts[:6],
        "warnings": warnings,
    }


def evaluate_strategy_effectiveness(
    strategy: dict[str, Any],
    *,
    current_baseline: dict[str, int],
    now_iso: str,
) -> dict[str, Any]:
    """Compare a historical strategy baseline against current real observed metrics."""
    base = strategy.get("baseline") or {}
    base_pending = int(base.get("pendingTasks") or 0)
    base_overdue = int(base.get("overdueTasks") or 0)
    base_habit = int(base.get("habitConsistencyPercent") or 0)
    base_focus = int(base.get("weeklyFocusMinutes") or 0)

    cur_pending = current_baseline["pendingTasks"]
    cur_overdue = current_baseline["overdueTasks"]
    cur_habit = current_baseline["habitConsistencyPercent"]
    cur_focus = current_baseline["weeklyFocusMinutes"]

    created_dt = _parse_datetime(strategy.get("createdAt"))
    now_dt = _parse_datetime(now_iso)
    hours_elapsed = (
        (now_dt - created_dt).total_seconds() / 3600.0
        if (created_dt and now_dt)
        else 999.0
    )

    deltas = []
    score = 0
    if cur_overdue != base_overdue:
        diff = base_overdue - cur_overdue
        score += diff * 3
        deltas.append(f"overdue {base_overdue} -> {cur_overdue}")
    if cur_pending != base_pending:
        diff = base_pending - cur_pending
        score += diff
        deltas.append(f"pending {base_pending} -> {cur_pending}")
    if cur_habit != base_habit:
        diff = cur_habit - base_habit
        score += 2 if diff >= 10 else (-2 if diff <= -10 else 0)
        deltas.append(f"habit consistency {base_habit}% -> {cur_habit}%")
    if cur_focus != base_focus:
        diff = cur_focus - base_focus
        score += 2 if diff >= 25 else (-1 if diff <= -25 else 0)
        deltas.append(f"weekly focus {base_focus}m -> {cur_focus}m")

    if not deltas and hours_elapsed < 12:
        outcome = "awaiting_more_data"
        summary = "Recorded recently — check back after completing tasks, habits, or focus blocks."
    elif not deltas:
        outcome = "unchanged"
        summary = "Observed metrics have not shifted since this recommendation was issued."
    elif score > 0:
        outcome = "improved"
        summary = "Positive movement observed (" + ", ".join(deltas) + ")."
    elif score < 0:
        outcome = "declined"
        summary = "Backlog or consistency slipped (" + ", ".join(deltas) + ")."
    else:
        outcome = "unchanged"
        summary = "Mixed changes (" + ", ".join(deltas) + ")."

    return {
        "outcome": outcome,
        "summary": summary,
        "evaluatedAt": now_iso,
        "current": current_baseline,
    }


def _compute_personalized_strategy(
    *,
    observed: dict[str, Any],
    deep: dict[str, Any],
    predictive: dict[str, Any],
    strategy_history: list[dict[str, Any]],
    now_iso: str,
) -> dict[str, Any]:
    current_baseline = {
        "pendingTasks": int(observed.get("pendingTasks") or 0),
        "overdueTasks": int(observed.get("overdueTasks") or 0),
        "habitConsistencyPercent": int(observed.get("habitConsistencyPercent") or 0),
        "weeklyFocusMinutes": int(observed.get("weeklyFocusMinutes") or 0),
    }

    evaluated_history: list[dict[str, Any]] = []
    for raw in strategy_history:
        ev = evaluate_strategy_effectiveness(
            raw,
            current_baseline=current_baseline,
            now_iso=now_iso,
        )
        evaluated_history.append(
            {
                "id": str(raw.get("id") or ""),
                "title": str(raw.get("title") or ""),
                "recommendation": str(raw.get("recommendation") or ""),
                "focusArea": str(raw.get("focusArea") or "Productivity"),
                "status": "evaluated" if raw.get("status") == "evaluated" else str(raw.get("status") or "active"),
                "createdAt": str(raw.get("createdAt") or now_iso),
                "baseline": {
                    "pendingTasks": int((raw.get("baseline") or {}).get("pendingTasks") or 0),
                    "overdueTasks": int((raw.get("baseline") or {}).get("overdueTasks") or 0),
                    "habitConsistencyPercent": int((raw.get("baseline") or {}).get("habitConsistencyPercent") or 0),
                    "weeklyFocusMinutes": int((raw.get("baseline") or {}).get("weeklyFocusMinutes") or 0),
                },
                "evaluation": ev,
            }
        )

    recommendations: list[dict[str, Any]] = []
    today_tag = now_iso[:10]

    if current_baseline["overdueTasks"] > 0:
        recommendations.append(
            {
                "id": f"strat-overdue-{today_tag}",
                "title": "Run an overdue triage sprint",
                "recommendation": (
                    f"Resolve or re-date your {current_baseline['overdueTasks']} overdue task(s) "
                    "using one dedicated 30-minute block before starting new items."
                ),
                "focusArea": "Overdue Recovery",
                "status": "active",
                "createdAt": now_iso,
                "baseline": current_baseline,
                "evaluation": None,
            }
        )

    if int(observed.get("activeHabits") or 0) > 0 and current_baseline["habitConsistencyPercent"] < 65:
        recommendations.append(
            {
                "id": f"strat-habits-{today_tag}",
                "title": "Stabilize habit consistency",
                "recommendation": (
                    f"Current weekly habit consistency is {current_baseline['habitConsistencyPercent']}%. "
                    "Anchor your primary habit right after an existing morning or evening routine."
                ),
                "focusArea": "Habit Cadence",
                "status": "active",
                "createdAt": now_iso,
                "baseline": current_baseline,
                "evaluation": None,
            }
        )

    if current_baseline["pendingTasks"] > 0 and current_baseline["weeklyFocusMinutes"] < 60:
        recommendations.append(
            {
                "id": f"strat-focus-{today_tag}",
                "title": "Pair top tasks with timed focus blocks",
                "recommendation": (
                    f"Only {current_baseline['weeklyFocusMinutes']}m of focus logged against "
                    f"{current_baseline['pendingTasks']} pending task(s). Link your top-priority task to a 25m focus session."
                ),
                "focusArea": "Deep Work",
                "status": "active",
                "createdAt": now_iso,
                "baseline": current_baseline,
                "evaluation": None,
            }
        )

    if not recommendations and current_baseline["pendingTasks"] > 0:
        win_hint = (
            f" Schedule high-focus work during {deep['mostProductiveWindow']}."
            if deep.get("mostProductiveWindow")
            else ""
        )
        recommendations.append(
            {
                "id": f"strat-momentum-{today_tag}",
                "title": "Protect steady execution cadence",
                "recommendation": (
                    f"Your backlog has {current_baseline['pendingTasks']} pending task(s) and 0 overdue.{win_hint}"
                ),
                "focusArea": "Execution Cadence",
                "status": "active",
                "createdAt": now_iso,
                "baseline": current_baseline,
                "evaluation": None,
            }
        )

    sufficient = bool(deep.get("sufficientData") or evaluated_history)
    if not sufficient:
        summary_note = (
            "Limited history recorded so far. Strategy baselines are captured now so MAX can verify "
            "whether recommendations actually improve your metrics over the coming days."
        )
    else:
        improved_cnt = sum(
            1 for item in evaluated_history if (item.get("evaluation") or {}).get("outcome") == "improved"
        )
        summary_note = (
            f"Tracking {len(evaluated_history)} historical recommendation(s) ({improved_cnt} showing measurable improvement)."
            if evaluated_history
            else "Recommendations generated from your observed history and saved as trackable baselines."
        )

    return {
        "sufficientHistory": sufficient,
        "summaryNote": summary_note,
        "currentRecommendations": recommendations[:3],
        "effectivenessHistory": evaluated_history[:10],
        "narrative": None,
    }


def build_advanced_intelligence_bundle(
    *,
    snapshot: dict[str, Any],
    workspaces: list[dict[str, Any]],
    workspace_items: list[dict[str, Any]],
    habit_completions: list[dict[str, Any]],
    strategy_history: list[dict[str, Any]],
    today_iso: str,
    now_iso: str,
    focus_goal_id: str | None = None,
) -> dict[str, Any]:
    """Build the complete deterministic Advanced AI intelligence report."""
    today = _parse_iso_date(today_iso) or datetime.now(UTC).date()
    tasks = list(snapshot.get("tasks") or [])
    goals = list(snapshot.get("goals") or [])
    habits = list(snapshot.get("habits") or [])
    focus_sessions = list(snapshot.get("focusSessions") or [])
    calendar_events = list(snapshot.get("calendarEvents") or [])

    observed = analyze_productivity_snapshot(snapshot, today_iso)
    deep = _compute_deep_intelligence(
        tasks=tasks,
        habits=habits,
        habit_completions=habit_completions,
        focus_sessions=focus_sessions,
        today=today,
    )
    cross_ws = _compute_cross_workspace(
        workspaces=workspaces,
        workspace_items=workspace_items,
        tasks=tasks,
        goals=goals,
        calendar_events=calendar_events,
        today=today,
    )
    planning = _compute_intelligent_planning(
        tasks=tasks,
        goals=goals,
        calendar_events=calendar_events,
        today=today,
        focus_goal_id=focus_goal_id,
    )
    predictive = _compute_predictive_insights(
        tasks=tasks,
        habits=habits,
        conflicts=cross_ws["conflicts"],
        today=today,
    )
    strategy = _compute_personalized_strategy(
        observed=observed,
        deep=deep,
        predictive=predictive,
        strategy_history=strategy_history,
        now_iso=now_iso,
    )

    return {
        "observed": observed,
        "deepIntelligence": deep,
        "crossWorkspace": cross_ws,
        "intelligentPlanning": planning,
        "predictiveInsights": predictive,
        "personalizedStrategy": strategy,
    }

