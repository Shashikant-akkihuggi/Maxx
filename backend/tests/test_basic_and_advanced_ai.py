"""Comprehensive backend + ai-engine tests for Basic AI Coach & Premium Advanced AI.

Covers free vs active Premium vs expired Premium access, backend entitlement
enforcement against forged client signals, strict UID isolation, daily plan
intent routing, zero-fabrication on sparse data, multi-workspace intelligence,
predictive warnings, and recommendation effectiveness tracking.

Run directly with the backend venv python:
    backend\\.venv\\Scripts\\python.exe -m unittest backend.tests.test_basic_and_advanced_ai -v
"""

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

from analysis.intent_classifier import classify_intent  # noqa: E402
from api.main import app  # noqa: E402
from authentication.firebase_auth import require_firebase_claims, require_firebase_user  # noqa: E402
from services import advanced_ai_service, premium_service  # noqa: E402


class _FakeSnap:
    def __init__(self, doc_id: str, data: dict | None) -> None:
        self.id = doc_id
        self._data = data
        self.exists = data is not None

    def to_dict(self) -> dict | None:
        return dict(self._data) if self._data is not None else None


class _FakeCollection:
    def __init__(self, store: dict[str, dict], sub_root: dict[str, dict[str, dict]] | None = None) -> None:
        self._store = store
        self._sub_root = sub_root if sub_root is not None else {}

    def document(self, doc_id: str) -> "_FakeDocument":
        return _FakeDocument(self._store, doc_id, self._sub_root.setdefault(doc_id, {}))

    def stream(self) -> list[_FakeSnap]:
        return [_FakeSnap(k, v) for k, v in self._store.items()]


class _FakeDocument:
    def __init__(
        self,
        store: dict[str, dict],
        doc_id: str,
        subcollections: dict[str, dict[str, dict]],
    ) -> None:
        self._store = store
        self._doc_id = doc_id
        self._subcollections = subcollections

    def collection(self, name: str) -> _FakeCollection:
        entry = self._subcollections.setdefault(name, {"docs": {}, "subs": {}})
        return _FakeCollection(entry["docs"], entry["subs"])

    def get(self, transaction: object | None = None) -> _FakeSnap:
        val = self._store.get(self._doc_id)
        return _FakeSnap(self._doc_id, dict(val) if isinstance(val, dict) else None)

    def set(self, payload: dict) -> None:
        self._store[self._doc_id] = dict(payload)


class _FakeFirestore:
    def __init__(self) -> None:
        self._collections: dict[str, dict[str, dict]] = {}
        self._subs: dict[str, dict[str, dict]] = {}

    def collection(self, name: str) -> _FakeCollection:
        coll = self._collections.setdefault(name, {})
        subs = self._subs.setdefault(name, {})
        return _FakeCollection(coll, subs)

    def seed_user_subscription(self, uid: str, payload: dict) -> None:
        self.collection("users").document(uid).collection("subscription").document("current").set(
            payload
        )

    def seed_user_doc(self, uid: str, subcollection: str, doc_id: str, payload: dict) -> None:
        self.collection("users").document(uid).collection(subcollection).document(doc_id).set(
            payload
        )


def _sample_coach_payload(uid: str = "user-free") -> dict:
    return {
        "workspaceId": "ws-1",
        "prompt": "What tasks are overdue?",
        "todayIso": "2026-12-17",
        "userProfile": {"uid": uid, "displayName": "Asha"},
        "snapshot": {
            "tasks": [
                {
                    "id": "t1",
                    "title": "Submit project report",
                    "status": "todo",
                    "priority": "high",
                    "category": "Work",
                    "dueDate": "2026-12-15",
                }
            ],
            "goals": [],
            "habits": [],
            "focusSessions": [],
            "calendarEvents": [],
        },
    }


def _seed_rich_user(db: _FakeFirestore, uid: str) -> None:
    db.seed_user_doc(
        uid,
        "workspaces",
        "ws-work",
        {
            "id": "ws-work",
            "name": "Engineering Sprint",
            "kind": "custom",
            "status": "active",
            "selectedProfiles": ["developer"],
            "customCategories": ["Work", "Engineering"],
            "enabledModules": ["tasks", "goals", "focus", "ai-coach"],
        },
    )
    db.seed_user_doc(
        uid,
        "workspaces",
        "ws-study",
        {
            "id": "ws-study",
            "name": "Exam Prep",
            "kind": "custom",
            "status": "active",
            "selectedProfiles": ["student"],
            "customCategories": ["Study"],
            "enabledModules": ["tasks", "calendar"],
        },
    )
    db.seed_user_doc(
        uid,
        "workspace-items",
        "wi-1",
        {
            "workspaceId": "ws-study",
            "moduleId": "study-planner",
            "title": "Physics mock paper",
            "status": "active",
            "dueDate": "2026-12-18",
        },
    )
    # Timestamped historical tasks across multiple days
    db.seed_user_doc(
        uid,
        "tasks",
        "t-done-1",
        {
            "title": "Refactor auth module",
            "status": "completed",
            "priority": "high",
            "category": "Work",
            "dueDate": "2026-12-10",
            "createdAt": "2026-12-08T08:00:00+00:00",
            "completedAt": "2026-12-10T09:30:00+00:00",
        },
    )
    db.seed_user_doc(
        uid,
        "tasks",
        "t-done-2",
        {
            "title": "Write unit tests",
            "status": "completed",
            "priority": "medium",
            "category": "Work",
            "dueDate": "2026-12-12",
            "createdAt": "2026-12-11T08:00:00+00:00",
            "completedAt": "2026-12-12T10:15:00+00:00",
        },
    )
    db.seed_user_doc(
        uid,
        "tasks",
        "t-overdue-1",
        {
            "title": "Deploy staging fix",
            "status": "todo",
            "priority": "urgent",
            "category": "Work",
            "dueDate": "2026-12-14",
            "createdAt": "2026-12-05T08:00:00+00:00",
        },
    )
    db.seed_user_doc(
        uid,
        "tasks",
        "t-due-18-a",
        {
            "title": "Client architecture review",
            "status": "todo",
            "priority": "high",
            "category": "Work",
            "dueDate": "2026-12-18",
            "dueTime": "10:00",
            "createdAt": "2026-12-15T08:00:00+00:00",
        },
    )
    db.seed_user_doc(
        uid,
        "tasks",
        "t-due-18-b",
        {
            "title": "Database migration dry run",
            "status": "todo",
            "priority": "high",
            "category": "Work",
            "dueDate": "2026-12-18",
            "dueTime": "10:15",
            "createdAt": "2026-12-15T08:00:00+00:00",
        },
    )
    db.seed_user_doc(
        uid,
        "goals",
        "goal-1",
        {
            "title": "Ship MAX 2.0",
            "status": "in_progress",
            "priority": "high",
            "targetDate": "2026-12-25",
            "milestones": [
                {"id": "m1", "title": "Complete AI redesign", "completed": False},
                {"id": "m2", "title": "Verify test suite", "completed": False},
            ],
        },
    )
    db.seed_user_doc(
        uid,
        "focus-sessions",
        "fs-1",
        {
            "mode": "focus",
            "status": "completed",
            "completedDurationSeconds": 2700,
            "startedAtMs": 1797240600000,  # deterministic UTC timestamp
            "date": "2026-12-14",
            "taskTitle": "Refactor auth module",
        },
    )
    db.seed_user_doc(
        uid,
        "calendar-events",
        "ev-1",
        {
            "title": "Architecture Sync",
            "date": "2026-12-18",
            "endDate": "2026-12-18",
            "allDay": False,
            "startTime": "10:00",
            "endTime": "11:00",
        },
    )


class _FakeOllama:
    model = "qwen2.5:1.5b"

    def is_available(self) -> bool:
        return True

    def generate(self, prompt: str, **_kwargs: object) -> str:
        return "Grounded response citing Submit project report and Ship MAX 2.0."


class BasicAndAdvancedAiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.db = _FakeFirestore()
        self.current_uid = "user-free"
        app.dependency_overrides[require_firebase_claims] = lambda: {
            "uid": self.current_uid,
            "displayName": "Test User",
            "email": f"{self.current_uid}@example.com",
        }
        app.dependency_overrides[require_firebase_user] = lambda: self.current_uid
        self.client = TestClient(app)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()

    def test_daily_plan_prompt_classifies_as_productivity_recommendation(self) -> None:
        self.assertEqual(
            classify_intent("Generate a daily plan for today."),
            "productivity_recommendation",
        )
        self.assertEqual(
            classify_intent("Suggest my daily plan"),
            "productivity_recommendation",
        )

    def test_free_user_can_access_basic_ai_coach_questions_and_daily_plan(self) -> None:
        self.current_uid = "user-free"
        with (
            patch("services.premium_service._get_firestore_client", return_value=self.db),
            patch("recommendations.coach_engine.OllamaClient", return_value=_FakeOllama()),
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
            res_q = self.client.post("/ai-coach/analyze", json=_sample_coach_payload("user-free"))
            self.assertEqual(res_q.status_code, 200)
            body_q = res_q.json()
            self.assertEqual(body_q["status"], "ok")
            self.assertEqual(body_q["observed"]["overdueTasks"], 1)

            plan_payload = _sample_coach_payload("user-free")
            plan_payload["prompt"] = "Generate a daily plan for today."
            res_p = self.client.post("/ai-coach/analyze", json=plan_payload)
            self.assertEqual(res_p.status_code, 200)
            body_p = res_p.json()
            self.assertEqual(body_p["intent"], "productivity_recommendation")
            self.assertTrue(body_p["generatedWithAi"])

    def test_free_user_blocked_from_advanced_ai_even_with_forged_headers_or_body(self) -> None:
        self.current_uid = "user-free"
        # Seed ANOTHER user as active Premium to prove manipulation cannot borrow it
        self.db.seed_user_subscription("user-premium", {"plan": "premium", "status": "active"})

        with patch("services.premium_service._get_firestore_client", return_value=self.db):
            access = self.client.get("/advanced-ai/access")
            self.assertEqual(access.status_code, 200)
            self.assertFalse(access.json()["hasAccess"])
            self.assertEqual(access.json()["plan"], "free")

            forged = self.client.post(
                "/advanced-ai/analyze",
                headers={"X-Max-Premium": "true", "X-Plan": "premium"},
                json={
                    "workspaceId": "ws-work",
                    "todayIso": "2026-12-17",
                    "targetUid": "user-premium",
                    "isPremium": True,
                    "plan": "premium",
                },
            )
            self.assertEqual(forged.status_code, 403)
            self.assertEqual(forged.json()["detail"]["code"], "PREMIUM_REQUIRED")

            forged_strategy = self.client.post(
                "/advanced-ai/strategies/strat-1/status",
                json={"status": "applied", "todayIso": "2026-12-17"},
            )
            self.assertEqual(forged_strategy.status_code, 403)
            self.assertEqual(forged_strategy.json()["detail"]["code"], "PREMIUM_REQUIRED")

    def test_expired_premium_user_loses_advanced_ai_access(self) -> None:
        self.current_uid = "user-expired"
        self.db.seed_user_subscription("user-expired", {"plan": "premium", "status": "expired"})

        with patch("services.premium_service._get_firestore_client", return_value=self.db):
            access = self.client.get("/advanced-ai/access")
            self.assertEqual(access.status_code, 200)
            self.assertFalse(access.json()["hasAccess"])

            res = self.client.post(
                "/advanced-ai/analyze",
                json={"workspaceId": "ws-1", "todayIso": "2026-12-17"},
            )
            self.assertEqual(res.status_code, 403)
            self.assertEqual(res.json()["detail"]["code"], "PREMIUM_REQUIRED")

    def test_premium_user_cannot_access_another_users_data(self) -> None:
        self.current_uid = "user-premium"
        self.db.seed_user_subscription("user-premium", {"plan": "premium", "status": "active"})
        _seed_rich_user(self.db, "user-other")

        with patch("services.premium_service._get_firestore_client", return_value=self.db):
            res = self.client.post(
                "/advanced-ai/analyze",
                json={
                    "workspaceId": "ws-work",
                    "todayIso": "2026-12-17",
                    "targetUid": "user-other",
                },
            )
            self.assertEqual(res.status_code, 403)
            self.assertEqual(res.json()["detail"]["code"], "FORBIDDEN")

    def test_premium_user_gets_full_advanced_ai_and_strategy_tracking(self) -> None:
        self.current_uid = "user-premium"
        self.db.seed_user_subscription("user-premium", {"plan": "premium", "status": "active"})
        _seed_rich_user(self.db, "user-premium")

        with (
            patch("services.premium_service._get_firestore_client", return_value=self.db),
            patch("recommendations.advanced_engine.OllamaClient", return_value=_FakeOllama()),
            patch(
                "recommendations.advanced_engine.probe_ollama_status",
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
            access = self.client.get("/advanced-ai/access")
            self.assertEqual(access.status_code, 200)
            self.assertTrue(access.json()["hasAccess"])

            # Basic AI still succeeds for Premium user too
            basic_res = self.client.post("/ai-coach/analyze", json=_sample_coach_payload("user-premium"))
            self.assertEqual(basic_res.status_code, 200)

            adv_res = self.client.post(
                "/advanced-ai/analyze",
                json={
                    "workspaceId": "ws-work",
                    "todayIso": "2026-12-17",
                    "prompt": "Analyze cross-workspace conflicts and weekly strategy.",
                    "saveStrategySnapshot": True,
                },
            )
            self.assertEqual(adv_res.status_code, 200)
            data = adv_res.json()
            self.assertTrue(data["generatedWithAi"])
            self.assertTrue(data["deepIntelligence"]["sufficientData"])
            self.assertIsNotNone(data["deepIntelligence"]["mostProductiveWindow"])
            self.assertTrue(len(data["deepIntelligence"]["recurringProblems"]) >= 1)

            # Cross-workspace intelligence sees both workspaces and the 2026-12-18 conflict
            self.assertEqual(data["crossWorkspace"]["activeWorkspaceCount"], 2)
            self.assertTrue(data["crossWorkspace"]["sufficientMultiWorkspaceData"])
            self.assertTrue(
                any(c["date"] == "2026-12-18" for c in data["crossWorkspace"]["conflicts"])
            )

            # Intelligent planning includes 7 days + Ship MAX 2.0 goal breakdown
            self.assertEqual(len(data["intelligentPlanning"]["weeklyStrategy"]), 7)
            breakdown = data["intelligentPlanning"]["goalBreakdown"]
            self.assertEqual(breakdown["goalTitle"], "Ship MAX 2.0")
            self.assertTrue(len(breakdown["suggestedTasks"]) >= 1)

            # Predictive insights includes real overdue count and warnings
            self.assertEqual(data["predictiveInsights"]["overdueCount"], 1)
            self.assertTrue(len(data["predictiveInsights"]["warnings"]) >= 1)

            # Strategy persisted; simulate resolving the overdue task and check effectiveness
            recs = data["personalizedStrategy"]["currentRecommendations"]
            self.assertTrue(len(recs) >= 1)
            strat_id = recs[0]["id"]

            # Complete overdue task in Firestore so real improvement is measurable
            self.db.seed_user_doc(
                "user-premium",
                "tasks",
                "t-overdue-1",
                {
                    "title": "Deploy staging fix",
                    "status": "completed",
                    "priority": "urgent",
                    "category": "Work",
                    "dueDate": "2026-12-14",
                    "createdAt": "2026-12-05T08:00:00+00:00",
                    "completedAt": "2026-12-17T12:00:00+00:00",
                },
            )
            status_res = self.client.post(
                f"/advanced-ai/strategies/{strat_id}/status",
                json={"status": "evaluated", "todayIso": "2026-12-17"},
            )
            self.assertEqual(status_res.status_code, 200)
            ev = status_res.json()["strategy"]["evaluation"]
            self.assertEqual(ev["outcome"], "improved")
            self.assertIn("overdue 1 -> 0", ev["summary"])

    def test_sparse_user_gets_honest_insufficient_data_without_fabrication(self) -> None:
        self.current_uid = "user-empty-prem"
        self.db.seed_user_subscription("user-empty-prem", {"plan": "premium", "status": "active"})

        with (
            patch("services.premium_service._get_firestore_client", return_value=self.db),
            patch(
                "recommendations.advanced_engine.probe_ollama_status",
                return_value={
                    "available": False,
                    "ollamaBaseUrl": "http://localhost:11434",
                    "configuredModel": "qwen2.5:1.5b",
                    "installedModels": [],
                    "modelPresent": False,
                    "reason": "Ollama offline",
                },
            ),
        ):
            res = self.client.post(
                "/advanced-ai/analyze",
                json={"workspaceId": "ws-1", "todayIso": "2026-12-17"},
            )
            self.assertEqual(res.status_code, 200)
            data = res.json()
            self.assertFalse(data["generatedWithAi"])
            self.assertFalse(data["deepIntelligence"]["sufficientData"])
            self.assertIsNone(data["deepIntelligence"]["mostProductiveWindow"])
            self.assertEqual(data["predictiveInsights"]["workloadPressureLabel"], "insufficient_data")
            self.assertFalse(data["personalizedStrategy"]["sufficientHistory"])
