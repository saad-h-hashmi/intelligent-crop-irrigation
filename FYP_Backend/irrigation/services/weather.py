"""Current weather and hourly forecast from Open-Meteo (free, no API key).

One request per farmer location:
  current = temperature, humidity, precipitation
  hourly  = temperature, humidity, precipitation, precipitation probability (next 48 h)
Times come back in GMT ("2026-12-07T05:00") and are stored as UTC.
"""
import json
import logging
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone as dt_timezone

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from irrigation.models import WeatherData

from .config import get_setting

log = logging.getLogger(__name__)
SOURCE = "Open-Meteo"
RETRY_AFTER_FAILURE = timedelta(minutes=10)
_last_failure = {}  # user id -> time of the last failed fetch (avoids waiting on every page load when offline)


def _fetch_json(lat, lon):
    params = {
        "latitude": f"{float(lat):.4f}",
        "longitude": f"{float(lon):.4f}",
        "current": "temperature_2m,relative_humidity_2m,precipitation",
        "hourly": "temperature_2m,relative_humidity_2m,precipitation,precipitation_probability",
        "forecast_days": 3,
    }
    url = settings.WEATHER_API_URL + "?" + urllib.parse.urlencode(params)
    with urllib.request.urlopen(url, timeout=settings.WEATHER_TIMEOUT_S) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _parse_time(text):
    return datetime.fromisoformat(text).replace(tzinfo=dt_timezone.utc)


def parse_open_meteo(data, now=None):
    """Turn the API JSON into (current_row_dict, [forecast_row_dict, ...]) for the next 48 hours."""
    now = now or timezone.now()
    current = None
    cur = data.get("current") or {}
    if cur.get("time"):
        current = {
            "valid_for": _parse_time(cur["time"]),
            "temperature_c": cur.get("temperature_2m"),
            "humidity_pct": cur.get("relative_humidity_2m"),
            "rain_mm": cur.get("precipitation"),
            "rain_probability_pct": None,
        }
    hourly = data.get("hourly") or {}
    times = hourly.get("time") or []

    def col(key, i):
        values = hourly.get(key) or []
        return values[i] if i < len(values) else None

    forecast = []
    start, end = now - timedelta(hours=1), now + timedelta(hours=48)
    for i, t in enumerate(times):
        valid_for = _parse_time(t)
        if start <= valid_for <= end:
            forecast.append({
                "valid_for": valid_for,
                "temperature_c": col("temperature_2m", i),
                "humidity_pct": col("relative_humidity_2m", i),
                "rain_mm": col("precipitation", i),
                "rain_probability_pct": col("precipitation_probability", i),
            })
    return current, forecast


def last_fetch_time(user):
    return (WeatherData.objects.filter(user=user).order_by("-fetched_at")
            .values_list("fetched_at", flat=True).first())


def is_stale(user, now=None):
    now = now or timezone.now()
    last = last_fetch_time(user)
    return last is None or now - last > timedelta(minutes=get_setting("weather_refresh_min"))


def refresh_weather(user, force=False, now=None, fetch=None):
    """Fetch and store weather for the farmer's location. Returns True if new data was stored.
    `fetch` can be replaced in tests."""
    profile = getattr(user, "farmer_profile", None)
    if not profile or profile.latitude is None or profile.longitude is None:
        return False
    now = now or timezone.now()
    if not force and not is_stale(user, now):
        return False
    failed_at = _last_failure.get(user.id)
    if not force and failed_at and now - failed_at < RETRY_AFTER_FAILURE:
        return False
    try:
        data = (fetch or _fetch_json)(profile.latitude, profile.longitude)
        current, forecast = parse_open_meteo(data, now)
    except Exception as exc:  # network down, API changed, bad JSON ...
        _last_failure[user.id] = now
        log.warning("Weather fetch failed for %s: %s", user, exc)
        return False
    _last_failure.pop(user.id, None)
    with transaction.atomic():
        WeatherData.objects.filter(user=user, kind=WeatherData.Kind.FORECAST).delete()
        if current:
            WeatherData.objects.create(user=user, kind=WeatherData.Kind.CURRENT, source=SOURCE, **current)
        WeatherData.objects.bulk_create(
            [WeatherData(user=user, kind=WeatherData.Kind.FORECAST, source=SOURCE, **row) for row in forecast]
        )
    return True


def forecast_rain_mm(user, hours=None, now=None):
    """Total forecast rain (mm) in the next `hours`, or None if no usable forecast is stored."""
    now = now or timezone.now()
    hours = hours or get_setting("rain_forecast_hours")
    last = last_fetch_time(user)
    if last is None or now - last > timedelta(hours=6):
        return None
    rows = WeatherData.objects.filter(
        user=user, kind=WeatherData.Kind.FORECAST, valid_for__gte=now, valid_for__lt=now + timedelta(hours=hours)
    ).values_list("rain_mm", flat=True)
    rows = list(rows)
    if not rows:
        return None
    return round(sum(r or 0.0 for r in rows), 1)


def latest_current(user):
    return WeatherData.objects.filter(user=user, kind=WeatherData.Kind.CURRENT).order_by("-valid_for").first()


def upcoming_forecast(user, hours=24, now=None):
    now = now or timezone.now()
    return WeatherData.objects.filter(
        user=user, kind=WeatherData.Kind.FORECAST, valid_for__gte=now - timedelta(hours=1),
        valid_for__lt=now + timedelta(hours=hours),
    ).order_by("valid_for")
