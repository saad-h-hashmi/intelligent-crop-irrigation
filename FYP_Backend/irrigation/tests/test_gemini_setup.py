"""Setting up the Gemini key: the private .env file, the plain-words check (manage.py check_gemini) and the
error the newer AI Studio "Auth keys" (AQ.) can give. Gemini is replaced by a fake, so no key or internet
is needed, and every test checks that the key never shows up in what is printed or saved."""
import io
import json
import os
import tempfile
import urllib.error
from pathlib import Path
from unittest import mock

from django.core.cache import cache
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework.test import APIClient

from backend.envfile import load_env_file, read_env_file
from irrigation.services import assistant

from .helpers import make_device, make_farmer, make_field, upload

KEY = "AQ.Fake-auth-key-for-tests-0123456789-abcdefghijklmn"


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def ok(body):
    return FakeResponse(json.dumps(body).encode())


def google_error(code, status, reason, message):
    body = {"error": {"code": code, "message": message, "status": status,
                      "details": [{"@type": "type.googleapis.com/google.rpc.ErrorInfo", "reason": reason}]}}
    return urllib.error.HTTPError("https://example", code, status, {}, io.BytesIO(json.dumps(body).encode()))


def models_list():
    return ok({"models": [
        {"name": "models/gemini-3.5-flash-lite", "supportedGenerationMethods": ["generateContent", "countTokens"]},
        {"name": "models/gemini-3.8-flash", "supportedGenerationMethods": ["generateContent"]},
        {"name": "models/gemini-embedding-2", "supportedGenerationMethods": ["embedContent"]},
    ]})


def answer_ok():
    return ok({"candidates": [{"content": {"parts": [{"text": "OK"}]}, "finishReason": "STOP"}]})
REFUSED = "API key not valid. Please pass a valid API key."


class EnvFileTests(SimpleTestCase):
    def write(self, text, encoding="utf-8"):
        f = tempfile.NamedTemporaryFile("w", suffix=".env", delete=False, encoding=encoding, newline="")
        f.write(text)
        f.close()
        self.addCleanup(os.unlink, f.name)
        return f.name

    def test_reads_values_comments_quotes_bom_and_crlf(self):
        path = self.write('# my keys\r\n\r\nGEMINI_API_KEY = "AQ.abc" \r\nGEMINI_MODEL=gemini-x\r\n'
                          "set DB_PASSWORD=Fyp#2026\r\nnot a setting\r\n", encoding="utf-8-sig")
        self.assertEqual(read_env_file(path), {"GEMINI_API_KEY": "AQ.abc", "GEMINI_MODEL": "gemini-x",
                                               "DB_PASSWORD": "Fyp#2026"})   # '#' inside a value is kept

    def test_windows_setting_wins_and_missing_file_is_fine(self):
        path = self.write("GEMINI_API_KEY=from-file\nGEMINI_MODEL=from-file\nDB_NAME=from-file\n")
        env = {"GEMINI_API_KEY": "from-windows", "GEMINI_MODEL": ""}
        self.assertEqual(sorted(load_env_file(path, env)), ["DB_NAME", "GEMINI_MODEL"])
        self.assertEqual(env, {"GEMINI_API_KEY": "from-windows", "GEMINI_MODEL": "from-file",
                               "DB_NAME": "from-file"})
        self.assertEqual(load_env_file(path + ".missing", {}), [])

    def test_env_file_is_kept_off_github(self):
        root = Path(__file__).resolve().parents[2]
        self.assertIn(".env", (root / ".gitignore").read_text().split())
        self.assertIn("GEMINI_API_KEY=paste-your-key-here", (root / ".env.example").read_text())


@override_settings(GEMINI_API_KEY=KEY, GEMINI_MODEL="gemini-3.5-flash-lite", ENV_FILE_NAMES=["GEMINI_API_KEY"],
                   ENV_FILE=Path("/nonexistent/.env"))
class CheckGeminiTests(SimpleTestCase):
    def run_check(self, responses):
        out, saved = io.StringIO(), tempfile.NamedTemporaryFile(suffix=".txt", delete=False)
        saved.close()
        self.addCleanup(os.unlink, saved.name)
        error = None
        with mock.patch("urllib.request.urlopen", side_effect=responses) as urlopen:
            try:
                call_command("check_gemini", save=saved.name, stdout=out)
            except CommandError as exc:
                error = exc
        text = out.getvalue()
        self.assertNotIn(KEY, text)                                     # never printed ...
        self.assertEqual(Path(saved.name).read_text(encoding="utf-8").strip(), text.strip())
        for call in urlopen.call_args_list:                             # ... nor put in an address
            self.assertNotIn(KEY, call[0][0].full_url)
            self.assertEqual(call[0][0].get_header("X-goog-api-key"), KEY)
        return text, error, urlopen

    def test_ready(self):
        text, error, urlopen = self.run_check([models_list(), answer_ok()])
        self.assertIsNone(error)
        self.assertIn("1. Key: found in the .env file, ", text)
        self.assertIn("It is an Auth key (starts with AQ.", text)
        self.assertIn(f"{len(KEY)} characters", text)
        self.assertIn("2. Google accepted the key. 2 models can answer questions", text)
        self.assertIn("3. Model gemini-3.5-flash-lite: on the list.", text)
        self.assertIn('Gemini replied: "OK"', text)
        self.assertIn("RESULT: READY", text)
        self.assertIn("gemini-3.5-flash-lite:generateContent", urlopen.call_args_list[1][0][0].full_url)

    def test_key_refused(self):
        text, error, _ = self.run_check([google_error(401, "UNAUTHENTICATED", "ACCESS_TOKEN_TYPE_UNSUPPORTED",
                                                      REFUSED + " Key " + KEY)])
        self.assertIsNotNone(error)
        self.assertIn("2. Google refused the key: HTTP 401 UNAUTHENTICATED (ACCESS_TOKEN_TYPE_UNSUPPORTED).", text)
        self.assertIn("Key [key]", text)                               # even if Google echoed it
        self.assertIn("copy the key again", text)
        self.assertIn("RESULT: NOT READY - Google refused the key.", text)

    @override_settings(GEMINI_MODEL="gemini-2.0-flash")
    def test_model_not_open_to_new_key_suggests_a_current_one(self):
        text, error, _ = self.run_check([models_list(), google_error(401, "UNAUTHENTICATED",
                                                              "ACCESS_TOKEN_TYPE_UNSUPPORTED", REFUSED)])
        self.assertIsNotNone(error)
        self.assertIn("3. Model gemini-2.0-flash: NOT on the list for this key.", text)
        self.assertIn("in .env set GEMINI_MODEL=gemini-3.5-flash-lite", text)
        self.assertIn("RESULT: NOT READY - the key works, but the test question failed.", text)

    @override_settings(GEMINI_API_KEY="paste-your-key-here", ENV_FILE_NAMES=[])
    def test_no_key_or_placeholder(self):
        text, error, urlopen = self.run_check([])
        self.assertIsNotNone(error)
        self.assertIn("1. Key: NOT FOUND.", text)
        self.assertEqual(urlopen.call_count, 0)

    def test_no_internet(self):
        text, error, _ = self.run_check(urllib.error.URLError("getaddrinfo failed"))
        self.assertIsNotNone(error)
        self.assertIn("2. Google could not be reached", text)
        self.assertIn("RESULT: NOT CHECKED", text)

    @override_settings(ENV_FILE_NAMES=[])
    def test_windows_key_and_different_env_key(self):
        with tempfile.TemporaryDirectory() as folder:
            env = Path(folder) / ".env"
            env.write_text("GEMINI_API_KEY=AQ.another-key\n")
            with override_settings(ENV_FILE=env):
                text, error, _ = self.run_check([models_list(), answer_ok()])
        self.assertIsNone(error)
        self.assertIn("found in the Windows settings", text)
        self.assertIn(".env has a different key", text)


@override_settings(GEMINI_API_KEY=KEY, GEMINI_MODEL="gemini-3.5-flash-lite")
class AuthKeyChatTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = make_farmer()
        device = make_device(self.user)
        make_field(self.user, device, days=30)
        upload(device, moisture=60)
        self.api = APIClient()
        self.api.force_authenticate(self.user)

    def test_refused_auth_key_explains_next_step(self):
        err = google_error(401, "UNAUTHENTICATED", "ACCESS_TOKEN_TYPE_UNSUPPORTED", REFUSED)
        with mock.patch("urllib.request.urlopen", side_effect=err):
            r = self.api.post("/api/assistant/chat/", {"message": "Hi"}, format="json")
        self.assertEqual((r.status_code, r.json()["code"]), (503, "key_refused"))
        self.assertIn("3_check_gemini.bat", r.json()["detail"])
        self.assertNotIn(KEY, r.content.decode())

    def test_auth_key_works_like_a_standard_key(self):
        with mock.patch("urllib.request.urlopen", return_value=answer_ok()) as urlopen:
            r = self.api.post("/api/assistant/chat/", {"message": "Hi"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(urlopen.call_args[0][0].get_header("X-goog-api-key"), KEY)
        self.assertEqual(assistant.key_kind(KEY), "auth")
        self.assertEqual(assistant.key_kind("AIzaSyExample"), "standard")
