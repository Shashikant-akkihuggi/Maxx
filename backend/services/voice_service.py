"""Service adapter connecting FastAPI voice endpoints to local `ai-engine` voice modules."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

_AI_ENGINE_ROOT = Path(__file__).resolve().parents[2] / "ai-engine"
if str(_AI_ENGINE_ROOT) not in sys.path:
    sys.path.insert(0, str(_AI_ENGINE_ROOT))

from voice import (  # noqa: E402
    SttError,
    SttResult,
    TtsError,
    TtsResult,
    get_stt_engine,
    get_tts_registry,
)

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
    return get_tts_registry().warmup()


def get_voice_status() -> dict[str, Any]:
    return {
        "stt": get_stt_engine().status(),
        "tts": get_tts_registry().status(),
    }


def list_available_voices() -> list[dict[str, Any]]:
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
    return get_tts_registry().synthesize(
        text,
        language=language,
        voice=voice,
        speed=speed,  # type: ignore[arg-type]
    )

