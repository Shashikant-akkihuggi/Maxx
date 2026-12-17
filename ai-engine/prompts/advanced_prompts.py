"""Prompt templates for MAX Advanced AI (reusing local Ollama infrastructure)."""

from __future__ import annotations

from typing import Any


def build_advanced_ai_prompt(
    *,
    bundle: dict[str, Any],
    user_prompt: str | None = None,
    user_context: dict[str, Any] | None = None,
) -> tuple[str, str, float, int]:
    """Build compact grounded synthesis prompt for MAX Advanced AI."""
    deep = bundle["deepIntelligence"]
    cross = bundle["crossWorkspace"]
    plan = bundle["intelligentPlanning"]
    pred = bundle["predictiveInsights"]
    strat = bundle["personalizedStrategy"]
    observed = bundle["observed"]

    ctx = user_context or {}
    user_name = str(ctx.get("displayName") or "").strip() or "User"

    top_tasks = ", ".join(
        f"{item['title']} ({item['priority']}, due {item['dueDate'] or 'none'})"
        for item in plan["prioritizedQueue"][:5]
    ) or "None"

    ws_lines = "; ".join(
        f"{w['workspaceName']} [{w['status']}]: {w['pendingItems']} pending, {w['overdueItems']} overdue"
        for w in cross["workspaces"][:5]
    ) or "None"

    conflicts_text = "; ".join(
        f"{c['date']}: {c['reason']}" for c in cross["conflicts"][:3]
    ) or "None"

    warnings_text = "; ".join(
        f"{w['title']} ({w['evidence']})" for w in pred["warnings"][:3]
    ) or "None"

    recs_text = "; ".join(
        f"{r['title']}: {r['recommendation']}" for r in strat["currentRecommendations"][:3]
    ) or "None"

    facts_block = (
        f"Signed-in user: {user_name}\n"
        f"Date: {observed.get('todayIso')}\n"
        f"Totals: {observed.get('pendingTasks')} pending tasks ({observed.get('overdueTasks')} overdue), "
        f"{observed.get('activeGoals')} active goals, {observed.get('habitConsistencyPercent')}% habit consistency, "
        f"{observed.get('weeklyFocusMinutes')}m focus this week.\n"
        f"Deep Intelligence sufficiency: {deep['sufficientData']} — {deep['sufficiencyNote']}\n"
        f"Best window: {deep['mostProductiveWindow'] or 'Insufficient data'} | Best weekday: {deep['bestWeekday'] or 'Insufficient data'}\n"
        f"Workspaces: {ws_lines}\n"
        f"Cross-workspace conflicts: {conflicts_text}\n"
        f"Workload pressure: {pred['workloadPressureLabel']} — {pred['workloadPressureExplanation']}\n"
        f"Predictive warnings: {warnings_text}\n"
        f"Top prioritized tasks: {top_tasks}\n"
        f"Active strategy recommendations: {recs_text}"
    )

    system = (
        "[max-advanced-ai-v1] You are MAX Advanced AI providing deep productivity intelligence, "
        "cross-workspace reasoning, predictive risk insight, and strategic planning.\n"
        "STRICT RULES:\n"
        "1. Use ONLY the verified workspace facts provided below.\n"
        "2. Never invent metrics, timestamps, completed tasks, or cross-workspace conflicts not present below.\n"
        "3. If history is insufficient, state that honestly instead of guessing patterns.\n"
        "4. Give clear, concise, actionable guidance in Markdown referencing actual titles and dates."
    )

    if user_prompt and user_prompt.strip():
        prompt = (
            f"VERIFIED MULTI-WORKSPACE CONTEXT:\n{facts_block}\n\n"
            f"User Question: {user_prompt.strip()}"
        )
        return system, prompt, 0.2, 340

    prompt = (
        f"VERIFIED MULTI-WORKSPACE CONTEXT:\n{facts_block}\n\n"
        "Provide a concise strategic executive brief covering: "
        "(1) most important immediate bottleneck, (2) cross-workspace / schedule risk, and "
        "(3) highest-leverage next move for this week."
    )
    return system, prompt, 0.2, 300

