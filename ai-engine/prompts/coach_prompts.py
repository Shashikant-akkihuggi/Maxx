"""Versioned prompt templates for the MAX local AI Productivity Coach."""

from __future__ import annotations

import json
from typing import Any

PROMPT_VERSION = "max-coach-v1"


def build_coach_prompt(
    user_prompt: str,
    observed: dict[str, Any],
    snapshot: dict[str, Any],
) -> str:
    """Build a strictly grounded prompt that forbids inventing user records."""
    tasks_preview = [
        {
            "title": t.get("title"),
            "status": t.get("status"),
            "priority": t.get("priority"),
            "dueDate": t.get("dueDate"),
            "category": t.get("category"),
        }
        for t in (snapshot.get("tasks") or [])[:25]
    ]
    habits_preview = [
        {
            "title": h.get("title"),
            "frequency": h.get("frequency"),
            "currentStreak": h.get("currentStreak"),
            "weeklyRate": h.get("weeklyRate"),
        }
        for h in (snapshot.get("habits") or [])[:15]
    ]

    context_block = json.dumps(
        {
            "observedSummary": observed,
            "tasks": tasks_preview,
            "habits": habits_preview,
        },
        ensure_ascii=False,
    )

    return (
        f"[{PROMPT_VERSION}] You are MAX AI Productivity Coach.\n"
        "STRICT RULES:\n"
        "1. Rely ONLY on the OBSERVED WORKSPACE DATA below. Never invent tasks, goals, "
        "habits, streaks, or focus minutes that are absent from the data.\n"
        "2. Explicitly distinguish OBSERVED FACTS from your SUGGESTED RECOMMENDATIONS.\n"
        "3. Explain WHY each recommendation fits the user's real deadlines, priorities, "
        "habit streaks, or focus history.\n"
        "4. If the dataset is empty, state honestly that no records exist yet and suggest "
        "concrete first steps.\n"
        "5. End with up to 3 concise priority bullets prefixed with '- PRIORITY: '.\n\n"
        f"OBSERVED WORKSPACE DATA:\n{context_block}\n\n"
        f"USER QUESTION:\n{user_prompt.strip()}\n"
    )

