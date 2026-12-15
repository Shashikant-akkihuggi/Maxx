"""Modular local multilingual Text-to-Speech providers for MAX."""

from __future__ import annotations

import io
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

from .speech_formatter import format_for_conversational_speech
from .stt_engine import SttError, _resolve_ffmpeg_exe

VoiceOutputLang = Literal["en", "hi", "kn"]
VoiceSpeechSpeed = Literal["slow", "normal", "fast"]

SUPPORTED_TTS_LANGUAGES: tuple[str, ...] = ("en", "hi", "kn")
SUPPORTED_SPEECH_SPEEDS: tuple[str, ...] = ("slow", "normal", "fast")
DEFAULT_TTS_VOICE = "auto"

_SPEED_TEMPO_MAP: dict[str, float] = {
    "slow": 0.86,
    "normal": 1.0,
    "fast": 1.22,
}

_KOKORO_VOICES: dict[str, dict[str, Any]] = {
    "heart": {
        "kokoro_id": "af_heart",
        "label": "Heart (Natural English Female)",
        "gender": "female",
        "languages": ("en", "hi"),
    },
    "adam": {
        "kokoro_id": "am_adam",
        "label": "Adam (Natural English Male)",
        "gender": "male",
        "languages": ("en", "hi"),
    },
    "ananya": {
        "kokoro_id": "hf_alpha",
        "label": "Ananya (Natural Hindi Female)",
        "gender": "female",
        "languages": ("hi", "en"),
    },
    "kabir": {
        "kokoro_id": "hm_omega",
        "label": "Kabir (Natural Hindi Male)",
        "gender": "male",
        "languages": ("hi", "en"),
    },
}

_VOICE_LABELS: dict[str, dict[str, str]] = {
    "charvi": {
        "label": "Charvi (Mithi Kannada/Hindi/EN Female)",
        "gender": "female",
    },
    "satvik": {
        "label": "Satvik (Mithi Kannada/Hindi/EN Male)",
        "gender": "male",
    },
}


class TtsError(Exception):
    """Structured local TTS failure."""

    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


@dataclass(slots=True)
class TtsVoiceInfo:
    id: str
    label: str
    provider: str
    languages: tuple[str, ...]
    gender: str


@dataclass(slots=True)
class TtsResult:
    wav_bytes: bytes
    language: str
    voice: str
    speed: str
    provider: str
    sample_rate: int
    audio_duration_ms: int
    latency_ms: int


def sanitize_text_for_speech(text: str) -> str:
    """Strip Markdown and convert robotic formatting into crisp conversational speech."""
    return format_for_conversational_speech(text)


def _expand_contractions_for_espeak(text: str) -> str:
    """Expand brief English contractions only for Mithi Tiny fallback so words stay distinct."""
    repls = (
        (r"\bI'd\b", "I would"),
        (r"\byou'd\b", "you would"),
        (r"\bI've\b", "I have"),
        (r"\byou've\b", "you have"),
        (r"\bwe've\b", "we have"),
    )
    out = text
    for pat, rep in repls:
        out = re.sub(pat, rep, out, flags=re.IGNORECASE)
    return out


def _ensure_short_espeak_data_path() -> None:
    try:
        import espeakng_loader  # type: ignore
        from phonemizer.backend.espeak.wrapper import EspeakWrapper  # type: ignore

        data = espeakng_loader.get_data_path()
        if len(data) < 140:
            EspeakWrapper.set_data_path(data)
            return
        for base in (os.path.expanduser("~/.cache/mithi"), os.path.join(tempfile.gettempdir(), "mithi")):
            short = os.path.join(base, "espeak-ng-data")
            if len(short) >= 140:
                continue
            try:
                if not os.path.exists(os.path.join(short, "phontab")):
                    os.makedirs(base, exist_ok=True)
                    tmp = f"{short}.tmp{os.getpid()}"
                    shutil.copytree(data, tmp)
                    os.replace(tmp, short)
                EspeakWrapper.set_data_path(short)
                return
            except OSError:
                continue
    except Exception:
        pass


def _detect_speech_language(text: str, preferred_lang: str | None = None) -> VoiceOutputLang:
    if preferred_lang in SUPPORTED_TTS_LANGUAGES:
        # Respect explicit choice unless the text contains a different non-Latin script.
        kn_chars = sum(1 for ch in text if "\u0C80" <= ch <= "\u0CFF")
        hi_chars = sum(1 for ch in text if "\u0900" <= ch <= "\u097F")
        if kn_chars >= 2:
            return "kn"
        if hi_chars >= 2:
            return "hi"
        return preferred_lang  # type: ignore[return-value]

    kn_chars = sum(1 for ch in text if "\u0C80" <= ch <= "\u0CFF")
    hi_chars = sum(1 for ch in text if "\u0900" <= ch <= "\u097F")
    if kn_chars >= 2 and kn_chars >= hi_chars:
        return "kn"
    if hi_chars >= 2:
        return "hi"
    return "en"


def _apply_atempo_ffmpeg(wav_bytes: bytes, tempo: float) -> bytes:
    if abs(tempo - 1.0) < 0.01:
        return wav_bytes
    try:
        ffmpeg_exe = _resolve_ffmpeg_exe()
    except SttError:
        return wav_bytes

    with tempfile.TemporaryDirectory(prefix="max_tts_") as tmp_dir:
        tmp = Path(tmp_dir)
        in_wav = tmp / "in.wav"
        out_wav = tmp / "out.wav"
        in_wav.write_bytes(wav_bytes)
        proc = subprocess.run(
            [
                ffmpeg_exe,
                "-hide_banner",
                "-loglevel",
                "error",
                "-y",
                "-i",
                str(in_wav),
                "-filter:a",
                f"atempo={tempo:.2f}",
                "-c:a",
                "pcm_s16le",
                str(out_wav),
            ],
            capture_output=True,
            timeout=15.0,
            check=False,
        )
        if proc.returncode == 0 and out_wav.is_file():
            return out_wav.read_bytes()
    return wav_bytes


class TtsProvider(ABC):
    """Modular provider contract so languages can be served by dedicated local engines."""

    provider_id: str

    @abstractmethod
    def is_available(self) -> bool: ...

    @abstractmethod
    def supports_language(self, language: str) -> bool: ...

    @abstractmethod
    def list_voices(self) -> list[TtsVoiceInfo]: ...

    @abstractmethod
    def synthesize(
        self,
        text: str,
        *,
        language: VoiceOutputLang,
        voice: str,
        speed: VoiceSpeechSpeed,
    ) -> TtsResult: ...


class KokoroOnnxTtsProvider(TtsProvider):
    """Apache-2.0 / MIT quantized CPU ONNX TTS for natural conversational English and Hindi."""

    provider_id = "kokoro-onnx"
    _sample_rate = 24000

    def __init__(self, model_dir: Path | None = None, cpu_threads: int = 6) -> None:
        default_dir = Path(__file__).resolve().parents[2] / "backend" / ".voice_runtime" / "kokoro-onnx"
        self.model_dir = Path(os.getenv("MAX_KOKORO_DIR", "").strip() or model_dir or default_dir)
        self.cpu_threads = max(2, min(8, cpu_threads))
        self._lock = threading.Lock()
        self._engine: Any = None

    def _model_paths(self) -> tuple[Path, Path]:
        int8_path = self.model_dir / "kokoro-v1.0.int8.onnx"
        fp32_path = self.model_dir / "kokoro-v1.0.onnx"
        model_path = int8_path if int8_path.is_file() else fp32_path
        voices_path = self.model_dir / "voices-v1.0.bin"
        return model_path, voices_path

    def is_available(self) -> bool:
        model_path, voices_path = self._model_paths()
        if not model_path.is_file() or not voices_path.is_file():
            return False
        try:
            import kokoro_onnx  # noqa: F401
            import onnxruntime  # noqa: F401

            return True
        except Exception:
            return False

    def supports_language(self, language: str) -> bool:
        return language in ("en", "hi")

    def _ensure_loaded(self) -> Any:
        if self._engine is not None:
            return self._engine
        model_path, voices_path = self._model_paths()
        if not model_path.is_file() or not voices_path.is_file():
            raise TtsError(
                "TTS_MODEL_MISSING",
                "Local Kokoro ONNX voice files are not installed.",
                status_code=503,
            )
        try:
            import onnxruntime as ort  # type: ignore
            from kokoro_onnx import Kokoro  # type: ignore

            _ensure_short_espeak_data_path()
            opts = ort.SessionOptions()
            opts.intra_op_num_threads = self.cpu_threads
            opts.inter_op_num_threads = 1
            session = ort.InferenceSession(
                str(model_path),
                sess_options=opts,
                providers=["CPUExecutionProvider"],
            )
            instance = Kokoro.from_session(session, str(voices_path))
            self._engine = instance
            return instance
        except Exception as exc:
            raise TtsError(
                "TTS_INIT_FAILED",
                f"Failed to load local Kokoro ONNX engine: {exc}",
                status_code=503,
            ) from exc

    def list_voices(self) -> list[TtsVoiceInfo]:
        if not self.is_available():
            return []
        return [
            TtsVoiceInfo(
                id=vid,
                label=str(meta["label"]),
                provider=self.provider_id,
                languages=tuple(meta["languages"]),
                gender=str(meta["gender"]),
            )
            for vid, meta in _KOKORO_VOICES.items()
        ]

    def _resolve_kokoro_voice_and_lang(self, language: VoiceOutputLang, voice: str) -> tuple[str, str, str]:
        requested = voice if voice in _KOKORO_VOICES else ("ananya" if language == "hi" else "heart")
        meta = _KOKORO_VOICES[requested]
        gender = str(meta["gender"])
        if language == "hi":
            # Ensure Hindi uses Kokoro's native Hindi voice pack when English voice was chosen
            if requested in ("heart", "adam"):
                requested = "ananya" if gender == "female" else "kabir"
                meta = _KOKORO_VOICES[requested]
            return requested, str(meta["kokoro_id"]), "hi"
        # English defaults cleanly to natural American English voice embeddings
        if requested in ("ananya", "kabir"):
            requested = "heart" if gender == "female" else "adam"
            meta = _KOKORO_VOICES[requested]
        return requested, str(meta["kokoro_id"]), "en-us"

    def synthesize(
        self,
        text: str,
        *,
        language: VoiceOutputLang,
        voice: str,
        speed: VoiceSpeechSpeed,
    ) -> TtsResult:
        speakable = sanitize_text_for_speech(text)
        if not speakable:
            raise TtsError("EMPTY_TEXT", "Nothing speakable in the response.", status_code=400)
        if language not in ("en", "hi"):
            raise TtsError("UNSUPPORTED_LANGUAGE", f"Kokoro ONNX does not support language '{language}'.")
        if speed not in SUPPORTED_SPEECH_SPEEDS:
            raise TtsError("UNSUPPORTED_SPEED", f"Unsupported speech speed '{speed}'.")

        try:
            import soundfile as sf  # type: ignore
        except Exception as exc:
            raise TtsError("TTS_DEPENDENCY_MISSING", "soundfile package is missing.", status_code=503) from exc

        voice_id, kokoro_spk, kokoro_lang = self._resolve_kokoro_voice_and_lang(language, voice)
        tempo = _SPEED_TEMPO_MAP[speed]
        started_at = time.perf_counter()

        with self._lock:
            engine = self._ensure_loaded()
            samples, sample_rate = engine.create(
                speakable,
                voice=kokoro_spk,
                speed=tempo,
                lang=kokoro_lang,
            )

        buf = io.BytesIO()
        sf.write(buf, samples, int(sample_rate), format="WAV", subtype="PCM_16")
        wav_bytes = buf.getvalue()
        dur_ms = int((len(samples) / float(sample_rate)) * 1000)
        latency_ms = int((time.perf_counter() - started_at) * 1000)
        return TtsResult(
            wav_bytes=wav_bytes,
            language=language,
            voice=voice_id,
            speed=speed,
            provider=self.provider_id,
            sample_rate=int(sample_rate),
            audio_duration_ms=dur_ms,
            latency_ms=latency_ms,
        )


class MithiTinyTtsProvider(TtsProvider):
    """Apache-2.0 CPU-friendly multilingual TTS (en, hi, kn) using Oomni Mithi Tiny."""

    provider_id = "mithi-tiny"
    _sample_rate = 24000

    def __init__(self, model_dir: Path | None = None, cpu_threads: int = 4) -> None:
        default_dir = Path(__file__).resolve().parents[2] / "backend" / ".voice_runtime" / "mithi-tiny"
        self.model_dir = Path(os.getenv("MAX_MITHI_DIR", "").strip() or model_dir or default_dir)
        self.cpu_threads = max(2, min(6, cpu_threads))
        self._lock = threading.Lock()
        self._engine: Any = None
        self._voices: tuple[str, ...] = ("charvi", "satvik")

    def is_available(self) -> bool:
        return (self.model_dir / "run.py").is_file() and (
            (self.model_dir / "decoder.safetensors").is_file()
            or (self.model_dir / "model" / "decoder.safetensors").is_file()
        )

    def supports_language(self, language: str) -> bool:
        return language in SUPPORTED_TTS_LANGUAGES

    def _ensure_loaded(self) -> Any:
        if self._engine is not None:
            return self._engine
        if not self.is_available():
            raise TtsError(
                "TTS_MODEL_MISSING",
                "Local Mithi Tiny voice weights are not installed.",
                status_code=503,
            )
        try:
            import torch  # type: ignore

            torch.set_num_threads(self.cpu_threads)
            dir_str = str(self.model_dir)
            if dir_str not in sys.path:
                sys.path.insert(0, dir_str)
            import run as mithi_run  # type: ignore

            # Wrap Mithi's G2P initializer so App Control / sandbox blocks on spacy/thinc
            # fall back cleanly to pure local espeak-ng English G2P.
            try:
                import mithi_tts.frontend as fe  # type: ignore

                orig_init_g2p = fe._init_g2p

                def _safe_init_g2p(g2p_lang: str) -> None:
                    try:
                        orig_init_g2p(g2p_lang)
                    except ImportError:
                        from misaki import espeak  # type: ignore

                        fe._short_espeak_path()
                        if g2p_lang not in fe.LANGS:
                            raise
                        if g2p_lang != "en":
                            fe._g2p[g2p_lang] = espeak.EspeakG2P(language=g2p_lang)
                        fe._g2p["en"] = espeak.EspeakG2P(language="en-us")

                fe._init_g2p = _safe_init_g2p
            except Exception:
                pass

            instance = mithi_run.Mithi(model_dir=dir_str, device="cpu")
            self._voices = tuple(str(v) for v in getattr(instance, "voices", ("charvi", "satvik")))
            self._engine = instance
            return instance
        except Exception as exc:
            raise TtsError(
                "TTS_INIT_FAILED",
                f"Failed to load local Mithi Tiny TTS engine: {exc}",
                status_code=503,
            ) from exc

    def list_voices(self) -> list[TtsVoiceInfo]:
        if not self.is_available():
            return []
        result: list[TtsVoiceInfo] = []
        for voice_id in self._voices:
            meta = _VOICE_LABELS.get(voice_id, {"label": voice_id.title(), "gender": "neutral"})
            result.append(
                TtsVoiceInfo(
                    id=voice_id,
                    label=meta["label"],
                    provider=self.provider_id,
                    languages=SUPPORTED_TTS_LANGUAGES,
                    gender=meta["gender"],
                )
            )
        return result

    def synthesize(
        self,
        text: str,
        *,
        language: VoiceOutputLang,
        voice: str,
        speed: VoiceSpeechSpeed,
    ) -> TtsResult:
        speakable = sanitize_text_for_speech(text)
        if not speakable:
            raise TtsError("EMPTY_TEXT", "Nothing speakable in the response.", status_code=400)
        if language not in SUPPORTED_TTS_LANGUAGES:
            raise TtsError("UNSUPPORTED_LANGUAGE", f"Unsupported TTS language '{language}'.")
        if speed not in SUPPORTED_SPEECH_SPEEDS:
            raise TtsError("UNSUPPORTED_SPEED", f"Unsupported speech speed '{speed}'.")

        selected_voice = voice if voice in self._voices else "charvi"
        synth_text = _expand_contractions_for_espeak(speakable) if language == "en" else speakable

        started_at = time.perf_counter()
        try:
            import soundfile as sf  # type: ignore
        except Exception as exc:
            raise TtsError(
                "TTS_DEPENDENCY_MISSING",
                "soundfile package is missing from the local environment.",
                status_code=503,
            ) from exc

        with self._lock:
            engine = self._ensure_loaded()
            if selected_voice not in engine.voices:
                selected_voice = str(engine.voices[0])
            audio = engine.synthesize(synth_text, lang=language, voice=selected_voice)

        buf = io.BytesIO()
        sf.write(buf, audio, self._sample_rate, format="WAV", subtype="PCM_16")
        wav_bytes = buf.getvalue()
        tempo = _SPEED_TEMPO_MAP[speed]
        if abs(tempo - 1.0) >= 0.01:
            wav_bytes = _apply_atempo_ffmpeg(wav_bytes, tempo)

        raw_duration_ms = int((len(audio) / float(self._sample_rate) / tempo) * 1000)
        latency_ms = int((time.perf_counter() - started_at) * 1000)
        return TtsResult(
            wav_bytes=wav_bytes,
            language=language,
            voice=selected_voice,
            speed=speed,
            provider=self.provider_id,
            sample_rate=self._sample_rate,
            audio_duration_ms=raw_duration_ms,
            latency_ms=latency_ms,
        )


class TtsRegistry:
    """Routes each language and voice selection cleanly to the best local TTS provider."""

    def __init__(self, providers: list[TtsProvider] | None = None) -> None:
        self.providers = providers or [KokoroOnnxTtsProvider(), MithiTinyTtsProvider()]

    def warmup(self) -> list[str]:
        """Pre-load available local TTS weights into RAM so first voice turn has zero cold load."""
        loaded: list[str] = []
        for provider in self.providers:
            if not provider.is_available():
                continue
            ensure_fn = getattr(provider, "_ensure_loaded", None)
            lock = getattr(provider, "_lock", None)
            try:
                if callable(ensure_fn):
                    if lock is not None:
                        with lock:
                            ensure_fn()
                    else:
                        ensure_fn()
                    loaded.append(provider.provider_id)
            except Exception:
                continue
        return loaded

    def list_voices(self) -> list[TtsVoiceInfo]:
        voices: list[TtsVoiceInfo] = []
        available = [p for p in self.providers if p.is_available()]
        if available:
            voices.append(
                TtsVoiceInfo(
                    id="auto",
                    label="Auto (Best Natural Voice per Language)",
                    provider=",".join(p.provider_id for p in available),
                    languages=SUPPORTED_TTS_LANGUAGES,
                    gender="female",
                )
            )
        seen: set[str] = {"auto"}
        for provider in available:
            for item in provider.list_voices():
                if item.id not in seen:
                    voices.append(item)
                    seen.add(item.id)
        return voices

    def status(self) -> dict[str, Any]:
        available_providers = [p.provider_id for p in self.providers if p.is_available()]
        return {
            "available": len(available_providers) > 0,
            "providers": available_providers,
            "supportedLanguages": list(SUPPORTED_TTS_LANGUAGES),
            "voices": [
                {
                    "id": v.id,
                    "label": v.label,
                    "provider": v.provider,
                    "languages": list(v.languages),
                    "gender": v.gender,
                }
                for v in self.list_voices()
            ],
        }

    def _pick_provider_and_voice(self, target_lang: VoiceOutputLang, voice: str) -> tuple[TtsProvider, str]:
        available = [p for p in self.providers if p.is_available()]
        kokoro = next((p for p in available if p.provider_id == "kokoro-onnx"), None)
        mithi = next((p for p in available if p.provider_id == "mithi-tiny"), None)

        req_voice = (voice or "auto").strip().lower()
        # 1. Explicit Mithi voices preserve direct charvi/satvik routing
        if req_voice in ("charvi", "satvik") and mithi and mithi.supports_language(target_lang):
            return mithi, req_voice

        # 2. Explicit Kokoro voices handle en/hi directly and fall back gender-matched to Mithi for Kannada
        if req_voice in _KOKORO_VOICES:
            if kokoro and kokoro.supports_language(target_lang):
                return kokoro, req_voice
            if mithi and mithi.supports_language(target_lang):
                gender = _KOKORO_VOICES[req_voice]["gender"]
                return mithi, "satvik" if gender == "male" else "charvi"

        # 3. Auto selection: Kokoro ONNX for natural English & crisp Hindi; Mithi Tiny for Kannada
        if target_lang in ("en", "hi") and kokoro:
            return kokoro, ("ananya" if target_lang == "hi" else "heart")
        if mithi and mithi.supports_language(target_lang):
            return mithi, "charvi"

        for provider in available:
            if provider.supports_language(target_lang):
                return provider, req_voice
        raise TtsError(
            "NO_TTS_PROVIDER",
            f"No local TTS engine is available for language '{target_lang}'.",
            status_code=503,
        )

    def synthesize(
        self,
        text: str,
        *,
        language: str | None = None,
        voice: str = DEFAULT_TTS_VOICE,
        speed: VoiceSpeechSpeed = "normal",
    ) -> TtsResult:
        speakable = sanitize_text_for_speech(text)
        if not speakable:
            raise TtsError("EMPTY_TEXT", "Nothing speakable in the response.", status_code=400)
        target_lang = _detect_speech_language(speakable, language)
        provider, resolved_voice = self._pick_provider_and_voice(target_lang, voice)
        return provider.synthesize(
            speakable,
            language=target_lang,
            voice=resolved_voice,
            speed=speed,
        )


_TTS_SINGLETON: TtsRegistry | None = None


def get_tts_registry() -> TtsRegistry:
    global _TTS_SINGLETON
    if _TTS_SINGLETON is None:
        _TTS_SINGLETON = TtsRegistry()
    return _TTS_SINGLETON

