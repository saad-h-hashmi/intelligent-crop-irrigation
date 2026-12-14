"""Work done on a timer by `python manage.py run_scheduler` (and partly on each device sync)."""
import logging
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.utils import timezone

from irrigation.models import Device, Field, Notification

from . import engine, fertilizer, weather
from .config import get_setting
from .notify import notify

log = logging.getLogger(__name__)


def check_devices(now=None):
    """Warn when a device has stopped sending data."""
    now = now or timezone.now()
    limit = timedelta(seconds=get_setting("device_offline_after_s"))
    for device in Device.objects.select_related("owner"):
        if device.last_seen_at and now - device.last_seen_at > limit and device.fields.filter(is_active=True).exists():
            notify(device.owner, Notification.Type.SENSOR_FAULT, Notification.Severity.WARNING,
                   f"{device.name} has sent no data since {timezone.localtime(device.last_seen_at):%d %b %H:%M}.",
                   now=now, params={"kind": "device_silent", "device": device.name,
                                    "since": timezone.localtime(device.last_seen_at).isoformat()})


def check_forecast(user, now=None):
    """Warn when watering decisions are being made without a rain forecast. Returns the notification or None."""
    now = now or timezone.now()
    if weather.forecast_rain_mm(user, now=now) is not None:
        return None
    profile = getattr(user, "farmer_profile", None)
    if not profile or profile.latitude is None or profile.longitude is None:
        return notify(user, Notification.Type.WEATHER_UNAVAILABLE, Notification.Severity.WARNING,
                      "Set your farm's location in Settings so the rain forecast can be fetched. Until then, "
                      "watering decisions are made without it.", now=now, params={"kind": "no_location"})
    return notify(user, Notification.Type.WEATHER_UNAVAILABLE, Notification.Severity.WARNING,
                  "The rain forecast could not be fetched (check the laptop's internet connection). Watering "
                  "decisions are going ahead without it.", now=now, params={"kind": "fetch_failed"})


def run_once(now=None):
    """One pass of every periodic job. Returns a short summary dict."""
    now = now or timezone.now()
    summary = {"expired_commands": len(engine.expire_commands(now))}
    check_devices(now)

    users = get_user_model().objects.filter(fields__is_active=True).distinct()
    summary["weather_refreshed"] = sum(1 for u in users if weather.refresh_weather(u, now=now))
    summary["forecast_alerts"] = sum(1 for u in users if check_forecast(u, now))

    new_doses, decisions = 0, 0
    for field in Field.objects.filter(is_active=True).select_related("crop", "device", "owner"):
        new_doses += len(fertilizer.refresh_reminders(field, timezone.localdate(now)))
        if engine.evaluate_field(field, now):
            decisions += 1
    # fields the farmer waters by hand (automatic watering off): still warn when they get dry
    summary["needs_water_alerts"] = sum(
        1 for field in Field.objects.filter(is_active=False, device__isnull=False, channel__isnull=False)
        .select_related("crop", "device", "owner") if engine.needs_water_alert(field, now))
    summary.update(fertilizer_reminders=new_doses, decisions=decisions)
    return summary
