"""MAX local AI engine CLI & internal ASGI service entrypoint.

Independent of the backend (mandatory rule 3): the engine only talks to Ollama
(default ``http://localhost:11434``) and never persists product data.

Exports:
- ``app``  — Dependency-free ASGI 3.0 HTTP service for Vercel Services (`main:app`).
- ``main`` — CLI readiness check (`uv run --project ai-engine python ai-engine/main.py`).
"""

from __future__ import annotations

import asyncio
import base64
from collections.abc import Awaitable, Callable
import json
from pathlib import Path
import sys
import threading
from typing import Any

_ENGINE_ROOT = Path(__file__).resolve().parent
if str(_ENGINE_ROOT) not in sys.path:
    sys.path.insert(0, str(_ENGINE_ROOT))

from inference.ollama_client import OllamaClient  # noqa: E402
from models.lifecycle import probe_ollama_status  # noqa: E402
from recommendations.coach_engine import (  # noqa: E402
    confirm_action_execution,
    generate_coach_response,
    stream_coach_response,
)

try:
    from analysis.advanced_analyzer import evaluate_strategy_effectiveness
    from analysis.productivity_analyzer import analyze_productivity_snapshot
    from recommendations.advanced_engine import generate_advanced_ai_report
except Exception:  # pragma: no cover - defensive
    evaluate_strategy_effectiveness = None  # type: ignore[assignment]
    analyze_productivity_snapshot = None  # type: ignore[assignment]
    generate_advanced_ai_report = None  # type: ignore[assignment]


async def _read_json_body(receive: Callable[[], Awaitable[dict[str, Any]]]) -> dict[str, Any]:
    chunks: list[bytes] = []
    while True:
        event = await receive()
        if event.get("type") == "http.request":
            body = event.get("body") or b""
            if body:
                chunks.append(body)
            if not event.get("more_body", False):
                break
        elif event.get("type") == "http.disconnect":
            break
    raw = b"".join(chunks).strip()
    if not raw:
        return {}
    parsed = json.loads(raw.decode("utf-8"))
    return parsed if isinstance(parsed, dict) else {}


async def _send_json(
    send: Callable[[dict[str, Any]], Awaitable[None]],
    status: int,
    payload: Any,
) -> None:
    raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    await send(
        {
            "type": "http.response.start",
            "status": status,
            "headers": [
                (b"content-type", b"application/json; charset=utf-8"),
                (b"content-length", str(len(raw)).encode("ascii")),
                (b"cache-control", b"no-store"),
            ],
        }
    )
    await send({"type": "http.response.body", "body": raw, "more_body": False})


def _handle_sync_route(method: str, path: str, body: dict[str, Any]) -> tuple[int, Any]:
    if method == "GET" and path == "/health":
        return 200, {"status": "ok", "engine": "max-ai-engine"}

    if method == "GET" and path == "/status":
        return 200, probe_ollama_status()

    if method == "POST" and path == "/coach/analyze":
        return 200, generate_coach_response(
            user_prompt=str(body.get("prompt") or ""),
            snapshot=dict(body.get("snapshot") or {}),
            today_iso=str(body.get("todayIso") or ""),
            history=list(body.get("history") or []),
            user_context=body.get("userContext"),
            workspace_context=body.get("workspaceContext"),
            input_language=body.get("inputLanguage"),
            response_language=body.get("responseLanguage"),
            speech_uncertain=bool(body.get("speechUncertain", False)),
            interaction_mode=str(body.get("interactionMode") or "text"),
        )

    if method == "POST" and path == "/coach/confirm":
        return 200, confirm_action_execution(
            user_prompt=str(body.get("prompt") or ""),
            executed_actions=list(body.get("executedActions") or []),
            today_iso=str(body.get("todayIso") or ""),
            input_language=body.get("inputLanguage"),
            response_language=body.get("responseLanguage"),
            interaction_mode=str(body.get("interactionMode") or "text"),
        )

    if method == "POST" and path == "/advanced/report":
        if generate_advanced_ai_report is None:
            return 503, {"code": "ADVANCED_AI_UNAVAILABLE", "message": "Advanced AI module unavailable."}
        return 200, generate_advanced_ai_report(
            snapshot=dict(body.get("snapshot") or {}),
            workspaces=list(body.get("workspaces") or []),
            workspace_items=list(body.get("workspaceItems") or []),
            habit_completions=list(body.get("habitCompletions") or []),
            strategy_history=list(body.get("strategyHistory") or []),
            today_iso=str(body.get("todayIso") or ""),
            now_iso=str(body.get("nowIso") or ""),
            user_prompt=body.get("userPrompt"),
            focus_goal_id=body.get("focusGoalId"),
            user_context=body.get("userContext"),
        )

    if method == "POST" and path == "/advanced/evaluate-strategy":
        if analyze_productivity_snapshot is None or evaluate_strategy_effectiveness is None:
            return 503, {"code": "ADVANCED_AI_UNAVAILABLE", "message": "Advanced AI module unavailable."}
        today_iso = str(body.get("todayIso") or "")
        observed = analyze_productivity_snapshot(dict(body.get("snapshot") or {}), today_iso)
        current_baseline = {
            "pendingTasks": int(observed.get("pendingTasks") or 0),
            "overdueTasks": int(observed.get("overdueTasks") or 0),
            "habitConsistencyPercent": int(observed.get("habitConsistencyPercent") or 0),
            "weeklyFocusMinutes": int(observed.get("weeklyFocusMinutes") or 0),
        }
        evaluation = evaluate_strategy_effectiveness(
            dict(body.get("record") or {}),
            current_baseline=current_baseline,
            now_iso=str(body.get("nowIso") or ""),
        )
        return 200, evaluation

    if method in ("GET", "POST") and path.startswith("/voice/"):
        try:
            from voice import SttError, TtsError, get_stt_engine, get_tts_registry
        except Exception as exc:
            return 503, {
                "code": "VOICE_RUNTIME_UNAVAILABLE",
                "message": f"Local voice runtime unavailable on this host ({type(exc).__name__}).",
            }

        if method == "GET" and path == "/voice/status":
            return 200, {
                "stt": get_stt_engine().status(),
                "tts": get_tts_registry().status(),
            }
        if method == "GET" and path == "/voice/voices":
            return 200, {
                "voices": [
                    {
                        "id": v.id,
                        "label": v.label,
                        "provider": v.provider,
                        "languages": list(v.languages),
                        "gender": v.gender,
                    }
                    for v in get_tts_registry().list_voices()
                ]
            }
        if method == "POST" and path == "/voice/transcribe":
            try:
                raw_bytes = base64.b64decode(str(body.get("audioBase64") or ""))
                result = get_stt_engine().transcribe_bytes(
                    raw_bytes,
                    filename=str(body.get("filename") or "recording.webm"),
                    language=body.get("language") or "auto",
                )
            except SttError as exc:
                return exc.status_code, {"code": exc.code, "message": exc.message}
            return 200, {
                "text": result.text,
                "detected_language": result.detected_language,
                "requested_language": result.requested_language,
                "language_uncertain": result.language_uncertain,
                "transcript_uncertain": result.transcript_uncertain,
                "model": result.model,
                "audio_duration_ms": result.audio_duration_ms,
                "latency_ms": result.latency_ms,
            }
        if method == "POST" and path == "/voice/synthesize":
            try:
                result = get_tts_registry().synthesize(
                    str(body.get("text") or ""),
                    language=body.get("language"),
                    voice=str(body.get("voice") or "charvi"),
                    speed=body.get("speed") or "normal",
                )
            except TtsError as exc:
                return exc.status_code, {"code": exc.code, "message": exc.message}
            return 200, {
                "wavBase64": base64.b64encode(result.wav_bytes).decode("ascii"),
                "language": result.language,
                "voice": result.voice,
                "speed": result.speed,
                "provider": result.provider,
                "sample_rate": result.sample_rate,
                "audio_duration_ms": result.audio_duration_ms,
                "latency_ms": result.latency_ms,
            }

    return 404, {"code": "NOT_FOUND", "message": f"Unknown ai-engine route: {method} {path}"}


async def app(
    scope: dict[str, Any],
    receive: Callable[[], Awaitable[dict[str, Any]]],
    send: Callable[[dict[str, Any]], Awaitable[None]],
) -> None:
    """Dependency-free ASGI 3.0 application for Vercel `ai-engine` service."""
    if scope.get("type") != "http":
        return

    method = str(scope.get("method") or "GET").upper()
    path = "/" + str(scope.get("path") or "/").lstrip("/")

    try:
        body = await _read_json_body(receive) if method in ("POST", "PUT", "PATCH") else {}
    except ValueError:
        await _send_json(send, 400, {"code": "INVALID_JSON", "message": "Malformed JSON body."})
        return

    if method == "POST" and path == "/coach/stream":
        await send(
            {
                "type": "http.response.start",
                "status": 200,
                "headers": [
                    (b"content-type", b"application/x-ndjson; charset=utf-8"),
                    (b"cache-control", b"no-store"),
                ],
            }
        )
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[bytes | None] = asyncio.Queue()
        cancel_event = threading.Event()

        def _produce() -> None:
            try:
                for ev in stream_coach_response(
                    user_prompt=str(body.get("prompt") or ""),
                    snapshot=dict(body.get("snapshot") or {}),
                    today_iso=str(body.get("todayIso") or ""),
                    history=list(body.get("history") or []),
                    user_context=body.get("userContext"),
                    workspace_context=body.get("workspaceContext"),
                    input_language=body.get("inputLanguage"),
                    response_language=body.get("responseLanguage"),
                    speech_uncertain=bool(body.get("speechUncertain", False)),
                    interaction_mode=str(body.get("interactionMode") or "voice"),
                    cancel_event=cancel_event,
                ):
                    if cancel_event.is_set():
                        break
                    line = (json.dumps(ev, ensure_ascii=False) + "\n").encode("utf-8")
                    loop.call_soon_threadsafe(queue.put_nowait, line)
            finally:
                loop.call_soon_threadsafe(queue.put_nowait, None)

        threading.Thread(target=_produce, name="ai-engine-stream", daemon=True).start()
        try:
            while True:
                chunk = await queue.get()
                if chunk is None:
                    break
                await send({"type": "http.response.body", "body": chunk, "more_body": True})
            await send({"type": "http.response.body", "body": b"", "more_body": False})
        finally:
            cancel_event.set()
        return

    status_code, response_payload = await asyncio.to_thread(_handle_sync_route, method, path, body)
    await _send_json(send, status_code, response_payload)


def main() -> int:
    """Smoke entrypoint: verify the wiring and report engine readiness."""
    client = OllamaClient()
    report = {
        "engine": "max-ai-engine",
        "ollama_base_url": client.base_url,
        "model": client.model,
        "ollama_available": client.is_available(),
    }
    print(json.dumps(report))
    return 0


if __name__ == "__main__":
    sys.exit(main())
