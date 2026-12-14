"""Proposal Figure 3 in full (rain checked before the tank; an automatic run stops at the stage's upper moisture
limit; a settling wait after each run), the three extra alerts, fertilizer applied outside the plan, and the
ESP32's numbered uploads (data-transfer reliability)."""
from datetime import timedelta

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APITestCase

from irrigation.models import (
    FertilizerApplication, IrrigationCommand, IrrigationDecision, IrrigationEvent, IrrigationRule, Notification,
    SensorReading,
)
from irrigation.services import engine, periodic

from .helpers import forecast, make_device, make_farmer, make_field, raw_for, upload


class Figure3OrderTests(TestCase):
    def setUp(self):
        self.user = make_farmer()
        self.device = make_device(self.user)
        self.field = make_field(self.user, self.device, days=30)       # wheat, Tillering: trigger 45, min 35

    def test_rain_is_checked_before_the_tank(self):
        forecast(self.user, 1.0)                                       # 24 mm in the next 24 h
        upload(self.device, moisture=40, distance=28)                  # needs water; tank 8 % (critical)
        d = engine.evaluate_field(self.field)
        self.assertEqual(d.outcome, IrrigationDecision.Outcome.POSTPONE)

    def test_tank_blocks_when_no_rain_is_coming(self):
        forecast(self.user, 0.0)
        upload(self.device, moisture=40, distance=28)
        self.assertEqual(engine.evaluate_field(self.field).outcome, IrrigationDecision.Outcome.BLOCKED)


class SettleWaitTests(TestCase):
    def setUp(self):
        self.user = make_farmer()
        self.device = make_device(self.user)
        self.field = make_field(self.user, self.device, days=30)
        forecast(self.user, 0.0)

    def test_no_new_watering_while_the_soil_settles(self):
        now = timezone.now()
        upload(self.device, moisture=30, now=now)
        d = engine.evaluate_field(self.field, now)
        cmd = d.commands.get()
        engine.next_commands(self.device, now)
        engine.complete_command(self.device, cmd.id, "done", 213, now + timedelta(seconds=215))

        later = now + timedelta(minutes=10)                            # sensor still shows dry soil
        upload(self.device, moisture=30, now=later)
        self.assertIsNone(engine.evaluate_field(self.field, later))
        self.client.force_login(self.user)
        st = self.client.get(f"/api/fields/{self.field.id}/status/").json()
        self.assertIsNotNone(st["schedule"]["settling_until"])

        after = now + timedelta(minutes=40)                            # 30 min wait is over
        upload(self.device, moisture=30, now=after)
        self.assertEqual(engine.evaluate_field(self.field, after).outcome, "irrigate")


class StopAtTargetTests(APITestCase):
    def setUp(self):
        self.user = make_farmer()
        self.device = make_device(self.user, key="k" * 32)
        self.field = make_field(self.user, self.device, days=30)       # target 85 %
        forecast(self.user, 0.0)
        self.client.credentials(HTTP_X_DEVICE_KEY="k" * 32)

    def sync(self, moisture, results=None):
        body = {"distance_cm": 10, "soil": [{"channel": 1, "raw": raw_for(moisture)}]}
        if results:
            body["results"] = results
        return self.client.post("/api/device/sync/", body, format="json").data

    def test_automatic_run_stops_at_the_target(self):
        start = self.sync(30)["commands"][0]
        self.assertEqual(start["action"], "start")
        self.assertEqual(self.sync(60)["commands"], [])                 # wetter, but under the target
        stop = self.sync(86)["commands"]
        self.assertEqual([(c["action"], c["channel"]) for c in stop], [("stop", 1)])
        self.assertEqual(IrrigationCommand.objects.get(id=stop[0]["id"]).reason, "target_reached")
        self.assertEqual(self.sync(86)["commands"], [])                 # only one stop
        self.sync(86, [{"command_id": start["id"], "status": "stopped", "run_s": 95}])
        event = IrrigationEvent.objects.get(command_id=start["id"])
        self.assertEqual((event.result, event.stop_reason), ("stopped", "target_reached"))
        note = Notification.objects.filter(type="irrigation_event").latest("id")
        self.assertEqual(note.params["stop_reason"], "target_reached")
        self.assertEqual(note.params["target_pct"], 85.0)

    def test_reading_from_before_the_start_does_not_stop_it(self):
        start = self.sync(30)["commands"][0]
        upload(self.device, moisture=90, now=IrrigationCommand.objects.get(id=start["id"]).sent_at
               - timedelta(seconds=5))
        self.assertEqual(engine.stop_at_target(self.device), [])

    def test_invalid_reading_does_not_stop_it(self):
        self.sync(30)
        r = self.client.post("/api/device/sync/", {"distance_cm": 10, "soil": [{"channel": 1, "raw": 4095}]},
                             format="json").data
        self.assertEqual(r["commands"], [])

    def test_water_now_runs_its_full_time(self):
        self.client.force_authenticate(self.user)
        self.client.post(f"/api/fields/{self.field.id}/irrigate/", {"duration_s": 60}, format="json")
        self.client.force_authenticate(None)
        self.client.credentials(HTTP_X_DEVICE_KEY="k" * 32)
        self.assertEqual(self.sync(60)["commands"][0]["action"], "start")
        self.assertEqual(self.sync(95)["commands"], [])

    def test_farmer_stop_is_recorded(self):
        start = self.sync(30)["commands"][0]
        self.client.force_authenticate(self.user)
        self.client.post(f"/api/fields/{self.field.id}/stop/")
        self.client.force_authenticate(None)
        self.client.credentials(HTTP_X_DEVICE_KEY="k" * 32)
        self.sync(40)
        self.sync(40, [{"command_id": start["id"], "status": "stopped", "run_s": 20}])
        self.assertEqual(IrrigationEvent.objects.get(command_id=start["id"]).stop_reason, "farmer")

    def test_stop_by_the_esp32_itself_is_a_tank_stop(self):
        # The laptop was away, the tank ran low and the ESP32 stopped the pump without a stop command.
        start = self.sync(30)["commands"][0]
        self.sync(40, [{"command_id": start["id"], "status": "stopped", "run_s": 15}])
        event = IrrigationEvent.objects.get(command_id=start["id"])
        self.assertEqual((event.result, event.stop_reason), ("stopped", "tank_critical"))
        note = Notification.objects.filter(type="irrigation_event").latest("id")
        self.assertEqual(note.params["stop_reason"], "tank_critical")


class ExtraAlertTests(TestCase):
    def setUp(self):
        self.user = make_farmer()
        self.device = make_device(self.user)

    def test_needs_water_when_automatic_watering_is_off(self):
        field = make_field(self.user, self.device, days=30, is_active=False)
        forecast(self.user, 0.0)
        upload(self.device, moisture=60)
        periodic.run_once()
        self.assertFalse(Notification.objects.filter(type="needs_water").exists())
        upload(self.device, moisture=30)
        periodic.run_once()
        note = Notification.objects.get(type="needs_water")
        self.assertEqual((note.field, note.params["trigger_pct"]), (field, 45.0))
        self.assertFalse(IrrigationCommand.objects.exists())             # it never waters by itself

    def test_forecast_unavailable(self):
        make_field(self.user, self.device, days=30)
        upload(self.device, moisture=60)
        periodic.check_forecast(self.user)
        self.assertEqual(Notification.objects.get(type="weather_unavailable").params["kind"], "fetch_failed")
        forecast(self.user, 0.0)
        Notification.objects.all().delete()
        self.assertIsNone(periodic.check_forecast(self.user))
        self.user.farmer_profile.latitude = None
        self.user.farmer_profile.save()
        Notification.objects.all().delete()
        from irrigation.models import WeatherData
        WeatherData.objects.all().delete()
        periodic.check_forecast(self.user)
        self.assertEqual(Notification.objects.get(type="weather_unavailable").params["kind"], "no_location")

    def test_stage_without_a_rule(self):
        field = make_field(self.user, self.device, days=30)
        IrrigationRule.objects.filter(growth_stage__crop=field.crop, growth_stage__name="Tillering").delete()
        upload(self.device, moisture=20)
        self.assertIsNone(engine.evaluate_field(field))
        note = Notification.objects.get(type="rule_missing")
        self.assertEqual(note.params["stage"], "Tillering")


class ExtraFertilizerTests(APITestCase):
    def setUp(self):
        self.user = make_farmer()
        self.field = make_field(self.user, make_device(self.user), days=30)
        self.client.force_authenticate(self.user)

    def test_record_fertilizer_outside_the_plan(self):
        r = self.client.post("/api/fertilizer-applications/extra/",
                             {"field": self.field.id, "fertilizer_name": "Zinc sulphate", "applied_kg": "0.002",
                              "notes": "yellow leaves"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertTrue(r.data["is_extra"])
        self.assertEqual((r.data["fertilizer_name"], r.data["status"]), ("Zinc sulphate", "applied"))
        self.assertIsNone(r.data["recommended_g"])
        listed = self.client.get(f"/api/fertilizer-applications/?field={self.field.id}&status=applied").data
        rows = listed["results"] if isinstance(listed, dict) else listed
        self.assertEqual([a["fertilizer_name"] for a in rows], ["Zinc sulphate"])
        plan = self.client.get(f"/api/fields/{self.field.id}/fertilizer-plan/")
        self.assertEqual(plan.status_code, 200)

    def test_checks(self):
        other = make_farmer("farmer2")
        other_field = make_field(other, make_device(other, key="other"), days=30)
        r = self.client.post("/api/fertilizer-applications/extra/",
                             {"field": other_field.id, "fertilizer_name": "Urea", "applied_kg": "1"}, format="json")
        self.assertEqual(r.status_code, 404)
        tomorrow = (timezone.localdate() + timedelta(days=1)).isoformat()
        r = self.client.post("/api/fertilizer-applications/extra/",
                             {"field": self.field.id, "fertilizer_name": "Urea", "applied_kg": "1",
                              "applied_date": tomorrow}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(FertilizerApplication.objects.count(), 0)


class UploadNumberTests(APITestCase):
    def setUp(self):
        self.user = make_farmer()
        self.device = make_device(self.user, key="k" * 32)
        make_field(self.user, self.device, days=30)
        self.client.credentials(HTTP_X_DEVICE_KEY="k" * 32)

    def sync(self, seq):
        return self.client.post("/api/device/sync/", {"seq": seq, "distance_cm": 10,
                                                      "soil": [{"channel": 1, "raw": raw_for(60)}]}, format="json")

    def counts(self):
        self.device.refresh_from_db()
        return (self.device.sync_received, self.device.sync_missed, self.device.sync_repeats,
                self.device.sync_restarts)

    def test_counts_gaps_repeats_and_restarts(self):
        for seq in (1, 2, 3):
            self.assertEqual(self.sync(seq).status_code, 200)
        self.assertEqual(self.counts(), (3, 0, 0, 0))
        self.sync(6)                                                    # 4 and 5 never arrived
        self.assertEqual(self.counts(), (4, 2, 0, 0))
        readings = SensorReading.objects.count()
        self.sync(6)                                                    # the same upload again
        self.assertEqual(self.counts(), (4, 2, 1, 0))
        self.assertEqual(SensorReading.objects.count(), readings)       # not stored twice
        self.sync(1)                                                    # power cut: counts from 1 again
        self.assertEqual(self.counts(), (5, 2, 1, 1))

        self.client.force_authenticate(self.user)
        dev = self.client.get(f"/api/devices/{self.device.id}/").data
        self.assertEqual(dev["uploads"]["delivered_pct"], round(100 * 5 / 7, 2))
        dev = self.client.post(f"/api/devices/{self.device.id}/reset-counts/").data
        self.assertEqual((dev["uploads"]["received"], dev["uploads"]["missed"]), (0, 0))

    def test_uploads_without_a_number_still_work(self):
        r = self.client.post("/api/device/sync/", {"distance_cm": 10, "soil": [{"channel": 1, "raw": raw_for(60)}]},
                             format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.counts(), (0, 0, 0, 0))


class SimulatedForecastTests(TestCase):
    """The tool for running the proposal's rain scenarios on the real prototype."""

    def setUp(self):
        self.user = make_farmer()
        self.device = make_device(self.user)
        self.field = make_field(self.user, self.device, days=30)

    def test_rain_scenarios_with_a_simulated_forecast(self):
        from io import StringIO

        from django.core.management import call_command

        from irrigation.models import WeatherData
        call_command("simulate_forecast", rain=1, stdout=StringIO())        # 24 mm in 24 h
        self.assertEqual(WeatherData.objects.filter(source="simulated (test)").count(), 24)
        upload(self.device, moisture=40)                                    # needs water, above the 35 % minimum
        self.assertEqual(engine.evaluate_field(self.field).outcome, "postpone")
        call_command("simulate_forecast", rain=0, recheck_now=True, stdout=StringIO())   # the rain did not come
        d = engine.evaluate_field(self.field)
        self.assertEqual((d.trigger_type, d.outcome), ("recheck", "irrigate"))
        call_command("simulate_forecast", clear=True, stdout=StringIO())
        self.assertFalse(WeatherData.objects.filter(source="simulated (test)").exists())
