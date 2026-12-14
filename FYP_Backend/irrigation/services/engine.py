"""Rule-based irrigation decision engine (proposal section 5.4).

A field is evaluated when
  * its soil moisture falls below the stage's trigger      -> trigger "low_moisture"
  * its irrigation schedule is due (interval_days)          -> trigger "schedule"
  * a postponed irrigation is due for re-evaluation         -> trigger "recheck"
  * the farmer asks for irrigation (manual override)        -> trigger "manual"
It is not evaluated while it is being watered, nor for settle_after_watering_min minutes after a run
(irrigation history: the soil sensor needs that long to show the new water).

Outcomes, in the order of proposal Figure 3:
  farmer_check  sensor data missing or implausible (alert; the farmer decides)
  not_needed    soil already moist enough
  postpone      significant rain forecast AND moisture still above the stage minimum
                (never on a re-check: if the rain did not come, irrigation proceeds)
  blocked       reservoir at or below its critical level
  irrigate      a pump command is queued; one pump runs at a time per device

An automatic run stops when its time is up, or earlier when a valid soil reading reaches the stage's
target moisture (the upper limit of Figure 3; see stop_at_target), or when the tank becomes critical.

Every decision is saved with its inputs and reason so the dashboard can explain it.
"""
import logging
from dataclasses import dataclass
from datetime import datetime, time, timedelta

from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from irrigation.models import (
    IrrigationCommand, IrrigationDecision, IrrigationEvent, IrrigationSchedule,
    Notification, SensorReading, SoilReading,
)

from . import calculations as calc
from .config import get_setting
from .notify import notify
from .weather import forecast_rain_mm

log = logging.getLogger(__name__)

Outcome = IrrigationDecision.Outcome
Trigger = IrrigationDecision.TriggerType
ACTIVE = [IrrigationCommand.Status.PENDING, IrrigationCommand.Status.SENT]


class IrrigationError(Exception):
    """Raised for manual requests that cannot be carried out (message is shown to the farmer)."""


# ---------------------------------------------------------------- inputs
@dataclass
class Snapshot:
    stage: object
    rule: object
    moisture: float | None
    sensor_problem: str | None
    reservoir_pct: float | None
    reservoir_critical: bool
    forecast_rain: float | None
    problem_info: dict | None = None   # the sensor problem as values: {"code": ..., ...}


def latest_soil(field):
    return (SoilReading.objects.select_related("sensor_reading")
            .filter(field=field).order_by("-sensor_reading__recorded_at", "-id").first())


def latest_device_reading(device):
    return SensorReading.objects.filter(device=device).order_by("-recorded_at", "-id").first()


def sensor_status_info(field, now):
    """(moisture %, problem text or None, problem as values or None)."""
    soil = latest_soil(field)
    if soil is None:
        return None, "No soil reading has been received for this field", {"code": "no_reading"}
    age = (now - soil.sensor_reading.recorded_at).total_seconds()
    if age > get_setting("sensor_stale_after_s"):
        minutes = int(age // 60)
        return (None, f"The last soil reading is {minutes} min old (device offline or sensor fault)",
                {"code": "stale", "minutes": minutes})
    if not soil.is_valid or soil.moisture_pct is None:
        dry, wet = calc.soil_calibration(field)
        problem = calc.soil_raw_problem(soil.raw_value, dry, wet) or "implausible value"
        info = calc.soil_raw_problem_info(soil.raw_value, dry, wet) or {"code": "implausible"}
        return None, f"Soil sensor reading is implausible: {problem}", info
    return float(soil.moisture_pct), None, None


def sensor_status(field, now):
    """(moisture %, problem text or None)."""
    moisture, problem, _ = sensor_status_info(field, now)
    return moisture, problem


def reservoir_status(device):
    """(level %, is_critical). Unknown level (not calibrated / no echo) is not treated as critical."""
    reading = latest_device_reading(device)
    level = reading.reservoir_level_pct if reading else None
    return level, (level is not None and level <= device.critical_level_pct)


def take_snapshot(field, stage, now):
    moisture, problem, info = sensor_status_info(field, now)
    level, critical = reservoir_status(field.device)
    return Snapshot(
        stage=stage, rule=stage.irrigation_rule, moisture=moisture, sensor_problem=problem,
        reservoir_pct=level, reservoir_critical=critical,
        forecast_rain=forecast_rain_mm(field.owner, now=now), problem_info=info,
    )


def has_active_command(field):
    return IrrigationCommand.objects.filter(field=field, status__in=ACTIVE).exists()


def last_irrigation_end(field):
    return (IrrigationEvent.objects.filter(field=field, result__in=["completed", "stopped"])
            .order_by("-started_at").values_list("ended_at", flat=True).first())


def settling_until(field, now):
    """End of the wait after the last run (the soil sensor needs time to show the new water), or None."""
    last = last_irrigation_end(field)
    if last is None:
        return None
    until = last + timedelta(minutes=get_setting("settle_after_watering_min"))
    return until if now < until else None


def stage_start_datetime(field, stage):
    day = field.planting_date + timedelta(days=stage.start_day)
    return timezone.make_aware(datetime.combine(day, time(0, 0)))


def update_schedule(field, schedule, stage, rule, now):
    """Keep schedule.next_due_at in line with the current stage's interval."""
    if not rule.irrigation_allowed or rule.interval_days is None:
        if schedule.next_due_at is not None:
            schedule.next_due_at = None
            schedule.save(update_fields=["next_due_at", "updated_at"])
        return
    if schedule.next_due_at is None:
        last = last_irrigation_end(field)
        if last:
            schedule.next_due_at = last + timedelta(days=rule.interval_days)
        else:
            schedule.next_due_at = stage_start_datetime(field, stage)
        schedule.save(update_fields=["next_due_at", "updated_at"])


def _recent_same_decision(field, outcome, now):
    since = now - timedelta(minutes=get_setting("decision_repeat_min"))
    return IrrigationDecision.objects.filter(field=field, outcome=outcome, decided_at__gte=since).exists()


# ---------------------------------------------------------------- automatic evaluation
def evaluate_field(field, now=None):
    """Evaluate one field. Returns the saved IrrigationDecision, or None when nothing triggered."""
    now = now or timezone.now()
    if not field.is_active or field.device_id is None or field.channel is None:
        return None
    stage = calc.current_stage(field, timezone.localdate(now))
    if stage is None:
        return None
    if not hasattr(stage, "irrigation_rule"):
        notify(field.owner, Notification.Type.RULE_MISSING, Notification.Severity.WARNING,
               f"{field.name} is in the {stage.name} stage, which has no irrigation rule, so it is not watered "
               "automatically. Add the rule in the admin pages (Irrigation rules).", field=field, now=now,
               params={"field": field.name, "stage": stage.name, "crop": field.crop.name})
        return None
    rule = stage.irrigation_rule
    if has_active_command(field) or settling_until(field, now):
        return None

    schedule, _ = IrrigationSchedule.objects.get_or_create(field=field)
    update_schedule(field, schedule, stage, rule, now)
    if not rule.irrigation_allowed:
        if schedule.postponed_until:
            schedule.postponed_until = None
            schedule.save(update_fields=["postponed_until", "updated_at"])
        return None

    snap = take_snapshot(field, stage, now)
    trig_pct, min_pct, target_pct = (float(rule.moisture_trigger_pct), float(rule.moisture_min_pct),
                                     float(rule.moisture_target_pct))
    sensor_ok = snap.sensor_problem is None
    schedule_due = schedule.next_due_at is not None and now >= schedule.next_due_at

    # ---- which trigger (if any)?
    if schedule.postponed_until and now < schedule.postponed_until:
        if sensor_ok and snap.moisture < min_pct:
            trigger = Trigger.LOW_MOISTURE          # soil fell below the minimum while waiting for rain
        else:
            return None                             # still waiting for the forecast rain
    elif schedule.postponed_until:
        trigger = Trigger.RECHECK
    elif sensor_ok and snap.moisture < trig_pct:
        trigger = Trigger.LOW_MOISTURE
    elif schedule_due:
        trigger = Trigger.SCHEDULE
    else:
        if not sensor_ok:
            notify(field.owner, Notification.Type.SENSOR_FAULT, Notification.Severity.WARNING,
                   f"{field.name}: {snap.sensor_problem}.", field=field, now=now,
                   params={"kind": "sensor", "field": field.name, "problem": snap.problem_info, "paused": False})
        return None

    return _decide(field, schedule, snap, trigger, now, trig_pct, min_pct, target_pct, schedule_due)


def _decide(field, schedule, snap, trigger, now, trig_pct, min_pct, target_pct, schedule_due):
    rule = snap.rule
    base = dict(field=field, decided_at=now, trigger_type=trigger, growth_stage=snap.stage,
                moisture_pct=snap.moisture, reservoir_level_pct=snap.reservoir_pct,
                forecast_rain_mm=snap.forecast_rain)
    day = calc.days_since_planting(field, timezone.localdate(now))
    stage_txt = f"{snap.stage.name} (day {day})"
    # the explanation as values (the dashboard words it in English or Urdu)
    info = {"stage": snap.stage.name, "day": day, "trigger_pct": trig_pct, "min_pct": min_pct,
            "target_pct": target_pct, "interval_days": rule.interval_days, "moisture_pct": snap.moisture,
            "reservoir_pct": snap.reservoir_pct, "rain_mm": snap.forecast_rain}

    if trigger == Trigger.RECHECK:
        schedule.postponed_until = None
        schedule.save(update_fields=["postponed_until", "updated_at"])

    # 1. sensor problem -> the farmer decides
    if snap.sensor_problem:
        if _recent_same_decision(field, Outcome.FARMER_CHECK, now):
            return None
        notify(field.owner, Notification.Type.SENSOR_FAULT, Notification.Severity.WARNING,
               f"{field.name}: {snap.sensor_problem}. Automatic irrigation is paused; check the sensor "
               "or irrigate manually.", field=field, now=now,
               params={"kind": "sensor", "field": field.name, "problem": snap.problem_info, "paused": True})
        return IrrigationDecision.objects.create(
            outcome=Outcome.FARMER_CHECK,
            reason=f"{snap.sensor_problem}. Stage {stage_txt}. Automatic irrigation needs a valid reading.",
            params={**info, "kind": "sensor_problem", "problem": snap.problem_info}, **base)

    m = snap.moisture
    needed = m < trig_pct or (schedule_due and m < target_pct)

    # 2. soil already moist
    if not needed:
        if schedule_due:
            schedule.next_due_at = now + timedelta(days=rule.interval_days)
            schedule.save(update_fields=["next_due_at", "updated_at"])
        why = "the expected rain came or the soil stayed moist" if trigger == Trigger.RECHECK else "the soil is moist enough"
        return IrrigationDecision.objects.create(
            outcome=Outcome.NOT_NEEDED,
            params={**info, "kind": "rain_came" if trigger == Trigger.RECHECK else "moist_enough",
                    "schedule_due": bool(schedule_due)},
            reason=f"Moisture {m:.1f}% is not below the {trig_pct:.0f}% trigger"
                   f"{' and the schedule target ' + format(target_pct, '.0f') + '% is met' if schedule_due else ''}: "
                   f"{why}. Stage {stage_txt}.",
            **base)

    # 3. significant rain forecast and soil not yet below the minimum -> postpone
    significant = get_setting("significant_rain_mm")
    if (trigger != Trigger.RECHECK and snap.forecast_rain is not None
            and snap.forecast_rain >= significant and m >= min_pct):
        hours = get_setting("postpone_hours")
        schedule.postponed_until = now + timedelta(hours=hours)
        schedule.save(update_fields=["postponed_until", "updated_at"])
        notify(field.owner, Notification.Type.IRRIGATION_POSTPONED, Notification.Severity.INFO,
               f"Irrigation of {field.name} postponed for {hours} h: {snap.forecast_rain:.1f} mm of rain forecast.",
               field=field, now=now,
               params={"field": field.name, "hours": hours, "rain_mm": snap.forecast_rain,
                       "until": timezone.localtime(schedule.postponed_until).isoformat()})
        return IrrigationDecision.objects.create(
            outcome=Outcome.POSTPONE,
            params={**info, "kind": "rain_expected", "significant_mm": significant,
                    "rain_hours": get_setting("rain_forecast_hours"), "postpone_hours": hours,
                    "recheck_at": timezone.localtime(schedule.postponed_until).isoformat()},
            reason=f"{snap.forecast_rain:.1f} mm rain forecast in the next {get_setting('rain_forecast_hours')} h "
                   f"(significant: {significant:g} mm) and moisture {m:.1f}% is above the {min_pct:.0f}% minimum. "
                   f"Re-check at {timezone.localtime(schedule.postponed_until):%d %b %H:%M}. Stage {stage_txt}.",
            **base)

    # 4. reservoir critical -> blocked
    if snap.reservoir_critical:
        if _recent_same_decision(field, Outcome.BLOCKED, now):
            return None
        notify(field.owner, Notification.Type.RESERVOIR_CRITICAL, Notification.Severity.CRITICAL,
               f"Irrigation of {field.name} is blocked: reservoir at {snap.reservoir_pct:.0f}%. Refill the tank.",
               field=field, now=now,
               params={"kind": "blocked", "field": field.name, "level_pct": snap.reservoir_pct})
        return IrrigationDecision.objects.create(
            outcome=Outcome.BLOCKED,
            params={**info, "kind": "reservoir_critical", "critical_pct": field.device.critical_level_pct},
            reason=f"Moisture {m:.1f}% needs water, but the reservoir is at {snap.reservoir_pct:.0f}% "
                   f"(critical level {field.device.critical_level_pct}%). Stage {stage_txt}.",
            **base)

    # 5. irrigate
    litres = calc.water_litres(rule.water_mm, field.area_m2)
    seconds = calc.pump_seconds(litres, field.pump_flow_ml_s)
    if seconds is None:
        if _recent_same_decision(field, Outcome.FARMER_CHECK, now):
            return None
        notify(field.owner, Notification.Type.SENSOR_FAULT, Notification.Severity.WARNING,
               f"{field.name} needs water but its pump flow is not calibrated. Set pump_flow_ml_s or irrigate manually.",
               field=field, now=now, params={"kind": "pump_not_calibrated", "field": field.name})
        return IrrigationDecision.objects.create(
            outcome=Outcome.FARMER_CHECK, water_planned_l=litres,
            params={**info, "kind": "pump_not_calibrated", "litres": litres},
            reason=f"Moisture {m:.1f}% needs {litres} L, but the pump flow (mL/s) for this field is not "
                   f"calibrated, so the run time cannot be worked out. Stage {stage_txt}.",
            **base)
    cap = get_setting("max_pump_run_s")
    capped = seconds > cap
    seconds = min(seconds, cap)
    rain_txt = ("no forecast available" if snap.forecast_rain is None
                else f"{snap.forecast_rain:.1f} mm rain forecast")
    why = {
        Trigger.LOW_MOISTURE: f"moisture {m:.1f}% is below the {trig_pct:.0f}% trigger",
        Trigger.SCHEDULE: f"the schedule is due (every {rule.interval_days} days) and moisture {m:.1f}% "
                          f"is below the {target_pct:.0f}% target",
        Trigger.RECHECK: f"re-check after postponement: moisture {m:.1f}% still needs water",
    }[trigger]
    why_code = {Trigger.LOW_MOISTURE: "below_trigger", Trigger.SCHEDULE: "schedule_due",
                Trigger.RECHECK: "recheck"}[trigger]
    if trigger == Trigger.LOW_MOISTURE and schedule.postponed_until:
        why_code = "below_min_while_waiting"
        why += f" and has fallen under the {min_pct:.0f}% minimum while waiting for rain"
        schedule.postponed_until = None
        schedule.save(update_fields=["postponed_until", "updated_at"])
    with transaction.atomic():
        decision = IrrigationDecision.objects.create(
            outcome=Outcome.IRRIGATE, water_planned_l=litres,
            params={**info, "kind": why_code, "water_mm": float(rule.water_mm), "area_m2": float(field.area_m2),
                    "litres": litres, "seconds": seconds, "capped": capped, "cap_s": cap},
            reason=f"Irrigate: {why}; {rain_txt}; reservoir "
                   f"{'unknown' if snap.reservoir_pct is None else format(snap.reservoir_pct, '.0f') + '%'}. "
                   f"{rule.water_mm} mm x {field.area_m2} m2 = {litres} L, pump {seconds} s"
                   f"{' (capped at the ' + str(cap) + ' s safety limit)' if capped else ''}. Stage {stage_txt}.",
            **base)
        IrrigationCommand.objects.create(
            field=field, decision=decision, source="auto", action="start", duration_s=seconds)
    return decision


def evaluate_device(device, now=None):
    """Evaluate every active field connected to a device."""
    return [d for f in device.fields.filter(is_active=True).select_related("crop", "device", "owner")
            if (d := evaluate_field(f, now)) is not None]


# ---------------------------------------------------------------- manual override
def request_manual_irrigation(field, user, duration_s=None, water_l=None, now=None):
    """Manual start (logged as a decision with trigger 'manual'); still subject to the reservoir check."""
    now = now or timezone.now()
    if field.device_id is None or field.channel is None:
        raise IrrigationError("This field is not connected to a device channel.")
    if has_active_command(field):
        raise IrrigationError("This field already has an irrigation waiting or running.")
    stage = calc.current_stage(field, timezone.localdate(now))
    rule = getattr(stage, "irrigation_rule", None) if stage else None
    moisture, _ = sensor_status(field, now)
    level, critical = reservoir_status(field.device)
    base = dict(field=field, decided_at=now, trigger_type=Trigger.MANUAL, growth_stage=stage,
                moisture_pct=moisture, reservoir_level_pct=level,
                forecast_rain_mm=forecast_rain_mm(field.owner, now=now))
    if critical:
        IrrigationDecision.objects.create(
            outcome=Outcome.BLOCKED, reason=f"Manual request by {user.username} refused: reservoir at {level:.0f}% "
                                            f"(critical level {field.device.critical_level_pct}%).",
            params={"kind": "manual_refused", "user": user.username, "reservoir_pct": level,
                    "critical_pct": field.device.critical_level_pct}, **base)
        raise IrrigationError(f"Reservoir is at {level:.0f}% (critical). Refill it before irrigating.")

    flow = field.pump_flow_ml_s
    if duration_s:
        seconds = int(duration_s)
        litres = calc.litres_from_seconds(seconds, flow)
    else:
        if water_l is None and rule is not None:
            water_l = calc.water_litres(rule.water_mm, field.area_m2)
        if water_l is None:
            raise IrrigationError("Give duration_s or water_l.")
        litres = round(float(water_l), 2)
        seconds = calc.pump_seconds(litres, flow)
        if seconds is None:
            raise IrrigationError("Pump flow is not calibrated for this field; give duration_s instead.")
    if seconds <= 0:
        raise IrrigationError("duration_s must be more than 0.")
    seconds = min(seconds, get_setting("max_pump_run_s"))
    with transaction.atomic():
        decision = IrrigationDecision.objects.create(
            outcome=Outcome.IRRIGATE, water_planned_l=litres,
            params={"kind": "manual", "user": user.username, "seconds": seconds, "litres": litres,
                    "moisture_pct": moisture, "reservoir_pct": level},
            reason=f"Manual irrigation requested by {user.username}: pump {seconds} s"
                   f"{'' if litres is None else f' (about {litres} L)'}.", **base)
        command = IrrigationCommand.objects.create(
            field=field, decision=decision, requested_by=user, source="manual", action="start",
            duration_s=seconds)
    return command


def request_stop(field, user, now=None):
    """Cancel a queued start, or send a stop to a running pump."""
    now = now or timezone.now()
    pending = IrrigationCommand.objects.filter(field=field, action="start", status="pending")
    running = IrrigationCommand.objects.filter(field=field, action="start", status="sent").first()
    if running:
        if IrrigationCommand.objects.filter(field=field, action="stop", status__in=ACTIVE).exists():
            raise IrrigationError("A stop has already been sent.")
        return IrrigationCommand.objects.create(field=field, requested_by=user, source="manual", action="stop",
                                                reason="farmer")
    if pending.exists():
        pending.update(status="cancelled", completed_at=now)
        return None
    raise IrrigationError("Nothing is running or waiting for this field.")


# ---------------------------------------------------------------- upper moisture limit (Figure 3)
def stop_at_target(device, now=None):
    """Stop automatic runs whose soil has reached the stage's target moisture (the upper limit).

    Only readings taken after the pump started count, and only valid ones (pump noise can spoil a
    reading). Runs started by the farmer ("Water now") are left to run for the time the farmer chose.
    Returns the stop commands created."""
    now = now or timezone.now()
    stops = []
    running = IrrigationCommand.objects.select_related("field", "field__crop").filter(
        field__device=device, action="start", status="sent", source="auto")
    for cmd in running:
        field = cmd.field
        # one stop per run; sent again only if the run is still going 30 s later (the reply may have been lost)
        if IrrigationCommand.objects.filter(field=field, action="stop", created_at__gte=cmd.created_at).filter(
                Q(status__in=ACTIVE) | Q(created_at__gte=now - timedelta(seconds=30))).exists():
            continue
        soil = latest_soil(field)
        if (soil is None or not soil.is_valid or soil.moisture_pct is None or cmd.sent_at is None
                or soil.sensor_reading.recorded_at <= cmd.sent_at):
            continue
        stage = calc.current_stage(field, timezone.localdate(now))
        rule = getattr(stage, "irrigation_rule", None) if stage else None
        if rule is None or soil.moisture_pct < float(rule.moisture_target_pct):
            continue
        stops.append(IrrigationCommand.objects.create(field=field, source="auto", action="stop",
                                                      reason="target_reached"))
    return stops


def needs_water_alert(field, now=None):
    """Automatic watering is off for this field (the farmer waters it), but its soil is below the stage's
    trigger: tell the farmer. Returns the notification, or None."""
    now = now or timezone.now()
    if field.is_active or field.device_id is None or field.channel is None:
        return None
    stage = calc.current_stage(field, timezone.localdate(now))
    rule = getattr(stage, "irrigation_rule", None) if stage else None
    if rule is None or not rule.irrigation_allowed:
        return None
    moisture, problem = sensor_status(field, now)
    trigger = float(rule.moisture_trigger_pct)
    if problem or moisture is None or moisture >= trigger:
        return None
    return notify(field.owner, Notification.Type.NEEDS_WATER, Notification.Severity.WARNING,
                  f"{field.name} needs water: soil moisture {moisture:.1f}% is below the {trigger:.0f}% trigger for "
                  f"the {stage.name} stage. Automatic watering is off for this field, so water it by hand "
                  "(Water now) or switch automatic watering on.", field=field, now=now,
                  params={"field": field.name, "moisture_pct": round(moisture, 1), "trigger_pct": trigger,
                          "stage": stage.name})


# ---------------------------------------------------------------- device side
def next_commands(device, now=None):
    """Commands to hand to the ESP32 now: all stops, plus one start if no pump is running
    (one pump runs at a time). Marks them as sent."""
    now = now or timezone.now()
    out = []
    with transaction.atomic():
        cmds = IrrigationCommand.objects.select_for_update().select_related("field").filter(
            field__device=device, status__in=ACTIVE)
        for stop in [c for c in cmds if c.action == "stop" and c.status == "pending"]:
            stop.status, stop.sent_at, stop.completed_at = "done", now, now
            stop.save(update_fields=["status", "sent_at", "completed_at"])
            out.append(stop)
        running = any(c.action == "start" and c.status == "sent" for c in cmds)
        if not running:
            queued = sorted([c for c in cmds if c.action == "start" and c.status == "pending"],
                            key=lambda c: (c.created_at, c.id))
            if queued:
                start = queued[0]
                start.status, start.sent_at = "sent", now
                start.save(update_fields=["status", "sent_at"])
                out.append(start)
    return out


def complete_command(device, command_id, status, run_s=None, now=None):
    """The ESP32 reports a finished start command. status: done | stopped | failed.
    Creates the irrigation event (water from run time x pump flow) and moves the schedule on."""
    now = now or timezone.now()
    cmd = (IrrigationCommand.objects.select_related("field", "field__owner")
           .filter(id=command_id, field__device=device, action="start").first())
    if cmd is None:
        raise IrrigationError(f"Unknown command {command_id} for this device.")
    if cmd.status not in ACTIVE:
        return cmd  # already finished: repeated report, ignore
    field = cmd.field
    run_s = int(run_s) if run_s is not None else (0 if status == "failed" else cmd.duration_s)
    litres = calc.litres_from_seconds(run_s, field.pump_flow_ml_s)
    result = {"done": "completed", "stopped": "stopped"}.get(status, "failed")
    stop_reason, stop_info = "", {}
    if result == "stopped":
        stop = (IrrigationCommand.objects.filter(field=field, action="stop", created_at__gte=cmd.created_at)
                .order_by("-id").first())
        stop_reason = (stop.reason if stop else "") or ("farmer" if stop and stop.source == "manual" else "")
        if stop is None:
            # No stop was sent, so the ESP32 stopped the pump by itself. It does that only when the tank
            # became critically low (a run cut short by a restart is reported as failed, not stopped).
            stop_reason = "tank_critical"
        if stop_reason == "target_reached":
            soil = latest_soil(field)
            stage = calc.current_stage(field, timezone.localdate(now))
            rule = getattr(stage, "irrigation_rule", None) if stage else None
            stop_info = {"moisture_pct": None if soil is None else soil.moisture_pct,
                         "target_pct": None if rule is None else float(rule.moisture_target_pct)}
    with transaction.atomic():
        cmd.status = "failed" if result == "failed" else "done"
        cmd.completed_at = now
        cmd.save(update_fields=["status", "completed_at"])
        IrrigationEvent.objects.create(
            field=field, command=cmd, source=cmd.source,
            started_at=cmd.sent_at or now - timedelta(seconds=run_s), ended_at=now,
            duration_s=run_s, water_l=litres, result=result, stop_reason=stop_reason)
        if result != "failed":
            schedule, _ = IrrigationSchedule.objects.get_or_create(field=field)
            stage = calc.current_stage(field, timezone.localdate(now))
            rule = getattr(stage, "irrigation_rule", None) if stage else None
            schedule.next_due_at = (now + timedelta(days=rule.interval_days)
                                    if rule and rule.irrigation_allowed and rule.interval_days else None)
            schedule.postponed_until = None
            schedule.save()
    water_txt = "" if litres is None else f" {litres} L"
    if result == "failed":
        notify(field.owner, Notification.Type.IRRIGATION_EVENT, Notification.Severity.WARNING,
               f"Irrigation of {field.name} failed (device reported a failure).", field=field, dedupe=False,
               params={"kind": "failed", "field": field.name, "source": cmd.source})
    else:
        why = {"target_reached": ": the soil reached its target moisture",
               "tank_critical": ": the tank became critically low",
               "farmer": " by the farmer"}.get(stop_reason, "")
        notify(field.owner, Notification.Type.IRRIGATION_EVENT, Notification.Severity.INFO,
               f"{field.name} irrigated:{water_txt} (estimated) in {run_s} s ({cmd.get_source_display().lower()}"
               f"{', stopped early' + why if result == 'stopped' else ''}).", field=field, dedupe=False,
               params={"kind": result, "field": field.name, "litres": litres, "seconds": run_s,
                       "source": cmd.source, "stop_reason": stop_reason, **stop_info})
    return cmd


def expire_commands(now=None):
    """Mark sent start commands as failed when the device never reported back."""
    now = now or timezone.now()
    extra = get_setting("command_timeout_s")
    expired = []
    for cmd in IrrigationCommand.objects.select_related("field", "field__owner").filter(
            action="start", status="sent"):
        if cmd.sent_at and now > cmd.sent_at + timedelta(seconds=(cmd.duration_s or 0) + extra):
            cmd.status, cmd.completed_at = "failed", now
            cmd.save(update_fields=["status", "completed_at"])
            IrrigationEvent.objects.create(field=cmd.field, command=cmd, source=cmd.source,
                                           started_at=cmd.sent_at, ended_at=None, duration_s=None,
                                           water_l=None, result="failed")
            notify(cmd.field.owner, Notification.Type.IRRIGATION_EVENT, Notification.Severity.WARNING,
                   f"No confirmation from the device for the irrigation of {cmd.field.name}; marked as failed.",
                   field=cmd.field, dedupe=False,
                   params={"kind": "no_confirmation", "field": cmd.field.name, "source": cmd.source})
            expired.append(cmd)
    return expired
