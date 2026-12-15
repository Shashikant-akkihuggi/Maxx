"""End-to-end verification suite for MAX local multilingual voice + AI pipeline.

Run directly with backend venv python:
    d:\\sssss\\Maxx\\backend\\.venv\\Scripts\\python.exe -m unittest discover -s d:\\sssss\\Maxx\\backend\\tests -v
"""

from __future__ import annotations

import ctypes
import io
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import wave
from pathlib import Path

_REPO_ROOT = Path(__file__).resolve().parents[2]
_BACKEND_DIR = _REPO_ROOT / "backend"
_AI_ENGINE_DIR = _REPO_ROOT / "ai-engine"
for _p in (str(_BACKEND_DIR), str(_AI_ENGINE_DIR)):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from fastapi.testclient import TestClient  # noqa: E402

from analysis.action_planner import plan_workspace_action  # noqa: E402
from analysis.intent_classifier import classify_intent  # noqa: E402
from analysis.multilingual import normalize_multilingual_for_routing  # noqa: E402
from api.main import app  # noqa: E402
from authentication.firebase_auth import require_firebase_claims, require_firebase_user  # noqa: E402
from inference.ollama_client import OllamaClient  # noqa: E402
from recommendations.coach_engine import (  # noqa: E402
    generate_coach_response,
    stream_coach_response,
)
from voice import (  # noqa: E402
    format_for_conversational_speech,
    get_stt_engine,
    get_tts_registry,
    sanitize_text_for_speech,
    split_speakable_sentences,
)


def _make_silent_wav(duration_sec: float = 0.5, sample_rate: int = 16000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(b"\x00\x00" * int(duration_sec * sample_rate))
    return buf.getvalue()


def _sample_snapshot() -> dict:
    return {
        "tasks": [
            {
                "id": "t1",
                "title": "Finish Physics Assignment",
                "status": "todo",
                "priority": "high",
                "category": "Study",
                "dueDate": "2026-12-12",
            },
            {
                "id": "t2",
                "title": "Prepare Lab Notes",
                "status": "todo",
                "priority": "medium",
                "category": "Study",
                "dueDate": "2026-12-10",
            },
        ],
        "goals": [
            {
                "id": "g1",
                "title": "Learn Python",
                "status": "in_progress",
                "priority": "high",
                "progressPercent": 45,
                "targetDate": "2026-12-31",
            }
        ],
        "habits": [
            {
                "id": "h1",
                "title": "Morning Walk",
                "frequency": "daily",
                "status": "active",
                "completedToday": False,
                "currentStreak": 4,
                "bestStreak": 9,
            }
        ],
        "focusSessions": [],
        "calendarEvents": [],
    }


def _peak_rss_mb() -> float:
    if os.name == "nt":
        class PROCESS_MEMORY_COUNTERS(ctypes.Structure):
            _fields_ = [
                ("cb", ctypes.c_uint32),
                ("PageFaultCount", ctypes.c_uint32),
                ("PeakWorkingSetSize", ctypes.c_size_t),
                ("WorkingSetSize", ctypes.c_size_t),
                ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                ("PagefileUsage", ctypes.c_size_t),
                ("PeakPagefileUsage", ctypes.c_size_t),
            ]

        k32 = ctypes.windll.kernel32
        psapi = ctypes.windll.psapi
        k32.GetCurrentProcess.restype = ctypes.c_void_p
        psapi.GetProcessMemoryInfo.argtypes = [
            ctypes.c_void_p,
            ctypes.POINTER(PROCESS_MEMORY_COUNTERS),
            ctypes.c_uint32,
        ]
        counters = PROCESS_MEMORY_COUNTERS()
        counters.cb = ctypes.sizeof(PROCESS_MEMORY_COUNTERS)
        psapi.GetProcessMemoryInfo(k32.GetCurrentProcess(), ctypes.byref(counters), counters.cb)
        return round(counters.PeakWorkingSetSize / (1024 * 1024), 1)
    return 0.0


def _gpu_vram_used_mb() -> int | None:
    try:
        proc = subprocess.run(
            ["nvidia-smi", "--query-gpu=memory.used", "--format=csv,noheader,nounits"],
            capture_output=True,
            text=True,
            timeout=5.0,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            return int(proc.stdout.strip().splitlines()[0].strip())
    except Exception:
        pass
    return None


class MultilingualIntentAndActionTests(unittest.TestCase):
    def test_code_switched_intents(self) -> None:
        self.assertEqual(classify_intent("Nanna tasks organize maadu."), "productivity_recommendation")
        self.assertEqual(classify_intent("Mera schedule plan karo."), "productivity_recommendation")
        self.assertEqual(classify_intent("MAX, ivattu nanna pending tasks list maadu."), "workspace_data_question")
        self.assertEqual(classify_intent("ಕ್ಯಾಲೆಂಡರ್ ತೆರೆ"), "navigation_action")
        self.assertEqual(classify_intent("कैलेंडर खोलो"), "navigation_action")
        self.assertEqual(classify_intent("calendar open maadu"), "navigation_action")
        self.assertEqual(classify_intent("ನನ್ನ ಹೆಸರು ಏನು?"), "identity_question")
        self.assertEqual(classify_intent("मेरा नाम क्या है?"), "identity_question")

    def test_task_creation_multilingual_titles_and_dates(self) -> None:
        today = "2026-12-12"
        snap = _sample_snapshot()

        for phrase in (
            "Nanna ivattu Cycling task create maadu",
            "ಇವತ್ತಿಗೆ Cycling ಟಾಸ್ಕ್ ಸೇರಿಸು",
            "आज के लिए Cycling टास्क बनाओ",
        ):
            intent = classify_intent(phrase)
            self.assertEqual(intent, "task_action", msg=f"Failed intent for {phrase}")
            plan = plan_workspace_action(intent, phrase, snap, today)
            self.assertEqual(plan["status"], "action_ready", msg=f"Plan failed for {phrase}: {plan}")
            params = plan["plannedActions"][0]["params"]
            self.assertEqual(params["title"], "Cycling")
            self.assertEqual(params["dueDate"], today)

        dateless_plan = plan_workspace_action("task_action", "Nanna Cycling task create maadu", snap, today)
        self.assertEqual(dateless_plan["status"], "action_ready")
        self.assertEqual(dateless_plan["plannedActions"][0]["params"]["title"], "Cycling")
        self.assertIsNone(dateless_plan["plannedActions"][0]["params"]["dueDate"])

    def test_uncertain_speech_blocks_blind_mutation(self) -> None:
        snap = _sample_snapshot()
        res = generate_coach_response(
            user_prompt="Cycling ಟಾಸ್ಕ್ ಸೇರಿಸು",
            snapshot=snap,
            today_iso="2026-12-12",
            input_language="kn",
            response_language="kn",
            speech_uncertain=True,
        )
        self.assertEqual(res["status"], "needs_clarification")
        self.assertEqual(res["plannedActions"], [])
        self.assertEqual(res["responseLanguage"], "kn")

    def test_speech_markdown_sanitizer(self) -> None:
        raw = "### Daily Plan\n- **Cycling** — `due: 2026-12-12` ([open](https://example.com))"
        cleaned = sanitize_text_for_speech(raw)
        self.assertNotIn("**", cleaned)
        self.assertNotIn("`", cleaned)
        self.assertNotIn("https://", cleaned)
        self.assertIn("Cycling", cleaned)

    def test_conversational_speech_formatting_and_sentence_splitter(self) -> None:
        stiff = "Certainly! Your productivity metrics indicate that you have 3 pending tasks and 2 overdue tasks."
        natural = format_for_conversational_speech(stiff, lang="en")
        self.assertFalse(natural.lower().startswith("certainly"))
        self.assertIn("You have 3 pending tasks and 2 overdue tasks.", natural)

        streamed = "Finish v2.0 review with Dr. Rao by 2026-12-12 at 10.30 AM. Then start Focus mode"
        chunks, rem = split_speakable_sentences(streamed, flush=False)
        self.assertEqual(chunks, ["Finish v2.0 review with Dr. Rao by 2026-12-12 at 10.30 AM."])
        self.assertEqual(rem, "Then start Focus mode")
        tail_chunks, empty_rem = split_speakable_sentences(rem, flush=True)
        self.assertEqual(tail_chunks, ["Then start Focus mode"])
        self.assertEqual(empty_rem, "")

    def test_normalization_preserves_route_clarity(self) -> None:
        norm = normalize_multilingual_for_routing("MAX, ಇವತ್ತು ನನ್ನ ಪೆಂಡಿಂಗ್ ಟಾಸ್ಕ್ ಲಿಸ್ಟ್ ಮಾಡು")
        self.assertIn("today", norm)
        self.assertIn("pending", norm)
        self.assertIn("list", norm)


class VoiceApiSecurityAndValidationTests(unittest.TestCase):
    def tearDown(self) -> None:
        app.dependency_overrides.clear()

    def test_requires_firebase_auth_on_protected_voice_routes(self) -> None:
        client = TestClient(app)
        self.assertEqual(client.get("/ai-coach/voice/status").status_code, 200)
        self.assertEqual(client.get("/ai-coach/voice/voices").status_code, 401)
        self.assertEqual(
            client.post("/ai-coach/voice/synthesize", json={"workspaceId": "ws1", "text": "Hello"}).status_code,
            401,
        )
        self.assertEqual(
            client.post(
                "/ai-coach/voice/transcribe",
                data={"workspaceId": "ws1", "language": "auto"},
                files={"audio": ("test.wav", _make_silent_wav(), "audio/wav")},
            ).status_code,
            401,
        )

    def test_rejects_mismatched_user_profile_uid(self) -> None:
        app.dependency_overrides[require_firebase_claims] = lambda: {"uid": "user_A", "email": "a@example.com"}
        client = TestClient(app)
        resp = client.post(
            "/ai-coach/analyze",
            json={
                "workspaceId": "ws1",
                "prompt": "What is my name?",
                "todayIso": "2026-12-12",
                "userProfile": {"uid": "user_B", "displayName": "Other"},
                "history": [],
                "snapshot": _sample_snapshot(),
            },
        )
        self.assertEqual(resp.status_code, 403)

    def test_rejects_silent_and_corrupted_audio_without_leaving_temp_files(self) -> None:
        app.dependency_overrides[require_firebase_user] = lambda: "user_A"
        client = TestClient(app)
        tmp_root = Path(tempfile.gettempdir())
        before_dirs = {p.name for p in tmp_root.glob("max_stt_*")}

        silent_resp = client.post(
            "/ai-coach/voice/transcribe",
            data={"workspaceId": "ws1", "language": "auto"},
            files={"audio": ("silent.wav", _make_silent_wav(0.6), "audio/wav")},
        )
        self.assertEqual(silent_resp.status_code, 400)
        self.assertEqual(silent_resp.json()["detail"]["code"], "SILENT_AUDIO")

        bad_resp = client.post(
            "/ai-coach/voice/transcribe",
            data={"workspaceId": "ws1", "language": "en"},
            files={"audio": ("bad.wav", b"not-a-valid-audio-file", "audio/wav")},
        )
        self.assertEqual(bad_resp.status_code, 400)
        self.assertEqual(bad_resp.json()["detail"]["code"], "INVALID_AUDIO")

        after_dirs = {p.name for p in tmp_root.glob("max_stt_*")}
        self.assertEqual(after_dirs - before_dirs, set())


class RealLocalVoiceAndOllamaE2ETests(unittest.TestCase):
    def tearDown(self) -> None:
        app.dependency_overrides.clear()

    def test_live_tts_stt_ollama_multilingual_roundtrip_and_hardware_metrics(self) -> None:
        stt = get_stt_engine()
        tts = get_tts_registry()
        self.assertTrue(stt.status()["available"], f"STT unavailable: {stt.status()}")
        self.assertTrue(tts.status()["available"], f"TTS unavailable: {tts.status()}")

        app.dependency_overrides[require_firebase_user] = lambda: "user_test_uid"
        app.dependency_overrides[require_firebase_claims] = lambda: {
            "uid": "user_test_uid",
            "displayName": "Shashi Tester",
            "email": "tester@max.local",
        }
        client = TestClient(app)
        vram_before = _gpu_vram_used_mb()

        # 1. Verify voices list
        voices_resp = client.get("/ai-coach/voice/voices")
        self.assertEqual(voices_resp.status_code, 200)
        voice_ids = {v["id"] for v in voices_resp.json()["voices"]}
        self.assertTrue({"charvi", "satvik"}.issubset(voice_ids))

        # 2. Synthesize en / hi / kn and verify normal + fast speeds, then transcribe back through FastAPI!
        roundtrip_cases = [
            ("en", "charvi", "normal", "Open calendar"),
            ("hi", "satvik", "fast", "मेरा आज का शेड्यूल प्लान करो"),
            ("kn", "charvi", "slow", "ನನ್ನ ಇಂದಿನ ಕೆಲಸವನ್ನು ಪಟ್ಟಿ ಮಾಡು"),
        ]
        timings: list[dict] = []
        for lang, voice_id, speed, text in roundtrip_cases:
            t0 = time.perf_counter()
            tts_resp = client.post(
                "/ai-coach/voice/synthesize",
                json={"workspaceId": "ws1", "text": text, "language": lang, "voice": voice_id, "speed": speed},
            )
            tts_ms = int((time.perf_counter() - t0) * 1000)
            self.assertEqual(tts_resp.status_code, 200)
            self.assertEqual(tts_resp.headers["X-Voice-Language"], lang)
            wav_bytes = tts_resp.content
            self.assertGreater(len(wav_bytes), 4000)

            stt_resp = client.post(
                "/ai-coach/voice/transcribe",
                data={"workspaceId": "ws1", "language": lang},
                files={"audio": (f"{lang}.wav", wav_bytes, "audio/wav")},
            )
            self.assertEqual(stt_resp.status_code, 200, msg=stt_resp.text)
            stt_data = stt_resp.json()
            self.assertGreater(len(stt_data["text"]), 3)
            timings.append(
                {
                    "lang": lang,
                    "voice": voice_id,
                    "speed": speed,
                    "ttsMs": tts_ms,
                    "sttMs": stt_data["latencyMs"],
                    "transcript": stt_data["text"],
                }
            )

        # 3. Cross-language AI Coach flow via live Ollama (must be running locally)
        ollama = OllamaClient()
        self.assertTrue(ollama.is_available(), "Ollama must be running for live multilingual Coach E2E")
        cross_lang_results: list[dict] = []
        for prompt, in_lang, resp_lang, expected_substr in (
            ("What is my name?", "en", "en", "Shashi Tester"),
            ("ನನ್ನ ಹೆಸರು ಏನು?", "kn", "kn", "Shashi Tester"),
            ("मेरा नाम क्या है?", "hi", "hi", "Shashi Tester"),
            ("ಇವತ್ತಿನ ಬಾಕಿ ಕೆಲಸಗಳು ಯಾವುವು?", "kn", "en", "Finish Physics Assignment"),
            ("आज के पेंडिंग काम बताओ", "hi", "kn", "Finish Physics Assignment"),
            ("Nanna tasks organize maadu", "kn", "en", "Finish Physics Assignment"),
            ("Mera schedule plan karo", "hi", "hi", "Prepare Lab Notes"),
        ):
            resp = client.post(
                "/ai-coach/analyze",
                json={
                    "workspaceId": "ws1",
                    "prompt": prompt,
                    "todayIso": "2026-12-12",
                    "inputLanguage": in_lang,
                    "responseLanguage": resp_lang,
                    "userProfile": {"uid": "user_test_uid", "displayName": "Shashi Tester"},
                    "history": [],
                    "snapshot": _sample_snapshot(),
                },
            )
            self.assertEqual(resp.status_code, 200)
            body = resp.json()
            self.assertEqual(body["status"], "ok")
            self.assertEqual(body["responseLanguage"], resp_lang)
            self.assertIn(expected_substr, body["aiGuidance"], msg=f"Bad reply for {prompt}: {body}")
            cross_lang_results.append(
                {
                    "in": in_lang,
                    "out": resp_lang,
                    "intent": body["intent"],
                    "replySample": body["aiGuidance"][:100],
                }
            )

        vram_after = _gpu_vram_used_mb()
        print("\n=== VOICE & HARDWARE BENCHMARK METRICS ===")
        print(f"Peak Python RSS: {_peak_rss_mb()} MB | VRAM before/after: {vram_before}/{vram_after} MiB")
        for row in timings:
            print(f"TTS+STT {row}")
        for row in cross_lang_results:
            print(f"Coach {row}")

    def test_streaming_chat_first_audio_latency_and_cancellation(self) -> None:
        import base64

        tts = get_tts_registry()
        tts.warmup()
        self.assertTrue({"auto", "heart", "charvi", "satvik"}.issubset({v.id for v in tts.list_voices()}))

        # Verify Kannada automatic fallback even when user's selected voice is Kokoro English ("heart")
        kn_res = tts.synthesize("ನಿಮ್ಮಲ್ಲಿ ಎರಡು ಬಾಕಿ ಟಾಸ್ಕ್‌ಗಳಿವೆ.", language="kn", voice="heart", speed="normal")
        self.assertEqual(kn_res.provider, "mithi-tiny")
        self.assertEqual(kn_res.voice, "charvi")

        app.dependency_overrides[require_firebase_user] = lambda: "user_test_uid"
        app.dependency_overrides[require_firebase_claims] = lambda: {
            "uid": "user_test_uid",
            "displayName": "Shashi Tester",
            "email": "tester@max.local",
        }
        client = TestClient(app)

        # Measure true streaming first-audio latency with live Ollama + warm TTS
        t0 = time.perf_counter()
        first_chunk_ms = None
        done_ms = None
        chunks_seen = []
        done_metrics = {}
        final_text = ""

        with client.stream(
            "POST",
            "/ai-coach/voice/chat-stream",
            json={
                "workspaceId": "ws1",
                "prompt": "What should I prioritize today?",
                "todayIso": "2026-12-12",
                "inputLanguage": "en",
                "responseLanguage": "en",
                "interactionMode": "voice",
                "voice": "auto",
                "speed": "normal",
                "autoSpeak": True,
                "userProfile": {"uid": "user_test_uid", "displayName": "Shashi Tester"},
                "history": [],
                "snapshot": _sample_snapshot(),
            },
        ) as stream_resp:
            self.assertEqual(stream_resp.status_code, 200)
            for raw_line in stream_resp.iter_lines():
                if not raw_line:
                    continue
                ev = json.loads(raw_line)
                if ev["type"] == "audio_chunk":
                    if first_chunk_ms is None:
                        first_chunk_ms = int((time.perf_counter() - t0) * 1000)
                    wav = base64.b64decode(ev["wavBase64"])
                    self.assertTrue(wav.startswith(b"RIFF"))
                    chunks_seen.append((ev["index"], ev["provider"], ev["voice"], ev["synthMs"], ev["durationMs"], ev["text"]))
                elif ev["type"] == "done":
                    done_ms = int((time.perf_counter() - t0) * 1000)
                    done_metrics = ev.get("metrics") or {}
                    final_text = ev["payload"]["aiGuidance"]

        self.assertIsNotNone(first_chunk_ms)
        self.assertGreaterEqual(len(chunks_seen), 1)
        self.assertEqual([c[0] for c in chunks_seen], list(range(len(chunks_seen))))
        self.assertTrue(len(final_text.strip()) > 0)

        # Verify mid-stream cancellation stops Ollama immediately
        cancel_ev = threading.Event()
        events_before_cancel = []
        for ev in stream_coach_response(
            user_prompt="What should I prioritize today?",
            snapshot=_sample_snapshot(),
            today_iso="2026-12-12",
            input_language="en",
            response_language="en",
            interaction_mode="voice",
            cancel_event=cancel_ev,
        ):
            events_before_cancel.append(ev["type"])
            if ev["type"] == "text_delta":
                cancel_ev.set()
        self.assertIn("meta", events_before_cancel)
        self.assertNotIn("done", events_before_cancel)

        print("\n=== STREAMING PIPELINE BENCHMARK ===")
        print(f"Warm Voice First Audio Chunk Ready: {first_chunk_ms} ms (Done: {done_ms} ms) | Metrics: {done_metrics}")
        print(f"Streamed Chunks ({len(chunks_seen)}): {chunks_seen}")
        print(f"Voice Answer: {final_text}")


if __name__ == "__main__":
    unittest.main(verbosity=2)

