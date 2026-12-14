"""API tests: authentication, field management, ESP32 exchange, dashboard, fertilizer, weather."""
from datetime import datetime, timedelta, timezone as dt_tz
from unittest import mock

from django.utils import timezone
from rest_framework.test import APITestCase

from irrigation.models import (
    Crop, FertilizerApplication, IrrigationEvent, Notification, SensorReading, WeatherData,
)
from irrigation.services import weather

from .helpers import make_device, make_farmer, make_field, raw_for


class AuthTests(APITestCase):
    def test_register_login_me(self):
        r = self.client.post("/api/auth/register/", {
            "username": "saad", "password": "Strong-pass-123", "email": "s@example.com",
            "location_name": "Lahore", "latitude": "31.520400", "longitude": "74.358700"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertIn("token", r.data)
        self.assertEqual(r.data["user"]["location_name"], "Lahore")

        r = self.client.post("/api/auth/login/", {"username": "saad", "password": "wrong"}, format="json")
        self.assertEqual(r.status_code, 400)
        r = self.client.post("/api/auth/login/", {"username": "saad", "password": "Strong-pass-123"}, format="json")
        token = r.data["token"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token}")
        r = self.client.patch("/api/auth/me/", {"phone": "0300-0000000"}, format="json")
        self.assertEqual(r.data["phone"], "0300-0000000")
        self.client.post("/api/auth/logout/")
        self.assertEqual(self.client.get("/api/auth/me/").status_code, 401)

    def test_weak_password_and_duplicate_username(self):
        r = self.client.post("/api/auth/register/", {"username": "a", "password": "123"}, format="json")
        self.assertEqual(r.status_code, 400)
        make_farmer("taken")
        r = self.client.post("/api/auth/register/", {"username": "TAKEN", "password": "Strong-pass-123"}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_requires_login(self):
        self.assertEqual(self.client.get("/api/fields/").status_code, 401)
        self.assertEqual(self.client.get("/api/health/").status_code, 200)


class FarmerApiTests(APITestCase):
    def setUp(self):
        self.user = make_farmer()
        self.client.force_authenticate(self.user)
        self.wheat = Crop.objects.get(name="Wheat")

    def test_crops_with_rules(self):
        r = self.client.get("/api/crops/")
        self.assertEqual(sorted(c["name"] for c in r.data), ["Maize (Spring)", "Rice (Basmati)", "Sugarcane", "Wheat"])
        r = self.client.get(f"/api/crops/{self.wheat.id}/")
        self.assertEqual(len(r.data["stages"]), 9)
        self.assertIn("irrigation_rule", r.data["stages"][0])

    def test_device_and_field_crud_and_validation(self):
        r = self.client.post("/api/devices/", {"name": "ESP32", "reservoir_empty_cm": 30, "reservoir_full_cm": 5},
                             format="json")
        self.assertEqual(r.status_code, 201, r.data)
        dev = r.data["id"]
        self.assertEqual(len(r.data["api_key"]), 32)
        body = {"name": "Wheat 1", "crop": self.wheat.id, "planting_date": str(timezone.localdate() - timedelta(days=30)),
                "area_m2": "0.05", "soil_type": "loam", "soil_fertility": "medium", "device": dev, "channel": 1}
        r = self.client.post("/api/fields/", body, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        field_id = r.data["id"]
        r = self.client.post("/api/fields/", {**body, "name": "Clash"}, format="json")
        self.assertEqual(r.status_code, 400)                     # channel 1 already used
        r = self.client.post("/api/fields/", {**body, "name": "Bad", "channel": 4}, format="json")
        self.assertEqual(r.status_code, 400)
        r = self.client.get(f"/api/fields/{field_id}/status/")
        self.assertEqual(r.data["stage"]["name"], "Tillering")
        self.assertEqual(r.data["irrigation_rule"]["water_per_irrigation_l"], 4.25)
        # fertilizer doses for day 0 and day 25 are already due -> reminders created
        self.assertEqual(FertilizerApplication.objects.filter(field_id=field_id).count(), 4)
        r = self.client.patch(f"/api/fields/{field_id}/", {"pump_flow_ml_s": "20.00"}, format="json")
        self.assertEqual(r.status_code, 200, r.data)

    def test_other_farmers_data_is_hidden(self):
        other = make_farmer("other")
        their_field = make_field(other, make_device(other, key="otherkey"))
        self.assertEqual(self.client.get(f"/api/fields/{their_field.id}/").status_code, 404)
        self.assertEqual(self.client.get("/api/fields/").data, [])
        make_device(self.user, key="mine")
        r = self.client.post("/api/fields/", {"name": "x", "crop": self.wheat.id, "planting_date": "2026-11-15",
                                              "area_m2": "1", "device": their_field.device_id, "channel": 2},
                             format="json")
        self.assertEqual(r.status_code, 400)

    def test_fertilizer_apply_and_skip(self):
        field = make_field(self.user, make_device(self.user), days=30, soil_fertility="medium")
        r = self.client.get("/api/fertilizer-applications/?status=due")
        self.assertEqual(len(r.data), 4)                          # DAP, SOP, urea at sowing + urea day 25
        dap = next(a for a in r.data if a["fertilizer_name"].startswith("DAP"))
        self.assertEqual(dap["recommended_g"], 0.9)                # 184.8 kg/ha x 0.05 m2
        r = self.client.post(f"/api/fertilizer-applications/{dap['id']}/apply/", {"notes": "done"}, format="json")
        self.assertEqual(r.data["status"], "applied")
        r = self.client.post(f"/api/fertilizer-applications/{r.data['id'] + 1}/skip/", format="json")
        self.assertEqual(r.data["status"], "skipped")
        plan = self.client.get(f"/api/fields/{field.id}/fertilizer-plan/").data
        self.assertEqual(len(plan), 4)
        self.assertIn("applied", [p["status"] for p in plan])

    def test_manual_irrigate_and_stop_endpoints(self):
        field = make_field(self.user, make_device(self.user), days=30)
        r = self.client.post(f"/api/fields/{field.id}/irrigate/", {"duration_s": 20}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["source"], "manual")
        self.assertEqual(self.client.post(f"/api/fields/{field.id}/irrigate/", {"duration_s": 20}, format="json").status_code, 409)
        r = self.client.post(f"/api/fields/{field.id}/stop/")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.client.post(f"/api/fields/{field.id}/stop/").status_code, 409)

    def test_dashboard_shape(self):
        make_field(self.user, make_device(self.user), days=30)
        with mock.patch.object(weather, "_fetch_json", side_effect=OSError("offline")):
            r = self.client.get("/api/dashboard/")
        self.assertEqual(r.status_code, 200)
        for key in ("devices", "fields", "weather", "fertilizer_due", "notifications_unread", "water_last_7_days"):
            self.assertIn(key, r.data)
        self.assertEqual(r.data["fields"][0]["stage"]["name"], "Tillering")


class DeviceApiTests(APITestCase):
    """The ESP32 exchange, end to end through HTTP."""

    def setUp(self):
        self.user = make_farmer()
        self.device = make_device(self.user, key="k" * 32)
        self.field = make_field(self.user, self.device, days=30)
        self.client.credentials(HTTP_X_DEVICE_KEY="k" * 32)

    def sync(self, body):
        return self.client.post("/api/device/sync/", body, format="json")

    def test_bad_key_rejected(self):
        self.client.credentials(HTTP_X_DEVICE_KEY="wrong")
        self.assertIn(self.sync({}).status_code, (401, 403))
        self.client.credentials()
        self.assertIn(self.sync({}).status_code, (401, 403))

    def test_full_cycle_dry_soil_to_irrigation_event(self):
        r = self.sync({"temperature_c": 21.5, "humidity_pct": 55, "distance_cm": 10, "light_lux": 38,
                       "soil": [{"channel": 1, "raw": raw_for(30)}]})
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(SensorReading.objects.latest("id").light_lux, 38.0)
        self.assertEqual(r.data["interval_s"], 60)
        self.assertEqual(len(r.data["commands"]), 1)
        cmd = r.data["commands"][0]
        self.assertEqual((cmd["channel"], cmd["action"], cmd["duration_s"]), (1, "start", 213))

        # next sync while the pump runs: no new start
        r = self.sync({"distance_cm": 10, "soil": [{"channel": 1, "raw": raw_for(30)}]})
        self.assertEqual(r.data["commands"], [])

        # report the result in the next sync
        r = self.sync({"distance_cm": 11, "soil": [{"channel": 1, "raw": raw_for(80)}],
                       "results": [{"command_id": cmd["id"], "status": "done", "run_s": 213}]})
        self.assertEqual(r.data["commands"], [])
        event = IrrigationEvent.objects.get(command_id=cmd["id"])
        self.assertEqual(float(event.water_l), 4.26)               # 213 s x 20 mL/s
        self.assertTrue(Notification.objects.filter(type="irrigation_event").exists())

        self.client.force_authenticate(self.user)
        usage = self.client.get("/api/water-usage/?days=7").data
        self.assertEqual(usage["total_l"], 4.26)
        readings = self.client.get(f"/api/fields/{self.field.id}/readings/?hours=1").data
        self.assertEqual(len(readings), 3)

    def test_failed_light_reading_stored_as_empty(self):
        self.sync({"distance_cm": 10, "light_lux": -1, "soil": [{"channel": 1, "raw": raw_for(60)}]})
        self.assertIsNone(SensorReading.objects.latest("id").light_lux)
        self.sync({"distance_cm": 10, "light_lux": 1889, "soil": [{"channel": 1, "raw": raw_for(60)}]})
        self.client.force_authenticate(self.user)
        status = self.client.get(f"/api/devices/{self.device.id}/status/").data
        self.assertEqual(status["latest"]["light_lux"], 1889.0)

    def test_sync_sends_tank_limits_and_max_run(self):
        r = self.sync({"distance_cm": 10, "soil": [{"channel": 1, "raw": raw_for(60)}]})
        self.assertEqual(r.data["max_run_s"], 300)
        self.assertEqual(r.data["tank"], {"empty_cm": 30.0, "full_cm": 5.0, "critical_pct": 10})
        self.device.reservoir_empty_cm = None       # not calibrated yet: no limits sent
        self.device.save()
        r = self.sync({"distance_cm": 10, "soil": [{"channel": 1, "raw": raw_for(60)}]})
        self.assertIsNone(r.data["tank"])

    def test_low_reservoir_alert(self):
        self.sync({"distance_cm": 25, "soil": [{"channel": 1, "raw": raw_for(60)}]})   # 20 %
        self.assertTrue(Notification.objects.filter(type="reservoir_low").exists())

    def test_command_result_endpoint(self):
        self.client.force_authenticate(self.user)
        r = self.client.post(f"/api/fields/{self.field.id}/irrigate/", {"duration_s": 10}, format="json")
        self.client.force_authenticate(None)
        self.client.credentials(HTTP_X_DEVICE_KEY="k" * 32)
        cmds = self.sync({"distance_cm": 10, "soil": [{"channel": 1, "raw": raw_for(60)}]}).data["commands"]
        self.assertEqual(cmds[0]["id"], r.data["id"])
        r = self.client.post("/api/device/command-result/", {"command_id": cmds[0]["id"], "status": "done", "run_s": 10},
                             format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["status"], "done")


class WeatherTests(APITestCase):
    SAMPLE = {
        "current": {"time": "2026-12-07T05:00", "interval": 900, "temperature_2m": 14.2,
                    "relative_humidity_2m": 71, "precipitation": 0.0},
        "hourly": {"time": [f"2026-12-07T{h:02d}:00" for h in range(24)] + [f"2026-12-08T{h:02d}:00" for h in range(24)],
                   "temperature_2m": [15.0] * 48, "relative_humidity_2m": [60] * 48,
                   "precipitation": [0.0] * 10 + [2.0] * 6 + [0.0] * 32, "precipitation_probability": [40] * 48},
    }

    def test_parse_and_store(self):
        user = make_farmer()
        now = datetime(2026, 12, 7, 5, 30, tzinfo=dt_tz.utc)
        self.assertTrue(weather.refresh_weather(user, force=True, now=now, fetch=lambda lat, lon: self.SAMPLE))
        self.assertEqual(WeatherData.objects.filter(user=user, kind="current").count(), 1)
        self.assertGreater(WeatherData.objects.filter(user=user, kind="forecast").count(), 40)
        cur, fc = weather.parse_open_meteo(self.SAMPLE, now)
        self.assertEqual(cur["temperature_c"], 14.2)
        rain = sum(r["rain_mm"] for r in fc if now <= r["valid_for"] < now + timedelta(hours=24))
        self.assertEqual(rain, 12.0)                               # six hours x 2 mm

    def test_fetch_failure_keeps_old_data(self):
        user = make_farmer()
        self.assertFalse(weather.refresh_weather(user, force=True, fetch=mock.Mock(side_effect=OSError("down"))))
