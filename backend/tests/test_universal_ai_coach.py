"""Backend + AI-engine tests for universal workspace-aware AI Productivity Coach."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path
from unittest.mock import patch

_REPO_ROOT = Path(__file__).resolve().parents[2]
_BACKEND_DIR = _REPO_ROOT / "backend"
_AI_ENGINE_DIR = _REPO_ROOT / "ai-engine"
for _p in (str(_BACKEND_DIR), str(_AI_ENGINE_DIR)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from fastapi.testclient import TestClient  # noqa: E402

from api.main import app  # noqa: E402
from authentication.firebase_auth import require_firebase_claims, require_firebase_user  # noqa: E402
from prompts.coach_prompts import build_intent_prompt  # noqa: E402


class _CapturingOllama:
    def __init__(self) -> None:
        self.model = "qwen2.5:1.5b"
        self.calls: list[tuple[str, str]] = []

    def generate(self, prompt: str, system: str = "", **_: object) -> str:
        self.calls.append((system, prompt))
        return "Start with your highest-priority pending item for this workspace today."


def _base_payload(uid: str, workspace_context: dict | None = None) -> dict:
    payload: dict = {
        "workspaceId": workspace_context["workspaceId"] if workspace_context else "ws-default",
        "prompt": "Generate a daily plan for today.",
        "todayIso": "2026-12-17",
        "userProfile": {"uid": uid, "displayName": "Asha"},
        "snapshot": {
            "tasks": [
                {
                    "id": "t1",
                    "title": "Finish priority work",
                    "status": "todo",
                    "priority": "high",
                    "category": "Core",
                    "dueDate": "2026-12-17",
                }
            ],
            "goals": [],
            "habits": [],
            "focusSessions": [],
            "calendarEvents": [],
        },
    }
    if workspace_context is not None:
        payload["workspaceContext"] = workspace_context
    return payload


class UniversalAiCoachTests(unittest.TestCase):
    def setUp(self) -> None:
        self.current_uid = "free-user-1"
        app.dependency_overrides[require_firebase_claims] = lambda: {
            "uid": self.current_uid,
            "displayName": "Asha",
            "email": "asha@example.com",
        }
        app.dependency_overrides[require_firebase_user] = lambda: self.current_uid
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()

    def test_build_intent_prompt_formats_workspace_profiles_cleanly(self) -> None:
        snippet = "- 1 task due today (2026-12-17): Prepare OS revision notes"

        _, student_prompt, _, _ = build_intent_prompt(
            intent="productivity_recommendation",
            user_prompt="Plan my study today",
            context_snippet=snippet,
            user_context={"uid": "u1", "displayName": "Asha"},
            workspace_context={
                "workspaceId": "ws-stu",
                "workspaceName": "Computer Science",
                "workspaceKind": "custom",
                "selectedProfiles": ["student"],
                "enabledModules": ["tasks", "calendar", "ai-coach"],
            },
        )
        self.assertIn("Computer Science", student_prompt)
        self.assertIn("student", student_prompt.lower())
        self.assertIn("study planning", student_prompt.lower())
        self.assertIn("OBSERVED WORKSPACE RECORDS", student_prompt)

        _, blank_prompt, _, _ = build_intent_prompt(
            intent="productivity_recommendation",
            user_prompt="Plan my day",
            context_snippet=snippet,
            user_context={"uid": "u1", "displayName": "Asha"},
            workspace_context={
                "workspaceId": "ws-blank",
                "workspaceName": "Blank Space",
                "workspaceKind": "custom",
                "selectedProfiles": [],
                "enabledModules": ["ai-coach"],
            },
        )
        self.assertIn("Blank Space", blank_prompt)
        self.assertIn("custom / blank", blank_prompt.lower())

    def test_free_user_across_all_workspace_types_succeeds_and_forwards_context(self) -> None:
        ollama = _CapturingOllama()
        workspaces = [
            {
                "workspaceId": "ws-student",
                "workspaceName": "University",
                "workspaceKind": "custom",
                "selectedProfiles": ["student"],
                "enabledModules": ["tasks", "calendar", "ai-coach"],
            },
            {
                "workspaceId": "ws-prof",
                "workspaceName": "Work",
                "workspaceKind": "custom",
                "selectedProfiles": ["professional"],
                "enabledModules": ["tasks", "goals", "focus", "ai-coach"],
            },
            {
                "workspaceId": "ws-personal",
                "workspaceName": "Personal",
                "workspaceKind": "custom",
                "selectedProfiles": ["personal"],
                "enabledModules": ["habits", "goals", "ai-coach"],
            },
            {
                "workspaceId": "ws-blank",
                "workspaceName": "Blank Custom",
                "workspaceKind": "custom",
                "selectedProfiles": [],
                "enabledModules": ["ai-coach"],
            },
            {
                "workspaceId": "ws-prebuilt",
                "workspaceName": "Default MAX",
                "workspaceKind": "prebuilt",
                "selectedProfiles": [],
                "enabledModules": ["tasks", "goals", "habits", "focus", "calendar", "analytics", "ai-coach"],
            },
        ]

        with (
            patch("recommendations.coach_engine.OllamaClient", return_value=ollama),
            patch(
                "recommendations.coach_engine.probe_ollama_status",
                return_value={
                    "available": True,
                    "ollamaBaseUrl": "http://localhost:11434",
                    "configuredModel": "qwen2.5:1.5b",
                    "installedModels": ["qwen2.5:1.5b"],
                    "modelPresent": True,
                    "reason": None,
                },
            ),
        ):
            for ws in workspaces:
                res = self.client.post("/ai-coach/analyze", json=_base_payload("free-user-1", ws))
                self.assertEqual(res.status_code, 200)
                body = res.json()
                self.assertEqual(body["status"], "ok")
                self.assertTrue(body["generatedWithAi"])

        self.assertEqual(len(ollama.calls), len(workspaces))
        self.assertIn("University", ollama.calls[0][1])
        self.assertIn("Work", ollama.calls[1][1])
        self.assertIn("Personal", ollama.calls[2][1])
        self.assertIn("Blank Custom", ollama.calls[3][1])
        self.assertIn("Default MAX", ollama.calls[4][1])

    def test_cross_user_uid_spoofing_rejected(self) -> None:
        self.current_uid = "user-a"
        res = self.client.post("/ai-coach/analyze", json=_base_payload("user-b"))
        self.assertEqual(res.status_code, 403)


if __name__ == "__main__":
    unittest.main()

