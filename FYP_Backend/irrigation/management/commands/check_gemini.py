"""Checks the farm assistant's Gemini key and model, step by step, in plain words. It never shows the key.

    python manage.py check_gemini          (or double-click 3_check_gemini.bat)

1. Is there a key, and what kind is it?   2. Does Google accept it?
3. Is the model (GEMINI_MODEL) open to it?  4. Does a real test question get an answer?

The same report is saved to gemini_check_result.txt next to manage.py (without the key).
No database is needed, so it works even when MySQL is not running.
"""
import time
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from backend.envfile import read_env_file
from irrigation.services import assistant

# Current models Google recommends for new projects, best first (https://ai.google.dev/gemini-api/docs/models).
PREFERRED_MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.1-flash-lite"]
AI_STUDIO = "https://aistudio.google.com/apikey"
MODELS_PAGE = "https://ai.google.dev/gemini-api/docs/models"


def _google_error(exc):
    reason = f"({exc.reason})" if exc.reason else ""
    return " ".join(w for w in (f"HTTP {exc.status}", exc.google_status, reason) if w)


def _key_advice(exc):
    text = f"{exc.reason} {exc.message}"
    if exc.status == 429:
        return ["   What to do: Google's limit for this key is used up for now. Wait a few minutes",
                "   (or until tomorrow), then run this again."]
    if "SERVICE_DISABLED" in text or "has not been used in project" in text:
        return ["   What to do: the Gemini API is switched off for this key's Google project. Make a key in",
                f"   AI Studio ({AI_STUDIO}), which switches it on, and put that key in .env."]
    if "location" in exc.message.lower():
        return ["   What to do: Google says the Gemini API cannot be used from here with this key."]
    return [f"   What to do: open {AI_STUDIO}, copy the key again with its copy button, and paste it",
            "   after GEMINI_API_KEY= in .env (no spaces, no quotes). Save, then run this again.",
            "   If it is still refused, press Create API key there, put the new key in .env,",
            "   and delete the old key in AI Studio."]


class Command(BaseCommand):
    help = "Check the farm assistant's Gemini key and model (the key is never shown)."
    requires_system_checks = []     # no database needed

    def add_arguments(self, parser):
        parser.add_argument("--save", default=str(Path(settings.BASE_DIR) / "gemini_check_result.txt"),
                            help="Where to save the report ('' = do not save).")

    def handle(self, *args, **opts):
        lines, ready = self.check()
        report = "\n".join(lines)
        self.stdout.write(report)
        if opts["save"]:
            try:
                Path(opts["save"]).write_text(report + "\n", encoding="utf-8")
            except OSError as exc:
                self.stderr.write(f"(The report could not be saved: {exc})")
        if not ready:
            raise CommandError("The farm assistant is not ready yet: see the steps above.")

    def check(self):
        key, model = settings.GEMINI_API_KEY, assistant.model_name()
        env_file = Path(getattr(settings, "ENV_FILE", Path(settings.BASE_DIR) / ".env"))
        out = [f"Gemini check for the farm assistant - {timezone.localtime():%d %b %Y, %H:%M}",
               "(The key itself is never shown.)", ""]

        # 1. Is there a key, and what kind?
        if not assistant.is_configured():
            out += ["1. Key: NOT FOUND.",
                    f"   What to do: open {env_file} in Notepad (if there is no .env file, copy .env.example",
                    "   and rename the copy to .env), paste your key after GEMINI_API_KEY= , save, and run this again.",
                    "", "RESULT: NOT READY - there is no Gemini key."]
            return out, False
        from_file = "GEMINI_API_KEY" in getattr(settings, "ENV_FILE_NAMES", [])
        kind = assistant.key_kind(key)
        kind_text = {"auth": "an Auth key (starts with AQ., the kind AI Studio makes now)",
                     "standard": "a Standard key (starts with AIza)",
                     "unknown": "NOT in a Gemini key format (they start with AQ. or AIza)"}[kind]
        where = ".env file" if from_file else "Windows settings (an environment variable)"
        out += [f"1. Key: found in the {where}, {len(key)} characters long.", f"   It is {kind_text}."]
        if kind == "unknown" or any(c.isspace() or c in "\"'" for c in key):
            out.append("   Check that you copied the whole key, with no spaces or quotes.")
        file_key = read_env_file(env_file).get("GEMINI_API_KEY", "")
        if not from_file and file_key and file_key != key:
            out += ["   Note: .env has a different key, but Windows has GEMINI_API_KEY set, and that one is used.",
                    "   To use the .env key: Start > type 'environment variables' > Edit environment variables for",
                    "   your account > GEMINI_API_KEY > Delete > OK, then open the backend window again."]

        # 2. Does Google accept the key?
        try:
            models = assistant.list_models()
        except assistant.GeminiHTTPError as exc:
            out += [f"2. Google refused the key: {_google_error(exc)}.", f"   Google says: {exc.message}"]
            out += _key_advice(exc) + ["", "RESULT: NOT READY - Google refused the key."]
            return out, False
        except (OSError, ValueError) as exc:
            out += [f"2. Google could not be reached: {exc}",
                    "   What to do: check this laptop's internet connection, then run this again.",
                    "", "RESULT: NOT CHECKED - no connection to Google."]
            return out, False
        usable = [m for m in models if "generateContent" in (m.get("supportedGenerationMethods") or [])] or models
        names = [str(m.get("name", "")).removeprefix("models/") for m in usable]
        out.append(f"2. Google accepted the key. {len(names)} models can answer questions with it.")

        # 3. Is the model open to this key?
        others = [m for m in PREFERRED_MODELS if m in names and m != model]
        out.append(f"3. Model {model}: " + ("on the list." if model in names else "NOT on the list for this key."))

        # 4. A real test question
        try:
            started = time.monotonic()
            reply = assistant.ask_test_question(model)
            took = time.monotonic() - started
        except assistant.GeminiHTTPError as exc:
            out += [f"4. Test question FAILED: {_google_error(exc)}.", f"   Google says: {exc.message}"]
            if exc.status == 429:
                out.append("   What to do: Google's limit is used up for now. Wait a few minutes, then run this again.")
            elif others:
                out.append(f"   What to do: in .env set GEMINI_MODEL={others[0]} , save, and run this again.")
            else:
                out.append(f"   What to do: pick a current model code from {MODELS_PAGE}, put it in .env as")
                out.append("   GEMINI_MODEL=the-code , save, and run this again.")
            out += ["", "RESULT: NOT READY - the key works, but the test question failed."]
            return out, False
        except assistant.AssistantError as exc:
            out += [f"4. Test question: no usable answer ({exc.message})", "",
                    "RESULT: NOT READY - run this again in a minute."]
            return out, False
        except (OSError, ValueError) as exc:
            out += [f"4. Test question: Google could not be reached: {exc}", "",
                    "RESULT: NOT CHECKED - no connection to Google."]
            return out, False
        out.append(f'4. Test question answered in {took:.1f} s. Gemini replied: "{" ".join(reply.split())[:80]}"')
        out += ["", "RESULT: READY. Start the backend with 2_start_backend.bat and use the chat button "
                    "on the dashboard."]
        return out, True
