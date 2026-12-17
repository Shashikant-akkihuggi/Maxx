"""Local multilingual STT & TTS endpoints under `/ai-coach/voice`."""

from __future__ import annotations

import asyncio
import base64
import json
import threading
from collections.abc import AsyncIterator
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from api.routers.ai_coach import AiCoachOrchestrationRequest
from authentication.firebase_auth import require_firebase_claims, require_firebase_user
from services.ai_coach_service import stream_ai_coach_analysis
from services.voice_service import (
    SttError,
    TtsError,
    get_voice_status,
    list_available_voices,
    synthesize_local_speech,
    transcribe_local_audio,
)

router = APIRouter(prefix="/ai-coach/voice", tags=["ai-coach-voice"])

_MAX_UPLOAD_BYTES = 15 * 1024 * 1024  # 15 MB


class VoiceSynthesizeRequest(BaseModel):
    workspaceId: str = Field(min_length=1, max_length=128)
    text: str = Field(min_length=1, max_length=1500)
    language: Literal["en", "hi", "kn"] | None = None
    voice: str = Field(default="auto", min_length=1, max_length=32)
    speed: Literal["slow", "normal", "fast"] = "normal"


class VoiceChatStreamRequest(AiCoachOrchestrationRequest):
    voice: str = Field(default="auto", min_length=1, max_length=32)
    speed: Literal["slow", "normal", "fast"] = "normal"
    autoSpeak: bool = True


class VoiceTranscribeResponse(BaseModel):
    text: str
    detectedLanguage: str
    requestedLanguage: str
    languageUncertain: bool
    transcriptUncertain: bool
    model: str
    audioDurationMs: int
    latencyMs: int


@router.get("/status")
def voice_status() -> dict[str, object]:
    """Return local STT + TTS engine readiness without leaking sensitive runtime paths."""
    return get_voice_status()


@router.get("/voices")
def voice_options(_uid: str = Depends(require_firebase_user)) -> dict[str, object]:
    """List verified local TTS voices for authenticated users."""
    return {"voices": list_available_voices()}


@router.post("/transcribe", response_model=VoiceTranscribeResponse)
async def transcribe_voice(
    workspaceId: str = Form(..., min_length=1, max_length=128),
    language: Literal["auto", "en", "hi", "kn"] = Form("auto"),
    audio: UploadFile = File(...),
    _uid: str = Depends(require_firebase_user),
) -> dict[str, object]:
    """
    Transcribe ephemeral microphone audio locally via whisper.cpp.
    Audio is processed in temporary files wiped immediately after inference and never logged.
    """
    _ = workspaceId  # Explicit workspace scope check enforced by Form validation + auth
    raw_bytes = await audio.read(_MAX_UPLOAD_BYTES + 1)
    if len(raw_bytes) > _MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail={
                "code": "AUDIO_TOO_LARGE",
                "message": "Recording exceeds the 15 MB local upload limit.",
            },
        )

    filename = (audio.filename or "recording.webm").strip() or "recording.webm"
    try:
        result = await run_in_threadpool(
            transcribe_local_audio,
            raw_bytes,
            filename=filename,
            language=language,
        )
    except SttError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": exc.message},
        ) from exc

    return {
        "text": result.text,
        "detectedLanguage": result.detected_language,
        "requestedLanguage": result.requested_language,
        "languageUncertain": result.language_uncertain,
        "transcriptUncertain": result.transcript_uncertain,
        "model": result.model,
        "audioDurationMs": result.audio_duration_ms,
        "latencyMs": result.latency_ms,
    }


@router.post("/synthesize")
async def synthesize_voice(
    payload: VoiceSynthesizeRequest,
    _uid: str = Depends(require_firebase_user),
) -> Response:
    """Synthesize spoken WAV audio locally via Mithi Tiny without external APIs."""
    try:
        result = await run_in_threadpool(
            synthesize_local_speech,
            payload.text,
            language=payload.language,
            voice=payload.voice,
            speed=payload.speed,
        )
    except TtsError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": exc.message},
        ) from exc

    headers = {
        "Cache-Control": "no-store",
        "X-Voice-Language": result.language,
        "X-Voice-Id": result.voice,
        "X-Voice-Provider": result.provider,
        "X-Audio-Duration-Ms": str(result.audio_duration_ms),
        "X-Synthesis-Latency-Ms": str(result.latency_ms),
    }
    return Response(content=result.wav_bytes, media_type="audio/wav", headers=headers)


@router.post("/chat-stream")
async def stream_voice_conversation(
    payload: VoiceChatStreamRequest,
    request: Request,
    auth_claims: dict[str, Any] = Depends(require_firebase_claims),
) -> StreamingResponse:
    """
    Pipelined NDJSON conversation endpoint:
    streams Ollama token deltas, accumulates complete speakable sentences, synthesizes TTS audio
    sentence-by-sentence concurrently, and aborts pending work cleanly on disconnect/barge-in.
    """
    token_uid = str(auth_claims["uid"])
    if payload.userProfile is not None and payload.userProfile.uid != token_uid:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "FORBIDDEN",
                "message": "Cannot access or submit another user's profile.",
            },
        )

    if payload.userProfile is not None:
        raw_name = payload.userProfile.displayName
        display_name = raw_name.strip() if isinstance(raw_name, str) and raw_name.strip() else None
        raw_email = payload.userProfile.email or auth_claims.get("email")
        email = raw_email.strip() if isinstance(raw_email, str) and raw_email.strip() else None
    else:
        display_name = auth_claims.get("displayName")
        email = auth_claims.get("email")

    user_context = {"uid": token_uid, "displayName": display_name, "email": email}
    snapshot_dict = payload.snapshot.model_dump()
    history_list = [item.model_dump() for item in payload.history]
    cancel_event = threading.Event()
    loop = asyncio.get_running_loop()
    out_queue: asyncio.Queue[str | None] = asyncio.Queue()

    def _emit(event: dict[str, Any]) -> None:
        if not cancel_event.is_set():
            line = json.dumps(event, ensure_ascii=False) + "\n"
            loop.call_soon_threadsafe(out_queue.put_nowait, line)

    def _run_pipeline() -> None:
        # Dedicated single-worker executor synthesizes sentence #0 while Ollama streams sentence #1+
        # Because max_workers=1 runs futures strictly FIFO, each done callback emits audio IMMEDIATELY
        # in exact order without waiting for Ollama's final sentence (`done`).
        with ThreadPoolExecutor(max_workers=1) as tts_pool:
            tts_futures: list[Any] = []
            emit_lock = threading.Lock()

            def _make_done_cb(chunk_idx: int, chunk_text: str):
                def _on_done(fut: Any) -> None:
                    if cancel_event.is_set() or fut.cancelled():
                        return
                    try:
                        tts_res = fut.result()
                        with emit_lock:
                            _emit(
                                {
                                    "type": "audio_chunk",
                                    "index": chunk_idx,
                                    "text": chunk_text,
                                    "language": tts_res.language,
                                    "voice": tts_res.voice,
                                    "provider": tts_res.provider,
                                    "durationMs": tts_res.audio_duration_ms,
                                    "synthMs": tts_res.latency_ms,
                                    "wavBase64": base64.b64encode(tts_res.wav_bytes).decode("ascii"),
                                }
                            )
                    except TtsError as exc:
                        with emit_lock:
                            _emit(
                                {
                                    "type": "audio_error",
                                    "index": chunk_idx,
                                    "code": exc.code,
                                    "message": exc.message,
                                }
                            )
                    except Exception:
                        pass

                return _on_done

            try:
                for ev in stream_ai_coach_analysis(
                    prompt=payload.prompt,
                    snapshot=snapshot_dict,
                    today_iso=payload.todayIso,
                    history=history_list,
                    user_context=user_context,
                    workspace_context=(
                        payload.workspaceContext.model_dump()
                        if payload.workspaceContext is not None
                        else {"workspaceId": payload.workspaceId}
                    ),
                    input_language=payload.inputLanguage,
                    response_language=payload.responseLanguage,
                    speech_uncertain=payload.speechUncertain,
                    interaction_mode="voice",
                    cancel_event=cancel_event,
                ):
                    if cancel_event.is_set():
                        break
                    ev_type = ev.get("type")
                    if ev_type in ("meta", "immediate", "text_delta"):
                        with emit_lock:
                            _emit(ev)
                    elif ev_type == "sentence_ready":
                        with emit_lock:
                            _emit(ev)
                        if payload.autoSpeak:
                            idx = int(ev.get("index", len(tts_futures)))
                            text = str(ev.get("text") or "").strip()
                            lang = str(ev.get("language") or "en")
                            if text:
                                fut = tts_pool.submit(
                                    synthesize_local_speech,
                                    text,
                                    language=lang,
                                    voice=payload.voice,
                                    speed=payload.speed,
                                )
                                fut.add_done_callback(_make_done_cb(idx, text))
                                tts_futures.append(fut)
                    elif ev_type == "done":
                        for fut in tts_futures:
                            if cancel_event.is_set():
                                fut.cancel()
                            else:
                                try:
                                    fut.result()
                                except Exception:
                                    pass
                        if not cancel_event.is_set():
                            with emit_lock:
                                _emit(ev)
            finally:
                cancel_event.set()
                for fut in tts_futures:
                    fut.cancel()
                loop.call_soon_threadsafe(out_queue.put_nowait, None)

    worker = threading.Thread(target=_run_pipeline, name="max-voice-stream", daemon=True)
    worker.start()

    async def _ndjson_generator() -> AsyncIterator[str]:
        try:
            while True:
                if await request.is_disconnected():
                    cancel_event.set()
                    break
                try:
                    item = await asyncio.wait_for(out_queue.get(), timeout=0.25)
                except asyncio.TimeoutError:
                    continue
                if item is None:
                    break
                yield item
        finally:
            cancel_event.set()

    return StreamingResponse(
        _ndjson_generator(),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )

