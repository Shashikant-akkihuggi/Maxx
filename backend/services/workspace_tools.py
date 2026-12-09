"""Authorized backend validation for workspace action tool calls."""

from __future__ import annotations

import re
from typing import Any

ALLOWED_TOOLS = frozenset(
    {
        "create_task",
        "update_task",
        "complete_task",
        "reopen_task",
        "delete_task",
        "create_goal",
        "update_goal",
        "create_habit",
        "update_habit",
        "complete_habit_today",
        "undo_habit_today",
        "create_calendar_event",
        "navigate_to_module",
    }
)

_VALID_MODULE_IDS = frozenset(
    {
        "dashboard",
        "tasks",
        "goals",
        "habits",
        "focus",
        "calendar",
        "analytics",
        "ai-coach",
    }
)

_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_VALID_PRIORITIES = frozenset({"low", "medium", "high", "urgent"})
_VALID_TASK_STATUSES = frozenset({"todo", "in_progress", "completed"})
_VALID_GOAL_STATUSES = frozenset({"not_started", "in_progress", "completed", "paused"})


def validate_planned_actions(
    actions: list[dict[str, Any]],
    snapshot: dict[str, Any],
) -> tuple[list[dict[str, Any]], str | None]:
    """
    Verify every proposed tool call against allowed tool names, field limits, and
    ownership within the user's current workspace snapshot.
    Returns `(valid_actions, rejection_reason)`.
    """
    task_ids = {str(t.get("id")) for t in (snapshot.get("tasks") or []) if t.get("id")}
    goal_ids = {str(g.get("id")) for g in (snapshot.get("goals") or []) if g.get("id")}
    habit_ids = {str(h.get("id")) for h in (snapshot.get("habits") or []) if h.get("id")}

    validated: list[dict[str, Any]] = []
    for action in actions:
        tool = action.get("tool")
        params = dict(action.get("params") or {})
        summary = str(action.get("summary") or "").strip()

        if tool not in ALLOWED_TOOLS:
            return [], f"Blocked unsupported tool action: {tool}"

        if tool == "create_task":
            title = str(params.get("title") or "").strip()
            if not title or len(title) > 160:
                return [], "Task title must be between 1 and 160 characters."
            priority = str(params.get("priority") or "medium")
            if priority not in _VALID_PRIORITIES:
                return [], f"Invalid task priority: {priority}"
            due_date = params.get("dueDate")
            if due_date is not None and not _ISO_DATE_RE.match(str(due_date)):
                return [], f"Invalid due date: {due_date}"

        elif tool in ("update_task", "complete_task", "reopen_task", "delete_task"):
            tid = str(params.get("taskId") or "")
            if tid not in task_ids:
                return [], "Referenced task does not belong to this user workspace."
            if tool == "update_task":
                if "priority" in params and params["priority"] not in _VALID_PRIORITIES:
                    return [], f"Invalid task priority: {params['priority']}"
                if "status" in params and params["status"] not in _VALID_TASK_STATUSES:
                    return [], f"Invalid task status: {params['status']}"
                if params.get("dueDate") is not None and not _ISO_DATE_RE.match(str(params["dueDate"])):
                    return [], f"Invalid due date: {params['dueDate']}"

        elif tool == "create_goal":
            title = str(params.get("title") or "").strip()
            if not title or len(title) > 160:
                return [], "Goal title must be between 1 and 160 characters."

        elif tool == "update_goal":
            gid = str(params.get("goalId") or "")
            if gid not in goal_ids:
                return [], "Referenced goal does not belong to this user workspace."
            if "status" in params and params["status"] not in _VALID_GOAL_STATUSES:
                return [], f"Invalid goal status: {params['status']}"

        elif tool == "create_habit":
            title = str(params.get("title") or "").strip()
            if not title or len(title) > 140:
                return [], "Habit title must be between 1 and 140 characters."

        elif tool in ("update_habit", "complete_habit_today", "undo_habit_today"):
            hid = str(params.get("habitId") or "")
            if hid not in habit_ids:
                return [], "Referenced habit does not belong to this user workspace."

        elif tool == "create_calendar_event":
            title = str(params.get("title") or "").strip()
            date_val = str(params.get("date") or "").strip()
            if not title or len(title) > 160:
                return [], "Calendar event title must be between 1 and 160 characters."
            if not _ISO_DATE_RE.match(date_val):
                return [], f"Invalid calendar event date: {date_val}"

        elif tool == "navigate_to_module":
            mod_id = str(params.get("moduleId") or "").strip()
            if mod_id not in _VALID_MODULE_IDS:
                return [], f"Unsupported workspace destination: {mod_id}"

        validated.append({"tool": tool, "summary": summary, "params": params})

    return validated, None

