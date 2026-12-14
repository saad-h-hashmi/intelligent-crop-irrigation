"""The Gemini farm assistant (with Gemini replaced by a fake, so no internet or key is needed) and the
structured `params` that let the dashboard show decisions and alerts in English or Urdu."""
import io
import json
import urllib.error
from unittest import mock

from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from irrigation.models import IrrigationDecision, Notification
from irrigation.services import assistant, engine

from .helpers import forecast, make_device, make_farmer, make_field, upload


class FakeResponse(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def gemini_reply(text):
    body = {"candidates": [{"content": {"role": "model", "parts": [{"text": text}]}, "finishReason": "STOP"}]}
    return FakeResponse(json.dumps(body).encode())


@override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="gemini-test-model")
class AssistantTests(TestCase):
    def setUp(self):
        cache.clear()   # the rate limit counts requests in the cache
        self.user = make_farmer()
        self.device = make_device(self.user)
        self.field = make_field(self.user, self.device, days=30)
        upload(self.device, moisture=60)
        self.api = APIClient()
        self.api.force_authenticate(self.user)

    def test_answer_uses_farm_data_and_keeps_key_off_the_url(self):
        with mock.patch("urllib.request.urlopen", return_value=gemini_reply("Field is fine.")) as urlopen:
            r = self.api.post("/api/assistant/chat/", {"message": "How is my wheat?"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["reply"], "Field is fine.")
        req = urlopen.call_args[0][0]
        self.assertIn("gemini-test-model:generateContent", req.full_url)
        self.assertNotIn("test-key", req.full_url)                       # key travels in a header only
        self.assertEqual(req.get_header("X-goog-api-key"), "test-key")
        body = json.loads(req.data.decode())
        system = body["systemInstruction"]["parts"][0]["text"]
        self.assertIn(self.field.name, system)                           # the farmer's own field
        self.assertIn("Tillering", system)                               # its current stage
        self.assertIn("Answer in English", system)
        self.assertEqual(body["contents"][-1], {"role": "user", "parts": [{"text": "How is my wheat?"}]})

    def test_urdu_and_history(self):
        history = [{"role": "user", "text": "Hello"}, {"role": "model", "text": "Hi"}]
        with mock.patch("urllib.request.urlopen", return_value=gemini_reply("جی ہاں")) as urlopen:
            r = self.api.post("/api/assistant/chat/", {"message": "بارش؟", "language": "ur",
                                                       "history": history}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        body = json.loads(urlopen.call_args[0][0].data.decode())
        self.assertIn("Answer in Urdu", body["systemInstruction"]["parts"][0]["text"])
        self.assertEqual([c["role"] for c in body["contents"]], ["user", "model", "user"])

    @override_settings(GEMINI_API_KEY="")
    def test_not_configured(self):
        r = self.api.post("/api/assistant/chat/", {"message": "Hi"}, format="json")
        self.assertEqual(r.status_code, 503)
        self.assertEqual(r.json()["code"], "assistant_not_configured")
        self.assertFalse(self.api.get("/api/assistant/status/").json()["enabled"])

    def test_gemini_busy(self):
        err = urllib.error.HTTPError("u", 429, "Too Many Requests", {}, io.BytesIO(b"quota"))
        with mock.patch("urllib.request.urlopen", side_effect=err):
            r = self.api.post("/api/assistant/chat/", {"message": "Hi"}, format="json")
        self.assertEqual((r.status_code, r.json()["code"]), (503, "busy"))

    def test_bad_input_and_login_required(self):
        self.assertEqual(self.api.post("/api/assistant/chat/", {"message": ""}, format="json").status_code, 400)
        self.assertEqual(self.api.post("/api/assistant/chat/", {"message": "x" * 1001}, format="json").status_code,
                         400)
        self.assertEqual(APIClient().post("/api/assistant/chat/", {"message": "Hi"}, format="json").status_code,
                         401)

    def test_context_has_rain_rule_and_forecast(self):
        forecast(self.user, 1.0)                                         # 24 mm in the next 24 h
        context = assistant.build_context(self.user)
        self.assertEqual(context["rules"]["significant_rain_mm"], 10.0)
        self.assertEqual(context["weather"]["rain_next_24h_mm"], 24.0)
        self.assertEqual(context["fields"][0]["stage"], "Tillering")


class ParamsTests(TestCase):
    """Every decision and alert carries its facts as values, for the English/Urdu dashboard."""

    def setUp(self):
        self.user = make_farmer()
        self.device = make_device(self.user)
        self.field = make_field(self.user, self.device, days=30)
        self.now = timezone.now()

    def test_irrigate_params(self):
        upload(self.device, moisture=30)
        d = engine.evaluate_field(self.field, self.now)
        self.assertEqual(d.params["kind"], "below_trigger")
        self.assertEqual((d.params["trigger_pct"], d.params["litres"], d.params["seconds"]), (45.0, 4.25, 213))
        self.assertEqual(d.params["stage"], "Tillering")

    def test_postpone_params_and_alert(self):
        upload(self.device, moisture=40)
        forecast(self.user, 1.0)
        d = engine.evaluate_field(self.field, self.now)
        self.assertEqual((d.outcome, d.params["kind"]), ("postpone", "rain_expected"))
        self.assertEqual((d.params["rain_mm"], d.params["significant_mm"]), (24.0, 10.0))
        self.assertIn("recheck_at", d.params)
        n = Notification.objects.get(type="irrigation_postponed")
        self.assertEqual((n.params["rain_mm"], n.params["hours"]), (24.0, 24))

    def test_sensor_fault_params(self):
        upload(self.device, raw=4095)
        d = engine.evaluate_field(self.field, self.now)
        self.assertEqual(d.params["kind"], "sensor_problem")
        self.assertEqual(d.params["problem"]["code"], "adc_limit")
        n = Notification.objects.filter(type="sensor_fault").first()
        self.assertEqual(n.params["problem"]["code"], "adc_limit")

    def test_low_tank_params(self):
        upload(self.device, moisture=60, distance=26.0)                  # 16 % -> low (25 %), not critical
        n = Notification.objects.get(type="reservoir_low")
        self.assertEqual(round(n.params["level_pct"]), 16)

    def test_api_returns_params(self):
        upload(self.device, moisture=30)
        engine.evaluate_field(self.field, self.now)
        api = APIClient()
        api.force_authenticate(self.user)
        row = api.get("/api/decisions/").json()[0]
        self.assertEqual(row["params"]["kind"], "below_trigger")
        status = api.get(f"/api/fields/{self.field.id}/status/").json()
        self.assertEqual(status["last_decision"]["params"]["kind"], "below_trigger")
        self.assertTrue(IrrigationDecision.objects.exists())
