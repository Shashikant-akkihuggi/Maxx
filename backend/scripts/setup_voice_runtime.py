"""Bootstrap script for local MAX 2.0 Voice AI runtimes (100% local, zero cloud calls).

Downloads:
1. Official prebuilt `whisper.cpp` Windows x64 binaries (`b5907`, CPU AVX2) -> `backend/.voice_runtime/whisper/`
2. Quantized multilingual Whisper models (`tiny-q5_1`, `base-q5_1`, `small-q5_1`) for benchmarking -> `backend/.voice_runtime/whisper/models/`
3. Official `Oomni/mithi-tiny` (Apache-2.0, <10 MB) multilingual TTS files (kn, en, hi) -> `backend/.voice_runtime/mithi-tiny/`
"""

from __future__ import annotations

import shutil
import urllib.request
import zipfile
from pathlib import Path

RUNTIME_ROOT = Path(__file__).resolve().parents[1] / ".voice_runtime"
WHISPER_DIR = RUNTIME_ROOT / "whisper"
WHISPER_MODELS_DIR = WHISPER_DIR / "models"
MITHI_DIR = RUNTIME_ROOT / "mithi-tiny"

WHISPER_BIN_URL = (
    "https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip"
)

WHISPER_MODELS = {
    "ggml-tiny-q5_1.bin": "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny-q5_1.bin",
    "ggml-base-q5_1.bin": "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin",
    "ggml-small-q5_1.bin": "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-q5_1.bin",
}

MITHI_FILES = [
    "LICENSE",
    "config.json",
    "chars.json",
    "decoder.safetensors",
    "voices.safetensors",
    "word_encoder.safetensors",
    "writer.safetensors",
    "run.py",
]


def _download(url: str, dest: Path) -> None:
    if dest.exists() and dest.stat().st_size > 0:
        print(f"[skip] {dest.name} already exists ({dest.stat().st_size // 1024} KB)")
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": "MAX-Voice-Setup/2.0"})
    print(f"[fetch] {url} -> {dest}")
    with urllib.request.urlopen(req, timeout=180) as resp, tmp.open("wb") as out:
        shutil.copyfileobj(resp, out)
    tmp.replace(dest)
    print(f"[ok]    {dest.name} ({dest.stat().st_size // 1024} KB)")


def setup_whisper() -> None:
    WHISPER_DIR.mkdir(parents=True, exist_ok=True)
    WHISPER_MODELS_DIR.mkdir(parents=True, exist_ok=True)
    zip_path = WHISPER_DIR / "whisper-bin-x64.zip"
    exe_candidate = WHISPER_DIR / "whisper-cli.exe"
    if not exe_candidate.exists():
        _download(WHISPER_BIN_URL, zip_path)
        with zipfile.ZipFile(zip_path, "r") as zf:
            for member in zf.infolist():
                if member.is_dir():
                    continue
                target = WHISPER_DIR / Path(member.filename).name
                with zf.open(member) as src, target.open("wb") as dst:
                    shutil.copyfileobj(src, dst)
        zip_path.unlink(missing_ok=True)
        print(f"[ok] Extracted whisper.cpp executables into {WHISPER_DIR}")

    for filename, url in WHISPER_MODELS.items():
        _download(url, WHISPER_MODELS_DIR / filename)


def setup_mithi_tiny() -> None:
    MITHI_DIR.mkdir(parents=True, exist_ok=True)
    base = "https://huggingface.co/Oomni/mithi-tiny/resolve/main"
    for rel in MITHI_FILES:
        _download(f"{base}/{rel}", MITHI_DIR / rel)


def main() -> None:
    setup_whisper()
    setup_mithi_tiny()
    print("LOCAL_VOICE_RUNTIME_READY")


if __name__ == "__main__":
    main()

