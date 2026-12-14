"""Scenario tests for the decision engine (proposal 5.7):
dry soil with no rain forecast, dry soil with significant rain forecast, a postponed irrigation
after which the rain does not occur, a critically low reservoir and a faulty sensor
- plus the other rules of section 5.4."""
from datetime import timedelta

from django.test import TestCase
from django.utils import timezone

from irrigation.models import (
    IrrigationCommand, IrrigationDecision, IrrigationEvent, IrrigationSchedule, Notification,
)
from irrigation.services import engine

from .helpers import forecast, make_device, make_farmer, make_field, upload


class EngineScenarioTests(TestCase):
    def setUp(self):
        self.user = make_farmer()
        self.device = make_device(self.user)
        # Wheat, day 30 = Tillering: trigger 45 %, minimum 35 %, target 85 %, 85 mm, every 35 days
        self.field = make_field(self.user, self.device, days=30)
        self.now = timezone.now()

    def decide(self, now=None):
        return engine.evaluate_field(self.field, now or self.now)

    # ---- scenario 1
    def test_dry_soil_no_rain_irrigates(self):
        upload(self.device, moisture=30)
        d = self.decide()
        self.assertEqual(d.outcome, "irrigate")
        self.assertEqual(d.trigger_type, "low_moisture")
        self.assertEqual(float(d.water_planned_l), 4.25)                # 85 mm x 0.05 m2
        cmd = IrrigationCommand.objects.get(decision=d)
        self.assertEqual((cmd.action, cmd.status, cmd.duration_s), ("start", "pending", 213))

    # ---- scenario 2
    def test_dry_soil_with_significant_rain_is_postponed(self):
        upload(self.device, moisture=40)                                 # below trigger, above minimum
        forecast(self.user, 1.0)                                          # 24 mm in 24 h >= 10 mm
        d = self.decide()
        self.assertEqual(d.outcome, "postpone")
        self.assertEqual(d.forecast_rain_mm, 24.0)
        sched = IrrigationSchedule.objects.get(field=self.field)
        self.assertAlmostEqual((sched.postponed_until - self.now).total_seconds(), 24 * 3600, delta=2)
        self.assertFalse(IrrigationCommand.objects.exists())
        self.assertTrue(Notification.objects.filter(type="irrigation_postponed").exists())
        self.assertIsNone(self.decide(self.now + timedelta(minutes=5)))  # still waiting

    def test_rain_forecast_does_not_postpone_below_minimum(self):
        upload(self.device, moisture=30)                                 # below the 35 % minimum
        forecast(self.user, 1.0)
        self.assertEqual(self.decide().outcome, "irrigate")

    def test_small_rain_forecast_does_not_postpone(self):
        upload(self.device, moisture=40)
        forecast(self.user, 0.2)                                          # 4.8 mm < 10 mm
        self.assertEqual(self.decide().outcome, "irrigate")

    # ---- scenario 3
    def test_postponed_then_rain_does_not_come_irrigates_on_recheck(self):
        upload(self.device, moisture=40)
        forecast(self.user, 1.0)
        self.assertEqual(self.decide().outcome, "postpone")
        later = self.now + timedelta(hours=25)
        upload(self.device, moisture=38, now=later)                       # still dry: rain did not come
        d = self.decide(later)
        self.assertEqual((d.trigger_type, d.outcome), ("recheck", "irrigate"))
        self.assertIsNone(IrrigationSchedule.objects.get(field=self.field).postponed_until)

    def test_postponed_then_rain_came_not_needed(self):
        upload(self.device, moisture=40)
        forecast(self.user, 1.0)
        self.decide()
        later = self.now + timedelta(hours=25)
        upload(self.device, moisture=90, now=later)                       # soil wet after the rain
        d = self.decide(later)
        self.assertEqual((d.trigger_type, d.outcome), ("recheck", "not_needed"))

    def test_soil_falls_below_minimum_during_postponement(self):
        upload(self.device, moisture=40)
        forecast(self.user, 1.0)
        self.decide()
        later = self.now + timedelta(hours=3)
        upload(self.device, moisture=30, now=later)
        self.assertEqual(self.decide(later).outcome, "irrigate")

    # ---- scenario 4
    def test_critical_reservoir_blocks_irrigation(self):
        upload(self.device, moisture=30, distance=28)                     # 8 % <= 10 % critical
        d = self.decide()
        self.assertEqual(d.outcome, "blocked")
        self.assertFalse(IrrigationCommand.objects.exists())
        self.assertTrue(Notification.objects.filter(type="reservoir_critical").exists())
        self.assertIsNone(self.decide(self.now + timedelta(minutes=1)))   # not repeated every minute

    def test_manual_irrigation_also_blocked_by_critical_reservoir(self):
        upload(self.device, moisture=60, distance=28)
        with self.assertRaises(engine.IrrigationError):
            engine.request_manual_irrigation(self.field, self.user, duration_s=30, now=self.now)
        self.assertEqual(IrrigationDecision.objects.get().outcome, "blocked")

    # ---- scenario 5
    def test_faulty_sensor_leaves_decision_to_farmer(self):
        IrrigationSchedule.objects.create(field=self.field, next_due_at=self.now - timedelta(hours=1))
        upload(self.device, raw=4095)                                     # disconnected sensor
        d = self.decide()
        self.assertEqual(d.outcome, "farmer_check")
        self.assertIn("implausible", d.reason)
        self.assertFalse(IrrigationCommand.objects.exists())
        self.assertTrue(Notification.objects.filter(type="sensor_fault").exists())

    def test_missing_sensor_data_leaves_decision_to_farmer(self):
        IrrigationSchedule.objects.create(field=self.field, next_due_at=self.now - timedelta(hours=1))
        upload(self.device, moisture=60, now=self.now - timedelta(minutes=30))   # stale
        d = self.decide()
        self.assertEqual(d.outcome, "farmer_check")
        self.assertIn("min old", d.reason)

    # ---- other rules
    def test_schedule_due_but_soil_moist_is_not_needed_and_rescheduled(self):
        IrrigationSchedule.objects.create(field=self.field, next_due_at=self.now - timedelta(hours=1))
        upload(self.device, moisture=90)
        d = self.decide()
        self.assertEqual((d.trigger_type, d.outcome), ("schedule", "not_needed"))
        due = IrrigationSchedule.objects.get(field=self.field).next_due_at
        self.assertAlmostEqual((due - self.now).total_seconds(), 35 * 86400, delta=2)

    def test_schedule_due_and_below_target_irrigates(self):
        IrrigationSchedule.objects.create(field=self.field, next_due_at=self.now - timedelta(hours=1))
        upload(self.device, moisture=60)                                  # above trigger, below 85 % target
        d = self.decide()
        self.assertEqual((d.trigger_type, d.outcome), ("schedule", "irrigate"))

    def test_first_scheduled_irrigation_due_at_tillering_start(self):
        upload(self.device, moisture=60)
        self.decide()                                                     # day 30, tillering began day 25
        sched = IrrigationSchedule.objects.get(field=self.field)
        self.assertEqual(timezone.localdate(sched.next_due_at),
                         self.field.planting_date + timedelta(days=25))

    def test_moist_soil_and_nothing_due_does_nothing(self):
        IrrigationSchedule.objects.create(field=self.field, next_due_at=self.now + timedelta(days=5))
        upload(self.device, moisture=60)
        self.assertIsNone(self.decide())

    def test_no_irrigation_in_wax_maturity(self):
        wax = make_field(self.user, self.device, days=138, channel=2)    # wheat day 138 = wax maturity
        upload(self.device, moisture=10, channel=2)
        self.assertIsNone(engine.evaluate_field(wax, self.now))

    def test_uncalibrated_pump_asks_farmer(self):
        self.field.pump_flow_ml_s = None
        self.field.save()
        upload(self.device, moisture=30)
        d = self.decide()
        self.assertEqual(d.outcome, "farmer_check")
        self.assertIn("pump flow", d.reason)

    def test_one_pump_at_a_time_and_results(self):
        other = make_field(self.user, self.device, crop="Sugarcane", days=80, channel=2)
        upload(self.device, moisture=20)
        upload(self.device, moisture=20, channel=2)
        engine.evaluate_device(self.device, self.now)
        self.assertEqual(IrrigationCommand.objects.filter(status="pending").count(), 2)
        first = engine.next_commands(self.device, self.now)
        self.assertEqual(len(first), 1)
        self.assertEqual(engine.next_commands(self.device, self.now), [])     # first pump still running
        engine.complete_command(self.device, first[0].id, "done", run_s=first[0].duration_s, now=self.now)
        event = IrrigationEvent.objects.get(command=first[0])
        self.assertEqual(event.result, "completed")
        self.assertEqual(float(event.water_l), round(first[0].duration_s * 20 / 1000, 2))
        second = engine.next_commands(self.device, self.now)
        self.assertEqual(len(second), 1)
        self.assertNotEqual(second[0].field_id, first[0].field_id)
        self.assertTrue(other.id in (first[0].field_id, second[0].field_id))

    def test_unanswered_command_expires(self):
        upload(self.device, moisture=30)
        self.decide()
        cmd = engine.next_commands(self.device, self.now)[0]
        engine.expire_commands(self.now + timedelta(seconds=cmd.duration_s + 121))
        cmd.refresh_from_db()
        self.assertEqual(cmd.status, "failed")
        self.assertEqual(IrrigationEvent.objects.get(command=cmd).result, "failed")

    def test_manual_start_and_stop(self):
        upload(self.device, moisture=60)
        cmd = engine.request_manual_irrigation(self.field, self.user, duration_s=30, now=self.now)
        self.assertEqual((cmd.source, cmd.duration_s), ("manual", 30))
        self.assertEqual(cmd.decision.trigger_type, "manual")
        self.assertIsNone(engine.request_stop(self.field, self.user))            # queued -> cancelled
        cmd.refresh_from_db()
        self.assertEqual(cmd.status, "cancelled")
        cmd2 = engine.request_manual_irrigation(self.field, self.user, duration_s=30, now=self.now)
        engine.next_commands(self.device, self.now)                               # now running
        stop = engine.request_stop(self.field, self.user)
        self.assertEqual(stop.action, "stop")
        sent = engine.next_commands(self.device, self.now)
        self.assertEqual([c.action for c in sent], ["stop"])
        engine.complete_command(self.device, cmd2.id, "stopped", run_s=12, now=self.now)
        self.assertEqual(IrrigationEvent.objects.get(command=cmd2).result, "stopped")

    def test_completed_irrigation_sets_next_due(self):
        upload(self.device, moisture=30)
        self.decide()
        cmd = engine.next_commands(self.device, self.now)[0]
        engine.complete_command(self.device, cmd.id, "done", run_s=cmd.duration_s, now=self.now)
        due = IrrigationSchedule.objects.get(field=self.field).next_due_at
        self.assertAlmostEqual((due - self.now).total_seconds(), 35 * 86400, delta=2)
