from datetime import timedelta

from django.contrib.auth import get_user_model
from django.utils import timezone

from irrigation.models import Crop, Device, FarmerProfile, Field, WeatherData
from irrigation.services import ingest

# Default calibration (bench test): dry 3960, wet 1500 -> moisture % = (3960 - raw) / 2460 * 100
DRY, WET = 3960, 1500


def raw_for(pct):
    return round(DRY - pct / 100 * (DRY - WET))


def make_farmer(username="farmer1"):
    user = get_user_model().objects.create_user(username, password="Strong-pass-123")
    FarmerProfile.objects.create(user=user, location_name="Lahore", latitude=31.5204, longitude=74.3587)
    return user


def make_device(user, key="testkey1"):
    # tank: 30 cm to the water when empty, 5 cm when full
    return Device.objects.create(owner=user, name="ESP32", api_key=key,
                                 reservoir_empty_cm=30, reservoir_full_cm=5, reservoir_capacity_l=10)


def make_field(user, device, crop="Wheat", days=30, channel=1, flow=20, area="0.05", **extra):
    return Field.objects.create(
        owner=user, name=f"{crop} field {channel}", crop=Crop.objects.get(name=crop),
        planting_date=timezone.localdate() - timedelta(days=days), area_m2=area,
        device=device, channel=channel, pump_flow_ml_s=flow, **extra)


def upload(device, moisture=None, raw=None, distance=10.0, channel=1, now=None, temperature=20.0):
    """Store a reading. distance 10 cm -> reservoir 80 %."""
    raw = raw if raw is not None else raw_for(moisture)
    return ingest.store_upload(device, {"temperature_c": temperature, "humidity_pct": 50, "distance_cm": distance,
                                        "soil": [{"channel": channel, "raw": raw}]}, now=now)


def forecast(user, mm_per_hour, hours=24, start=None):
    start = start or timezone.now()
    WeatherData.objects.bulk_create([
        WeatherData(user=user, kind="forecast", valid_for=start + timedelta(hours=h, minutes=30),
                    rain_mm=mm_per_hour, temperature_c=20, humidity_pct=60, source="test")
        for h in range(hours)])
