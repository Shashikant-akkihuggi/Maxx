"""Deterministic productivity analyzer grounded strictly in observed user records."""

from __future__ import annotations

from typing import Any


def analyze_productivity_snapshot(
    snapshot: dict[str, Any],
    today_iso: str,
) -> dict[str, Any]:
    """Compute strictly observed metrics and patterns without inventing any records."""
    tasks: list[dict[str, Any]] = list(snapshot.get("tasks") or [])
    goals: list[dict[str, Any]] = list(snapshot.get("goals") or [])
    habits: list[dict[str, Any]] = list(snapshot.get("habits") or [])
    focus_sessions: list[dict[str, Any]] = list(snapshot.get("focusSessions") or [])

    total_tasks = len(tasks)
    completed_tasks = sum(1 for t in tasks if t.get("status") == "completed")
    pending_tasks_list = [t for t in tasks if t.get("status") != "completed"]
    overdue_tasks_list = [
        t
        for t in pending_tasks_list
        if isinstance(t.get("dueDate"), str) and str(t["dueDate"]) < today_iso
    ]
    due_today_list = [
        t for t in pending_tasks_list if t.get("dueDate") == today_iso
    ]

    active_goals = [g for g in goals if g.get("status") in ("in_progress", "not_started")]
    completed_goals = [g for g in goals if g.get("status") == "completed"]
    goal_summaries = [
        {
            "title": str(g.get("title", "")),
            "status": str(g.get("status", "")),
            "progressPercent": int(g.get("progressPercent", 0)),
            "targetDate": g.get("targetDate"),
        }
        for g in goals[:8]
    ]

    active_habits = [h for h in habits if h.get("status") == "active"]
    habit_consistency = (
        round(
            sum(int(h.get("weeklyRate", 0)) for h in active_habits) / len(active_habits)
        )
        if active_habits
        else 0
    )
    top_habit_streak = max(
        (int(h.get("currentStreak", 0)) for h in active_habits),
        default=0,
    )

    completed_focus = [
        s
        for s in focus_sessions
        if s.get("status") == "completed" and s.get("mode") == "focus"
    ]
    total_focus_minutes = sum(int(s.get("durationMinutes", 0)) for s in completed_focus)
    daily_focus_minutes = sum(
        int(s.get("durationMinutes", 0))
        for s in completed_focus
        if s.get("date") == today_iso
    )
    weekly_focus_minutes = sum(
        int(s.get("durationMinutes", 0))
        for s in completed_focus
        if isinstance(s.get("date"), str)
    )

    observed_patterns: list[str] = []
    if overdue_tasks_list:
        observed_patterns.append(
            f"{len(overdue_tasks_list)} pending task(s) are past their due date."
        )
    if due_today_list:
        observed_patterns.append(
            f"{len(due_today_list)} pending task(s) are scheduled for today ({today_iso})."
        )
    urgent_pending = [
        t for t in pending_tasks_list if t.get("priority") in ("urgent", "high")
    ]
    if urgent_pending:
        observed_patterns.append(
            f"{len(urgent_pending)} pending task(s) are marked High or Urgent priority."
        )
    if active_habits and habit_consistency < 50:
        observed_patterns.append(
            f"Weekly habit consistency across {len(active_habits)} active habit(s) is {habit_consistency}%."
        )
    elif active_habits:
        observed_patterns.append(
            f"Weekly habit consistency across {len(active_habits)} active habit(s) is {habit_consistency}% with a top streak of {top_habit_streak}."
        )
    if completed_focus:
        observed_patterns.append(
            f"Recorded {len(completed_focus)} completed focus session(s) totaling {total_focus_minutes} minute(s)."
        )
    if not any([tasks, goals, habits, focus_sessions]):
        observed_patterns.append(
            "No tasks, goals, habits, or focus sessions are recorded yet."
        )

    return {
        "todayIso": today_iso,
        "totalTasks": total_tasks,
        "completedTasks": completed_tasks,
        "pendingTasks": len(pending_tasks_list),
        "dueTodayTasks": len(due_today_list),
        "overdueTasks": len(overdue_tasks_list),
        "overdueTaskTitles": [str(t.get("title", "")) for t in overdue_tasks_list[:6]],
        "dueTodayTaskTitles": [str(t.get("title", "")) for t in due_today_list[:6]],
        "activeGoals": len(active_goals),
        "completedGoals": len(completed_goals),
        "goalSummaries": goal_summaries,
        "activeHabits": len(active_habits),
        "habitConsistencyPercent": habit_consistency,
        "topHabitStreak": top_habit_streak,
        "completedFocusSessions": len(completed_focus),
        "totalFocusMinutes": total_focus_minutes,
        "dailyFocusMinutes": daily_focus_minutes,
        "weeklyFocusMinutes": weekly_focus_minutes,
        "observedPatterns": observed_patterns,
    }

