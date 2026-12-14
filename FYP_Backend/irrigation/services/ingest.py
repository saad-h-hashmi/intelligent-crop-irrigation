"""Store one ESP32 upload: environment reading, reservoir level and the soil value of each channel."""
from django.db import transaction
from django.utils import timezone

from irrigation.models import IrrigationCommand, Notification, SensorReading, SoilReading

from . import calculations as calc
from .notify import notify


def _num(value):
    try:
        return None if value is None else float(value)
    except (TypeError, ValueError):
        return None


def _lux(value):
    """BH1750 range is 0-65535 lx; anything else (or a failed read sent as -1) is stored as empty."""
    lux = _num(value)
    return lux if lux is not None and 0 <= lux <= 65535 else None


def count_upload(device, seq, now=None):
    """Keep count of the ESP32's numbered uploads (data-transfer reliability, proposal section 5.7).

    Returns "repeat" when this upload was already received (its readings must not be stored twice),
    otherwise "new". Uploads without a number (older firmware) are not counted."""
    if seq is None:
        return "new"
    now = now or timezone.now()
    last = device.sync_seq
    if device.sync_counted_since is None:
        device.sync_counted_since = now
    if last is not None and seq == last:
        device.sync_repeats += 1
        device.save(update_fields=["sync_repeats", "sync_counted_since"])
        return "repeat"
    if last is None:
        pass                                     # first numbered upload since the counters started
    elif seq < last:
        device.sync_restarts += 1                # the ESP32 lost power and counts from 1 again
        device.sync_missed += max(0, seq - 1)
    else:
        device.sync_missed += seq - last - 1     # numbers skipped = uploads that never arrived
    device.sync_received += 1
    device.sync_seq = seq
    device.save(update_fields=["sync_seq", "sync_received", "sync_missed", "sync_restarts", "sync_counted_since"])
    return "new"


def reset_upload_counts(device, now=None):
    """Start counting again (for example at the start of a reliability test)."""
    device.sync_seq = None
    device.sync_received = device.sync_missed = device.sync_repeats = device.sync_restarts = 0
    device.sync_counted_since = now or timezone.now()
    device.save(update_fields=["sync_seq", "sync_received", "sync_missed", "sync_repeats", "sync_restarts",
                               "sync_counted_since"])


def upload_counts(device):
    """The counters as the website shows them; delivered_pct = received / (received + missed)."""
    sent = device.sync_received + device.sync_missed
    return {"received": device.sync_received, "missed": device.sync_missed, "repeats": device.sync_repeats,
            "restarts": device.sync_restarts, "last_seq": device.sync_seq,
            "since": timezone.localtime(device.sync_counted_since) if device.sync_counted_since else None,
            "delivered_pct": round(100 * device.sync_received / sent, 2) if sent else None}


@transaction.atomic
def store_upload(device, data, now=None):
    """data = {"temperature_c", "humidity_pct", "distance_cm", "light_lux", "soil": [{"channel": 1, "raw": 2875}, ...]}"""
    now = now or timezone.now()
    distance = _num(data.get("distance_cm"))
    level = calc.reservoir_pct(distance, device)
    reading = SensorReading.objects.create(
        device=device, recorded_at=now,
        temperature_c=_num(data.get("temperature_c")), humidity_pct=_num(data.get("humidity_pct")),
        reservoir_distance_cm=distance, reservoir_level_pct=level,
        light_lux=_lux(data.get("light_lux")),
    )
    fields = {f.channel: f for f in device.fields.filter(channel__isnull=False)}
    for item in data.get("soil") or []:
        try:
            channel, raw = int(item["channel"]), int(item["raw"])
        except (KeyError, TypeError, ValueError):
            continue
        if not 1 <= channel <= 3:
            continue
        field = fields.get(channel)
        dry, wet = calc.soil_calibration(field)
        problem = calc.soil_raw_problem(raw, dry, wet)
        SoilReading.objects.create(
            sensor_reading=reading, field=field, channel=channel, raw_value=max(0, raw),
            moisture_pct=None if problem else calc.moisture_pct(raw, dry, wet), is_valid=problem is None,
        )
        if problem and field and field.is_active:
            notify(field.owner, Notification.Type.SENSOR_FAULT, Notification.Severity.WARNING,
                   f"{field.name}: soil sensor {problem}.", field=field, now=now,
                   params={"kind": "sensor", "field": field.name, "paused": False,
                           "problem": calc.soil_raw_problem_info(raw, dry, wet)})

    device.last_seen_at = now
    device.save(update_fields=["last_seen_at"])
    _reservoir_alerts(device, level, now)
    return reading


def _reservoir_alerts(device, level, now):
    state = calc.reservoir_state(level, device)
    if state == "critical":
        notify(device.owner, Notification.Type.RESERVOIR_CRITICAL, Notification.Severity.CRITICAL,
               f"Reservoir of {device.name} is critically low ({level:.0f}%). Irrigation is blocked until it is refilled.",
               now=now, params={"kind": "tank", "device": device.name, "level_pct": level})
        # safety: stop a pump that is running from an almost empty tank
        for cmd in IrrigationCommand.objects.filter(field__device=device, action="start", status="sent"):
            if not IrrigationCommand.objects.filter(field=cmd.field, action="stop",
                                                    status__in=["pending", "sent"]).exists():
                IrrigationCommand.objects.create(field=cmd.field, source="auto", action="stop",
                                                 reason="tank_critical")
    elif state == "low":
        notify(device.owner, Notification.Type.RESERVOIR_LOW, Notification.Severity.WARNING,
               f"Reservoir of {device.name} is low ({level:.0f}%).", now=now,
               params={"device": device.name, "level_pct": level})
