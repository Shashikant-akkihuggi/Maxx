"""MAX local AI engine entrypoint.

Independent of the backend (mandatory rule 3): the engine only talks to Ollama
over localhost HTTP and never persists product data.

Run from the repository root:

    uv run --project ai-engine python ai-engine/main.py
"""

import json
import sys

from inference.ollama_client import OllamaClient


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
