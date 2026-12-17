"""Tests for local-development ``.env`` loading (``services/local_env.py``).

These pin the loader's security guarantees:

- the real process environment always wins over any file;
- only ``KEY=VALUE`` lines are parsed (comments/blank lines ignored);
- a matching pair of surrounding quotes is stripped;
- higher-precedence files override lower-precedence ones;
- values are never logged.

Run directly with the backend venv python:
    backend\\.venv\\Scripts\\python.exe -m unittest tests.test_local_env -v
"""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

_REPO_ROOT = Path(__file__).resolve().parents[2]
_BACKEND_DIR = _REPO_ROOT / "backend"
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402

from api import main as api_main  # noqa: E402
from services import local_env  # noqa: E402


class _LoaderCase(unittest.TestCase):
    """Sandbox that never mutates real config and always restores the env."""

    _KEYS = (
        "MAX_TEST_A",
        "MAX_TEST_B",
        "YOU_PI_PG_MERCHANT_API_KEY",
        "YOU_PI_PG_WEBHOOK_SECRET",
    )

    def setUp(self) -> None:
        self._saved_env = {key: os.environ.get(key) for key in self._KEYS}
        for key in self._KEYS:
            os.environ.pop(key, None)
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self._tmp.name)

    def tearDown(self) -> None:
        self._tmp.cleanup()
        for key, value in self._saved_env.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value

    def write(self, name: str, content: str) -> Path:
        path = self.tmp_path / name
        path.write_text(content, encoding="utf-8")
        return path

    def load(self, *paths: Path) -> list[Path]:
        with mock.patch.object(local_env, "_ENV_FILE_CANDIDATES", tuple(paths)):
            return local_env.load_local_env()


class ParseTests(_LoaderCase):
    def test_parses_key_value_and_ignores_comments_and_blanks(self) -> None:
        path = self.write(
            "a.env",
            "\n".join(
                [
                    "# a comment",
                    "",
                    "export MAX_TEST_A=one",
                    "MAX_TEST_B = two",
                    "no_equals_here",
                ]
            ),
        )
        values = local_env._parse_env_file(path)
        self.assertEqual(values, {"MAX_TEST_A": "one", "MAX_TEST_B": "two"})

    def test_strips_matching_surrounding_quotes(self) -> None:
        path = self.write(
            "q.env",
            'MAX_TEST_A="quoted value"\nMAX_TEST_B=\'single\'\n',
        )
        values = local_env._parse_env_file(path)
        self.assertEqual(values["MAX_TEST_A"], "quoted value")
        self.assertEqual(values["MAX_TEST_B"], "single")

    def test_missing_file_is_ignored(self) -> None:
        self.assertEqual(local_env._parse_env_file(self.tmp_path / "nope.env"), {})


class LoadTests(_LoaderCase):
    def test_applies_new_variables(self) -> None:
        path = self.write("a.env", "MAX_TEST_A=hello\n")
        loaded = self.load(path)
        self.assertEqual(loaded, [path])
        self.assertEqual(os.environ.get("MAX_TEST_A"), "hello")

    def test_process_environment_always_wins(self) -> None:
        os.environ["MAX_TEST_A"] = "from-process"
        path = self.write("a.env", "MAX_TEST_A=from-file\n")
        self.load(path)
        self.assertEqual(os.environ["MAX_TEST_A"], "from-process")

    def test_higher_precedence_file_overrides_lower(self) -> None:
        low = self.write("low.env", "MAX_TEST_A=low\nMAX_TEST_B=low-only\n")
        high = self.write("high.env", "MAX_TEST_A=high\n")
        # Highest precedence first, mirroring _ENV_FILE_CANDIDATES ordering.
        self.load(high, low)
        self.assertEqual(os.environ["MAX_TEST_A"], "high")
        self.assertEqual(os.environ["MAX_TEST_B"], "low-only")

    def test_missing_files_are_ignored(self) -> None:
        loaded = self.load(self.tmp_path / "absent1.env", self.tmp_path / "absent2.env")
        self.assertEqual(loaded, [])

    def test_values_are_never_logged(self) -> None:
        secret = "super-secret-value-do-not-log"
        path = self.write("s.env", f"YOU_PI_PG_MERCHANT_API_KEY={secret}\n")
        with self.assertLogs("max.config", level="INFO") as captured:
            self.load(path)
        joined = "\n".join(captured.output)
        self.assertIn(str(path), joined)
        self.assertNotIn(secret, joined)
        self.assertEqual(os.environ["YOU_PI_PG_MERCHANT_API_KEY"], secret)


class StartupWiringTests(_LoaderCase):
    """The loader and the checkout diagnostic run at application startup."""

    def test_lifespan_loads_env_and_logs_checkout_status(self) -> None:
        with (
            mock.patch.object(api_main.local_env, "load_local_env") as load_mock,
            mock.patch.object(api_main.payment_config, "log_checkout_startup_status") as diag_mock,
            mock.patch.object(api_main, "warmup_local_tts"),
            mock.patch.dict(os.environ, {"MAX_SKIP_VOICE_WARMUP": "1"}),
        ):
            with TestClient(api_main.app) as client:
                self.assertEqual(client.get("/health").status_code, 200)
        load_mock.assert_called_once()
        diag_mock.assert_called_once()


if __name__ == "__main__":
    unittest.main()
