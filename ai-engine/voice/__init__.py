"""Local speech-to-text, conversational speech formatting, and multilingual TTS for MAX."""

from .speech_formatter import format_for_conversational_speech, split_speakable_sentences
from .stt_engine import (
    DEFAULT_WHISPER_MODEL,
    SUPPORTED_STT_LANGUAGES,
    SttError,
    SttResult,
    WhisperCppSttEngine,
    get_stt_engine,
)
from .tts_engine import (
    DEFAULT_TTS_VOICE,
    SUPPORTED_SPEECH_SPEEDS,
    SUPPORTED_TTS_LANGUAGES,
    KokoroOnnxTtsProvider,
    MithiTinyTtsProvider,
    TtsError,
    TtsProvider,
    TtsRegistry,
    TtsResult,
    TtsVoiceInfo,
    get_tts_registry,
    sanitize_text_for_speech,
)

__all__ = [
    "DEFAULT_WHISPER_MODEL",
    "DEFAULT_TTS_VOICE",
    "KokoroOnnxTtsProvider",
    "SUPPORTED_SPEECH_SPEEDS",
    "SUPPORTED_STT_LANGUAGES",
    "SUPPORTED_TTS_LANGUAGES",
    "MithiTinyTtsProvider",
    "SttError",
    "SttResult",
    "TtsError",
    "TtsProvider",
    "TtsRegistry",
    "TtsResult",
    "TtsVoiceInfo",
    "WhisperCppSttEngine",
    "format_for_conversational_speech",
    "get_stt_engine",
    "get_tts_registry",
    "sanitize_text_for_speech",
    "split_speakable_sentences",
]
