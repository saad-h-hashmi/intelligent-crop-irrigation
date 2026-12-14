"""Pure calculations: growth stage, soil moisture %, reservoir %, water and fertilizer amounts."""
import math
from datetime import date

from irrigation.models import GrowthStage

from .config import get_setting

ADC_MAX = 4095  # ESP32 12-bit ADC


# ---------------------------------------------------------------- growth stage
def days_since_planting(field, on_date=None):
    on_date = on_date or date.today()
    return (on_date - field.planting_date).days


def current_stage(field, on_date=None):
    """Stage whose start_day..end_day contains today's day count, or None
    (not planted yet, or crop cycle finished)."""
    day = days_since_planting(field, on_date)
    if day < 0:
        return None
    return (
        GrowthStage.objects.select_related("irrigation_rule")
        .filter(crop_id=field.crop_id, start_day__lte=day, end_day__gte=day)
        .order_by("stage_order")
        .first()
    )


# ---------------------------------------------------------------- soil sensor
def soil_calibration(field):
    """(raw_dry, raw_wet) for a field, falling back to the bench-test defaults."""
    dry = field.soil_raw_dry if field and field.soil_raw_dry else get_setting("default_soil_raw_dry")
    wet = field.soil_raw_wet if field and field.soil_raw_wet else get_setting("default_soil_raw_wet")
    return int(dry), int(wet)


def soil_raw_problem_info(raw, dry, wet):
    """Return {"code": ..., values} if the raw value is implausible, else None.

    Codes: "no_value", "adc_limit" (sensor disconnected or shorted), "out_of_range" (outside calibration)."""
    if raw is None:
        return {"code": "no_value"}
    if raw <= 0 or raw >= ADC_MAX:
        return {"code": "adc_limit", "raw": raw}
    margin = get_setting("sensor_margin_raw")
    low, high = min(dry, wet) - margin, max(dry, wet) + margin
    if raw < low or raw > high:
        return {"code": "out_of_range", "raw": raw, "low": min(dry, wet), "high": max(dry, wet)}
    return None


def soil_raw_problem(raw, dry, wet):
    """Return a short problem text if the raw value is implausible, else None."""
    info = soil_raw_problem_info(raw, dry, wet)
    if info is None:
        return None
    if info["code"] == "no_value":
        return "no value received"
    if info["code"] == "adc_limit":
        return f"raw value {raw} is at the ADC limit (sensor disconnected or shorted?)"
    return f"raw value {raw} is outside the calibrated range {info['low']}-{info['high']}"


def moisture_pct(raw, dry, wet):
    """(dry - raw) / (dry - wet) x 100, limited to 0-100. Raw falls as soil gets wetter."""
    if dry == wet:
        return None
    pct = (dry - raw) / (dry - wet) * 100.0
    return round(max(0.0, min(100.0, pct)), 1)


# ---------------------------------------------------------------- reservoir
def reservoir_pct(distance_cm, device):
    """(empty - d) / (empty - full) x 100, limited to 0-100; None if not calibrated or no echo."""
    empty, full = device.reservoir_empty_cm, device.reservoir_full_cm
    if distance_cm is None or distance_cm <= 0 or empty is None or full is None or empty == full:
        return None
    empty, full = float(empty), float(full)
    pct = (empty - distance_cm) / (empty - full) * 100.0
    return round(max(0.0, min(100.0, pct)), 1)


def reservoir_state(level_pct, device):
    if level_pct is None:
        return "unknown"
    if level_pct <= device.critical_level_pct:
        return "critical"
    if level_pct <= device.low_level_pct:
        return "low"
    return "ok"


# ---------------------------------------------------------------- water / pump
def water_litres(water_mm, area_m2):
    """1 mm of water over 1 m2 = 1 litre."""
    return round(float(water_mm) * float(area_m2), 2)


def pump_seconds(litres, flow_ml_s):
    if not flow_ml_s or float(flow_ml_s) <= 0:
        return None
    return max(1, math.ceil(float(litres) * 1000.0 / float(flow_ml_s)))


def litres_from_seconds(seconds, flow_ml_s):
    if not flow_ml_s or seconds is None:
        return None
    return round(float(seconds) * float(flow_ml_s) / 1000.0, 2)


# ---------------------------------------------------------------- fertilizer
def fertilizer_kg(rate_kg_per_ha, area_m2):
    """rate (kg/ha) x area (m2) / 10 000."""
    return round(float(rate_kg_per_ha) * float(area_m2) / 10000.0, 4)
