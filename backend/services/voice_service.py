"""Service adapter connecting FastAPI voice endpoints to `ai-engine` voice modules or Vercel binding."""

from __future__ import annotations

import base64
from dataclasses import dataclass
from pathlib import Path
import sys
from typing import Any

from services import ai_engine_client

_AI_ENGINE_ROOT = Path(__file__).resolve().parents[2] / "ai-engine"
if _AI_ENGINE_ROOT.is_dir() and str(_AI_ENGINE_ROOT) not in sys.path:
    sys.path.insert(0, str(_AI_ENGINE_ROOT))

try:
    from voice import (
        SttError,
        SttResult,
        TtsError,
        TtsResult,
        get_stt_engine,
        get_tts_registry,
    )
except ImportError:
    get_stt_engine = None  # type: ignore[assignment]
    get_tts_registry = None  # type: ignore[assignment]

    class SttError(Exception):  # type: ignore[no-redef]
        """Structured speech-to-text failure."""

        def __init__(self, code: str, message: str, status_code: int = 400) -> None:
            super().__init__(message)
            self.code = code
            self.message = message
            self.status_code = status_code

    class TtsError(Exception):  # type: ignore[no-redef]
        """Structured text-to-speech failure."""

        def __init__(self, code: str, message: str, status_code: int = 400) -> None:
            super().__init__(message)
            self.code = code
            self.message = message
            self.status_code = status_code

    @dataclass(slots=True)
    class SttResult:  # type: ignore[no-redef]
        text: str
        detected_language: str
        requested_language: str
        language_uncertain: bool
        transcript_uncertain: bool
        model: str
        audio_duration_ms: int
        latency_ms: int

    @dataclass(slots=True)
    class TtsResult:  # type: ignore[no-redef]
        wav_bytes: bytes
        language: str
        voice: str
        speed: str
        provider: str
        sample_rate: int
        audio_duration_ms: int
        latency_ms: int


__all__ = [
    "SttError",
    "SttResult",
    "TtsError",
    "TtsResult",
    "get_voice_status",
    "list_available_voices",
    "synthesize_local_speech",
    "transcribe_local_audio",
    "warmup_local_tts",
]


def warmup_local_tts() -> list[str]:
    if get_tts_registry is None:
        return []
    return get_tts_registry().warmup()


def get_voice_status() -> dict[str, Any]:
    if ai_engine_client.get_ai_engine_url():
        try:
            return dict(ai_engine_client.request_json("GET", "/voice/status", timeout=8.0))
        except ai_engine_client.AiEngineHttpError as exc:
            return {
                "stt": {"available": False, "reason": exc.message},
                "tts": {"available": False, "reason": exc.message},
            }
    if get_stt_engine is None or get_tts_registry is None:
        return {
            "stt": {"available": False, "reason": "Voice runtime is unavailable on this host."},
            "tts": {"available": False, "reason": "Voice runtime is unavailable on this host."},
        }
    return {
        "stt": get_stt_engine().status(),
        "tts": get_tts_registry().status(),
    }


def list_available_voices() -> list[dict[str, Any]]:
    if ai_engine_client.get_ai_engine_url():
        try:
            data = ai_engine_client.request_json("GET", "/voice/voices", timeout=8.0)
            return list(data.get("voices") or [])
        except ai_engine_client.AiEngineHttpError:
            return []
    if get_tts_registry is None:
        return []
    return [
        {
            "id": v.id,
            "label": v.label,
            "provider": v.provider,
            "languages": list(v.languages),
            "gender": v.gender,
        }
        for v in get_tts_registry().list_voices()
    ]


def transcribe_local_audio(
    audio_bytes: bytes,
    *,
    filename: str = "recording.webm",
    language: str = "auto",
) -> SttResult:
    if ai_engine_client.get_ai_engine_url():
        try:
            data = ai_engine_client.request_json(
                "POST",
                "/voice/transcribe",
                {
                    "audioBase64": base64.b64encode(audio_bytes).decode("ascii"),
                    "filename": filename,
                    "language": language,
                },
                timeout=90.0,
            )
            return SttResult(
                text=str(data.get("text") or ""),
                detected_language=str(data.get("detected_language") or "en"),
                requested_language=str(data.get("requested_language") or language),
                language_uncertain=bool(data.get("language_uncertain", False)),
                transcript_uncertain=bool(data.get("transcript_uncertain", False)),
                model=str(data.get("model") or ""),
                audio_duration_ms=int(data.get("audio_duration_ms") or 0),
                latency_ms=int(data.get("latency_ms") or 0),
            )
        except ai_engine_client.AiEngineHttpError as exc:
            raise SttError(exc.code, exc.message, status_code=exc.status_code) from exc

    if get_stt_engine is None:
        raise SttError("STT_UNAVAILABLE", "Local STT runtime is unavailable on this host.", status_code=503)
    return get_stt_engine().transcribe_bytes(
        audio_bytes,
        filename=filename,
        language=language,  # type: ignore[arg-type]
    )


def synthesize_local_speech(
    text: str,
    *,
    language: str | None = None,
    voice: str = "charvi",
    speed: str = "normal",
) -> TtsResult:
    if ai_engine_client.get_ai_engine_url():
        try:
            data = ai_engine_client.request_json(
                "POST",
                "/voice/synthesize",
                {
                    "text": text,
                    "language": language,
                    "voice": voice,
                    "speed": speed,
                },
                timeout=90.0,
            )
            return TtsResult(
                wav_bytes=base64.b64decode(str(data.get("wavBase64") or "")),
                language=str(data.get("language") or "en"),
                voice=str(data.get("voice") or voice),
                speed=str(data.get("speed") or speed),
                provider=str(data.get("provider") or "ai-engine"),
                sample_rate=int(data.get("sample_rate") or 24000),
                audio_duration_ms=int(data.get("audio_duration_ms") or 0),
                latency_ms=int(data.get("latency_ms") or 0),
            )
        except ai_engine_client.AiEngineHttpError as exc:
            raise TtsError(exc.code, exc.message, status_code=exc.status_code) from exc

    if get_tts_registry is None:
        raise TtsError("TTS_UNAVAILABLE", "Local TTS runtime is unavailable on this host.", status_code=503)
    return get_tts_registry().synthesize(
        text,
        language=language,
        voice=voice,
        speed=speed,  # type: ignore[arg-type]
    )
