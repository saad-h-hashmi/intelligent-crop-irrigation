"""Read-only summaries for the dashboard (field status, device status, water use, history series)."""
from collections import defaultdict
from datetime import timedelta

from django.utils import timezone

from irrigation.models import (
    IrrigationCommand, IrrigationDecision, IrrigationEvent, IrrigationSchedule, SensorReading, SoilReading,
)

from . import calculations as calc
from .config import get_setting
from .engine import ACTIVE, latest_soil, settling_until


def _t(dt):
    """Datetimes in Pakistan local time (+05:00), the same as the serializers return."""
    return timezone.localtime(dt) if dt else None


def _rule_dict(rule):
    if rule is None:
        return None
    return {
        "irrigation_allowed": rule.irrigation_allowed,
        "moisture_trigger_pct": float(rule.moisture_trigger_pct),
        "moisture_min_pct": float(rule.moisture_min_pct),
        "moisture_target_pct": float(rule.moisture_target_pct),
        "interval_days": rule.interval_days,
        "water_mm": float(rule.water_mm),
    }


def field_status(field, now=None):
    now = now or timezone.now()
    today = timezone.localdate(now)
    day = calc.days_since_planting(field, today)
    stage = calc.current_stage(field, today)
    rule = getattr(stage, "irrigation_rule", None) if stage else None
    rule_d = _rule_dict(rule)
    if rule_d:
        rule_d["water_per_irrigation_l"] = calc.water_litres(rule.water_mm, field.area_m2)
        rule_d["pump_seconds"] = calc.pump_seconds(rule_d["water_per_irrigation_l"], field.pump_flow_ml_s)

    soil = latest_soil(field)
    stale = soil is None or (now - soil.sensor_reading.recorded_at).total_seconds() > get_setting("sensor_stale_after_s")
    schedule = IrrigationSchedule.objects.filter(field=field).first()
    active = IrrigationCommand.objects.filter(field=field, status__in=ACTIVE, action="start").order_by("-id").first()
    last_event = IrrigationEvent.objects.filter(field=field).order_by("-started_at").first()
    last_decision = IrrigationDecision.objects.filter(field=field).order_by("-decided_at", "-id").first()

    if day < 0:
        phase = "not_planted"
    elif stage is None:
        phase = "cycle_finished"
    else:
        phase = "growing"
    return {
        "id": field.id,
        "name": field.name,
        "crop": {"id": field.crop_id, "name": field.crop.name, "total_days": field.crop.total_days},
        "planting_date": field.planting_date,
        "area_m2": float(field.area_m2),
        "soil_type": field.soil_type,
        "soil_fertility": field.soil_fertility,
        "device": field.device_id,
        "channel": field.channel,
        "is_active": field.is_active,
        "days_since_planting": day,
        "phase": phase,
        "stage": None if stage is None else {
            "id": stage.id, "name": stage.name, "order": stage.stage_order,
            "start_day": stage.start_day, "end_day": stage.end_day,
            "days_left_in_stage": stage.end_day - day,
        },
        "irrigation_rule": rule_d,
        "moisture": None if soil is None else {
            "moisture_pct": soil.moisture_pct, "raw": soil.raw_value, "is_valid": soil.is_valid,
            "recorded_at": _t(soil.sensor_reading.recorded_at), "stale": stale,
        },
        "calibrated": {"soil": bool(field.soil_raw_dry and field.soil_raw_wet), "pump": bool(field.pump_flow_ml_s)},
        "schedule": {
            "next_due_at": _t(schedule.next_due_at) if schedule else None,
            "postponed_until": _t(schedule.postponed_until) if schedule else None,
            # after a run, automatic watering waits until then so the soil sensor can show the new water
            "settling_until": _t(settling_until(field, now)) if field.is_active else None,
        },
        "active_command": None if active is None else {
            "id": active.id, "status": active.status, "source": active.source,
            "duration_s": active.duration_s, "created_at": _t(active.created_at), "sent_at": _t(active.sent_at),
        },
        "last_irrigation": None if last_event is None else {
            "started_at": _t(last_event.started_at), "ended_at": _t(last_event.ended_at),
            "water_l": last_event.water_l, "duration_s": last_event.duration_s, "result": last_event.result,
            "source": last_event.source, "stop_reason": last_event.stop_reason,
        },
        "last_decision": None if last_decision is None else {
            "id": last_decision.id, "decided_at": _t(last_decision.decided_at),
            "trigger_type": last_decision.trigger_type, "outcome": last_decision.outcome,
            "reason": last_decision.reason, "params": last_decision.params,
        },
    }


def device_status(device, now=None):
    now = now or timezone.now()
    reading = SensorReading.objects.filter(device=device).order_by("-recorded_at", "-id").first()
    online = bool(device.last_seen_at and (now - device.last_seen_at).total_seconds()
                  <= get_setting("device_offline_after_s"))
    level = reading.reservoir_level_pct if reading else None
    return {
        "id": device.id,
        "name": device.name,
        "online": online,
        "last_seen_at": _t(device.last_seen_at),
        "latest": None if reading is None else {
            "recorded_at": _t(reading.recorded_at),
            "temperature_c": reading.temperature_c,
            "humidity_pct": reading.humidity_pct,
            "light_lux": reading.light_lux,
            "reservoir_distance_cm": reading.reservoir_distance_cm,
            "reservoir_level_pct": level,
            "reservoir_litres": (round(level / 100 * float(device.reservoir_capacity_l), 2)
                                 if level is not None and device.reservoir_capacity_l else None),
        },
        "reservoir_state": calc.reservoir_state(level, device),
        "reservoir_calibrated": device.reservoir_empty_cm is not None and device.reservoir_full_cm is not None,
        "low_level_pct": device.low_level_pct,
        "critical_level_pct": device.critical_level_pct,
    }


def _thin(rows, max_points=500):
    if len(rows) <= max_points:
        return rows
    step = len(rows) / max_points
    return [rows[int(i * step)] for i in range(max_points)]


def field_readings(field, hours, now=None):
    now = now or timezone.now()
    qs = (SoilReading.objects.filter(field=field, sensor_reading__recorded_at__gte=now - timedelta(hours=hours))
          .select_related("sensor_reading").order_by("sensor_reading__recorded_at"))
    rows = [{"time": _t(s.sensor_reading.recorded_at), "moisture_pct": s.moisture_pct, "raw": s.raw_value,
             "is_valid": s.is_valid} for s in qs]
    return _thin(rows)


def device_readings(device, hours, now=None):
    now = now or timezone.now()
    qs = SensorReading.objects.filter(device=device, recorded_at__gte=now - timedelta(hours=hours)).order_by("recorded_at")
    rows = [{"time": _t(r.recorded_at), "temperature_c": r.temperature_c, "humidity_pct": r.humidity_pct,
             "light_lux": r.light_lux,
             "reservoir_distance_cm": r.reservoir_distance_cm, "reservoir_level_pct": r.reservoir_level_pct,
             "soil": {s.channel: s.raw_value for s in r.soil_readings.all()}}
            for r in qs.prefetch_related("soil_readings")]
    return _thin(rows)


def water_usage(user, days, field_id=None, now=None):
    """Litres per field per day and per ISO week (grouped in Python, in Pakistan local time)."""
    now = now or timezone.now()
    start = timezone.localdate(now) - timedelta(days=days - 1)
    events = IrrigationEvent.objects.select_related("field").filter(
        field__owner=user, water_l__isnull=False, started_at__gte=now - timedelta(days=days + 1))
    if field_id:
        events = events.filter(field_id=field_id)
    per_day = defaultdict(float)
    per_week = defaultdict(float)
    totals = defaultdict(float)
    names = {}
    for e in events:
        d = timezone.localdate(e.ended_at or e.started_at)
        if d < start:
            continue
        litres = float(e.water_l)
        per_day[(d, e.field_id)] += litres
        y, w, _ = d.isocalendar()
        per_week[(f"{y}-W{w:02d}", e.field_id)] += litres
        totals[e.field_id] += litres
        names[e.field_id] = e.field.name
    return {
        "from": start,
        "to": timezone.localdate(now),
        "daily": [{"date": d, "field": f, "field_name": names[f], "water_l": round(v, 2)}
                  for (d, f), v in sorted(per_day.items())],
        "weekly": [{"week": wk, "field": f, "field_name": names[f], "water_l": round(v, 2)}
                   for (wk, f), v in sorted(per_week.items())],
        "totals": [{"field": f, "field_name": names[f], "water_l": round(v, 2)} for f, v in sorted(totals.items())],
        "total_l": round(sum(totals.values()), 2),
    }
