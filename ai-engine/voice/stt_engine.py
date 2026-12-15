"""Local Speech-to-Text powered by whisper.cpp with FFmpeg normalization."""

from __future__ import annotations

import json
import math
import os
import re
import shutil
import struct
import subprocess
import tempfile
import time
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

VoiceInputLang = Literal["auto", "en", "hi", "kn"]

SUPPORTED_STT_LANGUAGES: tuple[str, ...] = ("en", "hi", "kn")
DEFAULT_WHISPER_MODEL = "small-q5_1"
_MAX_AUDIO_BYTES = 15 * 1024 * 1024  # 15 MB upload cap
_MIN_AUDIO_SECONDS = 0.15
_MIN_PCM_RMS = 55.0

_NOISE_ONLY_RE = re.compile(
    r"^(?:\[.*?\]|\(.*?\)|\.+|\s+|thank you\.?|you\.?|bye\.?)$",
    re.IGNORECASE,
)

_MODEL_FILENAMES = {
    "tiny-q5_1": "ggml-tiny-q5_1.bin",
    "base-q5_1": "ggml-base-q5_1.bin",
    "small-q5_1": "ggml-small-q5_1.bin",
}


class SttError(Exception):
    """Structured local speech-to-text failure."""

    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


@dataclass(slots=True)
class SttResult:
    text: str
    detected_language: str
    requested_language: str
    language_uncertain: bool
    transcript_uncertain: bool
    model: str
    audio_duration_ms: int
    latency_ms: int


def _repo_root() -> Path:
    return Path(__file__).resolve().parents[2]


def _default_runtime_dir() -> Path:
    return _repo_root() / "backend" / ".voice_runtime" / "whisper"


def _resolve_whisper_cli() -> Path:
    env_cli = os.getenv("MAX_WHISPER_CLI_PATH", "").strip()
    if env_cli:
        return Path(env_cli)
    exe_name = "whisper-cli.exe" if os.name == "nt" else "whisper-cli"
    return _default_runtime_dir() / exe_name


def _resolve_whisper_model(model_override: str | None = None) -> tuple[str, Path]:
    requested = (model_override or os.getenv("MAX_WHISPER_MODEL", DEFAULT_WHISPER_MODEL)).strip()
    if requested in _MODEL_FILENAMES:
        return requested, _default_runtime_dir() / "models" / _MODEL_FILENAMES[requested]
    candidate = Path(requested)
    if candidate.is_file():
        return candidate.stem, candidate
    return requested, _default_runtime_dir() / "models" / f"ggml-{requested}.bin"


def _resolve_ffmpeg_exe() -> str:
    env_ffmpeg = os.getenv("MAX_FFMPEG_PATH", "").strip()
    if env_ffmpeg:
        return env_ffmpeg
    try:
        import imageio_ffmpeg  # type: ignore

        return str(imageio_ffmpeg.get_ffmpeg_exe())
    except Exception:
        pass

    path_ffmpeg = shutil.which("ffmpeg")
    if path_ffmpeg:
        return path_ffmpeg

    venv_binaries = _repo_root() / "backend" / ".venv" / "Lib" / "site-packages" / "imageio_ffmpeg" / "binaries"
    if venv_binaries.is_dir():
        for exe in sorted(venv_binaries.glob("ffmpeg-*.exe")):
            if exe.is_file():
                return str(exe)

    raise SttError(
        "FFMPEG_UNAVAILABLE",
        "Local FFmpeg binary is not installed in the backend Python environment.",
        status_code=503,
    )


def _infer_script_language(text: str) -> str | None:
    kn_chars = sum(1 for ch in text if "\u0C80" <= ch <= "\u0CFF")
    hi_chars = sum(1 for ch in text if "\u0900" <= ch <= "\u097F")
    latin_chars = sum(1 for ch in text if "a" <= ch.lower() <= "z")
    total = kn_chars + hi_chars + latin_chars
    if total == 0:
        return None
    if kn_chars >= 2 and kn_chars >= hi_chars:
        return "kn"
    if hi_chars >= 2 and hi_chars > kn_chars:
        return "hi"
    if latin_chars > 0 and kn_chars == 0 and hi_chars == 0:
        return "en"
    return None


def _is_native_16k_mono_pcm16_wav(audio_bytes: bytes) -> bool:
    """Fast-path check so browser 16 kHz mono PCM16 WAV uploads skip redundant FFmpeg conversion."""
    if len(audio_bytes) < 44 or audio_bytes[:4] != b"RIFF" or audio_bytes[8:12] != b"WAVE":
        return False
    try:
        import io

        with wave.open(io.BytesIO(audio_bytes), "rb") as wf:
            return (
                wf.getnchannels() == 1
                and wf.getframerate() == 16000
                and wf.getsampwidth() == 2
                and wf.getnframes() > 0
            )
    except Exception:
        return False


def _wav_duration_and_rms(wav_path: Path) -> tuple[float, float]:
    try:
        with wave.open(str(wav_path), "rb") as wf:
            frames = wf.getnframes()
            rate = wf.getframerate() or 16000
            channels = wf.getnchannels() or 1
            sampwidth = wf.getsampwidth()
            if frames <= 0 or sampwidth != 2:
                return 0.0, 0.0
            raw = wf.readframes(frames)
    except wave.Error as exc:
        raise SttError("INVALID_AUDIO", "Audio stream could not be decoded as PCM WAV.") from exc

    duration_sec = frames / float(rate)
    sample_count = len(raw) // 2
    if sample_count == 0:
        return duration_sec, 0.0
    step = max(1, channels)
    samples = struct.unpack(f"<{sample_count}h", raw)
    total_sq = 0.0
    used = 0
    for idx in range(0, len(samples), step):
        val = float(samples[idx])
        total_sq += val * val
        used += 1
    rms = math.sqrt(total_sq / max(1, used))
    return duration_sec, rms


class WhisperCppSttEngine:
    """Thread-safe subprocess wrapper around local whisper-cli.exe."""

    def __init__(
        self,
        cli_path: Path | None = None,
        model_name: str | None = None,
        threads: int | None = None,
        timeout_seconds: float = 35.0,
    ) -> None:
        self.cli_path = cli_path or _resolve_whisper_cli()
        resolved_name, resolved_path = _resolve_whisper_model(model_name)
        self.model_name = resolved_name
        self.model_path = resolved_path
        cpu_count = os.cpu_count() or 8
        self.threads = threads or min(8, max(2, cpu_count - 4 if cpu_count > 6 else cpu_count))
        self.timeout_seconds = timeout_seconds

    def status(self) -> dict[str, Any]:
        ffmpeg_ok = False
        try:
            _resolve_ffmpeg_exe()
            ffmpeg_ok = True
        except SttError:
            ffmpeg_ok = False
        cli_ok = self.cli_path.is_file()
        model_ok = self.model_path.is_file()
        return {
            "available": cli_ok and model_ok and ffmpeg_ok,
            "engine": "whisper.cpp",
            "model": self.model_name,
            "cliPresent": cli_ok,
            "modelPresent": model_ok,
            "ffmpegAvailable": ffmpeg_ok,
            "supportedLanguages": ["auto", *SUPPORTED_STT_LANGUAGES],
        }

    def transcribe_bytes(
        self,
        audio_bytes: bytes,
        *,
        filename: str = "recording.webm",
        language: VoiceInputLang = "auto",
    ) -> SttResult:
        if not audio_bytes:
            raise SttError("EMPTY_AUDIO", "No audio data was received from the microphone.")
        if len(audio_bytes) > _MAX_AUDIO_BYTES:
            raise SttError(
                "AUDIO_TOO_LARGE",
                "Audio recording exceeds the 15 MB local transcription limit.",
                status_code=413,
            )
        if language not in ("auto", "en", "hi", "kn"):
            raise SttError("UNSUPPORTED_LANGUAGE", f"Unsupported input language '{language}'.")
        if not self.cli_path.is_file() or not self.model_path.is_file():
            raise SttError(
                "MODEL_MISSING",
                f"Local Whisper runtime or model '{self.model_name}' is not installed.",
                status_code=503,
            )

        suffix = Path(filename).suffix.lower()
        if not suffix or len(suffix) > 8 or not re.fullmatch(r"\.[a-z0-9]+", suffix):
            suffix = ".webm"

        started_at = time.perf_counter()
        with tempfile.TemporaryDirectory(prefix="max_stt_") as tmp_dir:
            tmp_path = Path(tmp_dir)
            src_path = tmp_path / f"input{suffix}"
            wav_path = tmp_path / "normalized_16k.wav"
            out_prefix = tmp_path / "whisper_out"

            if _is_native_16k_mono_pcm16_wav(audio_bytes):
                wav_path.write_bytes(audio_bytes)
            else:
                ffmpeg_exe = _resolve_ffmpeg_exe()
                src_path.write_bytes(audio_bytes)
                ffmpeg_cmd = [
                    ffmpeg_exe,
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-y",
                    "-i",
                    str(src_path),
                    "-ac",
                    "1",
                    "-ar",
                    "16000",
                    "-c:a",
                    "pcm_s16le",
                    str(wav_path),
                ]
                try:
                    conv = subprocess.run(
                        ffmpeg_cmd,
                        capture_output=True,
                        text=True,
                        timeout=15.0,
                        check=False,
                    )
                except subprocess.TimeoutExpired as exc:
                    raise SttError("TIMEOUT", "Audio normalization timed out.", status_code=504) from exc

                if conv.returncode != 0 or not wav_path.is_file():
                    raise SttError(
                        "INVALID_AUDIO",
                        "Recording could not be decoded. Please record again.",
                        status_code=400,
                    )

            duration_sec, rms = _wav_duration_and_rms(wav_path)
            if duration_sec < _MIN_AUDIO_SECONDS:
                raise SttError(
                    "EMPTY_AUDIO",
                    "Recording was too short. Hold or speak slightly longer.",
                    status_code=400,
                )
            if rms < _MIN_PCM_RMS:
                raise SttError(
                    "SILENT_AUDIO",
                    "Microphone captured silence. Check your microphone input and try again.",
                    status_code=400,
                )

            hint_prompt = (
                "MAX productivity assistant: tasks, goals, habits, calendar, focus."
                if language in ("en", "auto")
                else "MAX, ಮ್ಯಾಕ್ಸ್, मैक्स, tasks, goals, habits, calendar."
            )
            whisper_cmd = [
                str(self.cli_path),
                "-m",
                str(self.model_path),
                "-f",
                str(wav_path),
                "-t",
                str(self.threads),
                "-bs",
                "1",
                "-bo",
                "1",
                "--no-timestamps",
                "--output-json",
                "--output-file",
                str(out_prefix),
                "-l",
                language,
                "--prompt",
                hint_prompt,
            ]
            try:
                proc = subprocess.run(
                    whisper_cmd,
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    timeout=self.timeout_seconds,
                    check=False,
                )
            except subprocess.TimeoutExpired as exc:
                raise SttError(
                    "TIMEOUT",
                    "Local speech recognition timed out. Try a shorter utterance.",
                    status_code=504,
                ) from exc

            json_file = Path(f"{out_prefix}.json")
            if proc.returncode != 0 or not json_file.is_file():
                raise SttError(
                    "ENGINE_ERROR",
                    "Local speech engine failed to transcribe this recording.",
                    status_code=500,
                )

            try:
                payload = json.loads(json_file.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError) as exc:
                raise SttError(
                    "ENGINE_ERROR",
                    "Speech recognition produced unreadable output.",
                    status_code=500,
                ) from exc

        latency_ms = int((time.perf_counter() - started_at) * 1000)
        segments = payload.get("transcription") or []
        raw_text = " ".join(
            str(seg.get("text", "")).strip() for seg in segments if isinstance(seg, dict)
        ).strip()
        raw_text = re.sub(r"\s+", " ", raw_text).strip()

        detected_raw = str((payload.get("result") or {}).get("language") or language).lower()
        script_lang = _infer_script_language(raw_text)

        language_uncertain = False
        if language == "auto":
            if detected_raw not in SUPPORTED_STT_LANGUAGES:
                language_uncertain = True
                detected = script_lang if script_lang in SUPPORTED_STT_LANGUAGES else "en"
            else:
                detected = detected_raw
                if script_lang and script_lang != detected:
                    detected = script_lang
                    language_uncertain = True
        else:
            detected = language

        cleaned_for_check = re.sub(r"\[[^\]]*\]|\([^\)]*\)", "", raw_text).strip()
        transcript_uncertain = (
            not cleaned_for_check
            or bool(_NOISE_ONLY_RE.match(raw_text))
            or len(cleaned_for_check) < 2
        )
        if not cleaned_for_check:
            raise SttError(
                "SILENT_AUDIO",
                "Could not hear clear speech. Please speak clearly closer to the mic.",
                status_code=422,
            )

        return SttResult(
            text=raw_text,
            detected_language=detected,
            requested_language=language,
            language_uncertain=language_uncertain,
            transcript_uncertain=transcript_uncertain,
            model=self.model_name,
            audio_duration_ms=int(duration_sec * 1000),
            latency_ms=latency_ms,
        )


_ENGINE_SINGLETON: WhisperCppSttEngine | None = None


def get_stt_engine() -> WhisperCppSttEngine:
    global _ENGINE_SINGLETON
    if _ENGINE_SINGLETON is None:
        _ENGINE_SINGLETON = WhisperCppSttEngine()
    return _ENGINE_SINGLETON

