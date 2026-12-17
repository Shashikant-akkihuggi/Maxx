"""Server-side Advanced AI service for MAX Premium users.

Reads multi-workspace and historical productivity records strictly scoped to
``users/{uid}/...`` via the Firebase Admin SDK, delegates analysis and local
Ollama synthesis to ``ai-engine``, and tracks personalized recommendation
effectiveness in ``users/{uid}/advanced-ai-recommendations``.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
import sys
from pathlib import Path
from typing import Any

from services import ai_engine_client, premium_service

_AI_ENGINE_ROOT = Path(__file__).resolve().parents[2] / "ai-engine"
if _AI_ENGINE_ROOT.is_dir() and str(_AI_ENGINE_ROOT) not in sys.path:
    sys.path.insert(0, str(_AI_ENGINE_ROOT))

try:
    from analysis.advanced_analyzer import evaluate_strategy_effectiveness
    from analysis.productivity_analyzer import analyze_productivity_snapshot
    from recommendations.advanced_engine import generate_advanced_ai_report
except ImportError:  # Isolated Vercel backend service without bundled `ai-engine/` directory
    evaluate_strategy_effectiveness = None  # type: ignore[assignment]
    analyze_productivity_snapshot = None  # type: ignore[assignment]
    generate_advanced_ai_report = None  # type: ignore[assignment]

ADVANCED_AI_RECOMMENDATIONS_SUBCOLLECTION = "advanced-ai-recommendations"


class StrategyNotFoundError(Exception):
    """Raised when a target recommendation record does not exist under the user."""


def _iso_or_none(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, str):
        return value
    to_dt = getattr(value, "to_datetime", None)
    if callable(to_dt):
        try:
            return to_dt(UTC).isoformat()
        except Exception:  # noqa: BLE001
            return None
    return None


def _read_subcollection(client: Any, uid: str, subcollection: str) -> list[dict[str, Any]]:
    docs = client.collection(premium_service.USERS_COLLECTION).document(uid).collection(subcollection).stream()
    items: list[dict[str, Any]] = []
    for snap in docs:
        data = snap.to_dict() or {}
        items.append({"id": snap.id, **data})
    return items


def _compute_habit_snapshot_items(
    habits: list[dict[str, Any]],
    completions: list[dict[str, Any]],
    today_iso: str,
) -> list[dict[str, Any]]:
    try:
        today_d = date.fromisoformat(today_iso)
    except ValueError:
        today_d = datetime.now(UTC).date()
        today_iso = today_d.isoformat()

    comp_by_habit: dict[str, dict[str, int]] = {}
    for comp in completions:
        hid = str(comp.get("habitId") or "")
        d_str = str(comp.get("date") or "")
        if hid and d_str:
            comp_by_habit.setdefault(hid, {})[d_str] = int(comp.get("count") or 0)

    week_dates = [(today_d - timedelta(days=offset)).isoformat() for offset in range(7)]
    normalized: list[dict[str, Any]] = []
    for h in habits:
        hid = str(h.get("id") or "")
        target = max(1, int(h.get("dailyTarget") or 1))
        h_map = comp_by_habit.get(hid, {})
        today_count = h_map.get(today_iso, 0)
        completed_today = today_count >= target

        # Current consecutive daily streak up to today or yesterday
        streak = 0
        cursor = today_d if completed_today else (today_d - timedelta(days=1))
        for _ in range(90):
            if h_map.get(cursor.isoformat(), 0) >= target:
                streak += 1
                cursor -= timedelta(days=1)
            else:
                break

        week_hits = sum(1 for d_iso in week_dates if h_map.get(d_iso, 0) >= target)
        weekly_rate = round((week_hits / 7) * 100)
        normalized.append(
            {
                "id": hid,
                "title": str(h.get("title") or ""),
                "category": str(h.get("category") or ""),
                "frequency": str(h.get("frequency") or "daily"),
                "status": str(h.get("status") or "active"),
                "dailyTarget": target,
                "todayCount": today_count,
                "completedToday": completed_today,
                "currentStreak": streak,
                "bestStreak": max(streak, int(h.get("bestStreak") or 0)),
                "weeklyRate": weekly_rate,
            }
        )
    return normalized


def _normalize_focus_sessions(raw_sessions: list[dict[str, Any]]) -> list[dict[str, Any]]:
    normalized: list[dict[str, Any]] = []
    for s in raw_sessions:
        completed_secs = int(s.get("completedDurationSeconds") or 0)
        normalized.append(
            {
                "id": str(s.get("id") or ""),
                "mode": str(s.get("mode") or "focus"),
                "status": str(s.get("status") or "completed"),
                "durationMinutes": int(s.get("durationMinutes") or round(completed_secs / 60)),
                "completedDurationSeconds": completed_secs,
                "startedAtMs": s.get("startedAtMs"),
                "date": str(s.get("date") or ""),
                "taskId": s.get("taskId"),
                "taskTitle": str(s.get("taskTitle") or ""),
                "notes": str(s.get("notes") or ""),
            }
        )
    return normalized


def _normalize_tasks(raw_tasks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    normalized: list[dict[str, Any]] = []
    for t in raw_tasks:
        normalized.append(
            {
                "id": str(t.get("id") or ""),
                "workspaceId": t.get("workspaceId"),
                "title": str(t.get("title") or ""),
                "description": str(t.get("description") or ""),
                "status": str(t.get("status") or "todo"),
                "priority": str(t.get("priority") or "medium"),
                "category": str(t.get("category") or ""),
                "tags": list(t.get("tags") or []),
                "dueDate": t.get("dueDate"),
                "dueTime": t.get("dueTime"),
                "goalId": t.get("goalId"),
                "createdAt": _iso_or_none(t.get("createdAt")),
                "updatedAt": _iso_or_none(t.get("updatedAt")),
                "completedAt": _iso_or_none(t.get("completedAt")),
            }
        )
    return normalized


def _normalize_goals(raw_goals: list[dict[str, Any]], tasks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    normalized: list[dict[str, Any]] = []
    for g in raw_goals:
        gid = str(g.get("id") or "")
        milestones = list(g.get("milestones") or [])
        completed_ms = sum(1 for m in milestones if isinstance(m, dict) and m.get("completed"))
        linked_tasks = [t for t in tasks if t.get("goalId") == gid]
        if milestones:
            progress = round((completed_ms / len(milestones)) * 100)
        elif linked_tasks:
            done_linked = sum(1 for t in linked_tasks if t.get("status") == "completed")
            progress = round((done_linked / len(linked_tasks)) * 100)
        else:
            progress = int(g.get("progressPercent") or 0)
        normalized.append(
            {
                "id": gid,
                "title": str(g.get("title") or ""),
                "description": str(g.get("description") or ""),
                "status": str(g.get("status") or "not_started"),
                "priority": str(g.get("priority") or "medium"),
                "category": str(g.get("category") or ""),
                "progressPercent": progress,
                "targetDate": g.get("targetDate"),
                "milestones": milestones,
                "milestoneCount": len(milestones),
                "completedMilestoneCount": completed_ms,
            }
        )
    return normalized


def load_user_workspace_bundle(client: Any, uid: str, today_iso: str) -> dict[str, Any]:
    """Read and normalize all productivity collections strictly for ``uid``."""
    raw_tasks = _read_subcollection(client, uid, "tasks")
    raw_goals = _read_subcollection(client, uid, "goals")
    raw_habits = _read_subcollection(client, uid, "habits")
    raw_completions = _read_subcollection(client, uid, "habit-completions")
    raw_focus = _read_subcollection(client, uid, "focus-sessions")
    raw_events = _read_subcollection(client, uid, "calendar-events")
    raw_workspaces = _read_subcollection(client, uid, "workspaces")
    raw_items = _read_subcollection(client, uid, "workspace-items")
    raw_strategies = _read_subcollection(client, uid, ADVANCED_AI_RECOMMENDATIONS_SUBCOLLECTION)

    tasks = _normalize_tasks(raw_tasks)
    goals = _normalize_goals(raw_goals, tasks)
    habits = _compute_habit_snapshot_items(raw_habits, raw_completions, today_iso)
    focus_sessions = _normalize_focus_sessions(raw_focus)

    strategy_history = sorted(
        raw_strategies,
        key=lambda item: str(item.get("createdAt") or ""),
        reverse=True,
    )

    return {
        "snapshot": {
            "tasks": tasks,
            "goals": goals,
            "habits": habits,
            "focusSessions": focus_sessions,
            "calendarEvents": raw_events,
        },
        "workspaces": raw_workspaces,
        "workspace_items": raw_items,
        "habit_completions": raw_completions,
        "strategy_history": strategy_history,
    }


def _persist_new_recommendations(
    client: Any,
    uid: str,
    recommendations: list[dict[str, Any]],
) -> None:
    if not recommendations:
        return
    coll = (
        client.collection(premium_service.USERS_COLLECTION)
        .document(uid)
        .collection(ADVANCED_AI_RECOMMENDATIONS_SUBCOLLECTION)
    )
    for rec in recommendations:
        rec_id = str(rec.get("id") or "").strip()
        if not rec_id:
            continue
        doc_ref = coll.document(rec_id)
        snap = doc_ref.get()
        if getattr(snap, "exists", False):
            # Preserve the original baseline recorded when this strategy was first issued.
            continue
        doc_ref.set(rec)


def run_advanced_ai_for_user(
    *,
    uid: str,
    today_iso: str,
    user_prompt: str | None = None,
    focus_goal_id: str | None = None,
    save_strategy_snapshot: bool = True,
    user_context: dict[str, Any] | None = None,
    firestore_client: Any | None = None,
) -> dict[str, Any]:
    """Run deep cross-workspace & historical Advanced AI analysis for ``uid``."""
    client = firestore_client if firestore_client is not None else premium_service._get_firestore_client()
    data = load_user_workspace_bundle(client, uid, today_iso)
    now_iso = datetime.now(UTC).isoformat()

    if ai_engine_client.get_ai_engine_url():
        report = dict(
            ai_engine_client.request_json(
                "POST",
                "/advanced/report",
                {
                    "snapshot": data["snapshot"],
                    "workspaces": data["workspaces"],
                    "workspaceItems": data["workspace_items"],
                    "habitCompletions": data["habit_completions"],
                    "strategyHistory": data["strategy_history"],
                    "todayIso": today_iso,
                    "nowIso": now_iso,
                    "userPrompt": user_prompt,
                    "focusGoalId": focus_goal_id,
                    "userContext": user_context,
                },
            )
        )
    elif generate_advanced_ai_report is not None:
        report = generate_advanced_ai_report(
            snapshot=data["snapshot"],
            workspaces=data["workspaces"],
            workspace_items=data["workspace_items"],
            habit_completions=data["habit_completions"],
            strategy_history=data["strategy_history"],
            today_iso=today_iso,
            now_iso=now_iso,
            user_prompt=user_prompt,
            focus_goal_id=focus_goal_id,
            user_context=user_context,
        )
    else:
        raise RuntimeError("AI Engine is not available (AI_ENGINE_URL unset and no local ai-engine package).")

    if save_strategy_snapshot:
        _persist_new_recommendations(
            client,
            uid,
            list(report["personalizedStrategy"].get("currentRecommendations") or []),
        )

    return report


def update_strategy_status(
    *,
    uid: str,
    strategy_id: str,
    new_status: str,
    today_iso: str,
    firestore_client: Any | None = None,
) -> dict[str, Any]:
    """Mark a saved personalized strategy ``applied`` or evaluate it against real metrics."""
    client = firestore_client if firestore_client is not None else premium_service._get_firestore_client()
    doc_ref = (
        client.collection(premium_service.USERS_COLLECTION)
        .document(uid)
        .collection(ADVANCED_AI_RECOMMENDATIONS_SUBCOLLECTION)
        .document(strategy_id)
    )
    snap = doc_ref.get()
    if not getattr(snap, "exists", False):
        raise StrategyNotFoundError("Strategy recommendation not found.")

    record = {"id": snap.id, **(snap.to_dict() or {})}
    bundle = load_user_workspace_bundle(client, uid, today_iso)
    if ai_engine_client.get_ai_engine_url():
        evaluation = dict(
            ai_engine_client.request_json(
                "POST",
                "/advanced/evaluate-strategy",
                {
                    "record": record,
                    "snapshot": bundle["snapshot"],
                    "todayIso": today_iso,
                    "nowIso": now_iso,
                },
            )
        )
    elif analyze_productivity_snapshot is not None and evaluate_strategy_effectiveness is not None:
        observed = analyze_productivity_snapshot(bundle["snapshot"], today_iso)
        current_baseline = {
            "pendingTasks": int(observed.get("pendingTasks") or 0),
            "overdueTasks": int(observed.get("overdueTasks") or 0),
            "habitConsistencyPercent": int(observed.get("habitConsistencyPercent") or 0),
            "weeklyFocusMinutes": int(observed.get("weeklyFocusMinutes") or 0),
        }
        evaluation = evaluate_strategy_effectiveness(
            record,
            current_baseline=current_baseline,
            now_iso=now_iso,
        )
    else:
        raise RuntimeError("AI Engine is not available (AI_ENGINE_URL unset and no local ai-engine package).")
    updated = {
        **record,
        "status": "evaluated" if new_status == "evaluated" else "applied",
        "evaluation": evaluation,
    }
    doc_ref.set(updated)
    return updated

