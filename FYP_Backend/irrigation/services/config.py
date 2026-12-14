"""Read values from the system_setting table (editable in Django admin)."""
from irrigation.models import SystemSetting

# Fallbacks, used only if a row is missing from system_setting.
DEFAULTS = {
    "significant_rain_mm": 10.0,
    "rain_forecast_hours": 24,
    "postpone_hours": 24,
    "reading_interval_s": 60,
    "device_offline_after_s": 300,
    "max_pump_run_s": 300,
    "sensor_margin_raw": 200,
    "weather_refresh_min": 60,
    "fertilizer_reminder_days_before": 2,
    "default_soil_raw_dry": 3960,
    "default_soil_raw_wet": 1500,
    "sensor_stale_after_s": 180,
    "command_timeout_s": 120,
    "decision_repeat_min": 60,
    "notification_repeat_hours": 6,
    "settle_after_watering_min": 30,
}


def get_setting(name):
    """Return a setting as int or float (whichever its default is)."""
    default = DEFAULTS[name]
    row = SystemSetting.objects.filter(name=name).values_list("value", flat=True).first()
    if row is None:
        return default
    try:
        return type(default)(float(row)) if isinstance(default, int) else float(row)
    except (TypeError, ValueError):
        return default
