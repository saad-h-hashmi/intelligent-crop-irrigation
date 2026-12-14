import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import os, django, datetime
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "backend.settings")
django.setup()
from django.db import transaction, connection, IntegrityError
from django.contrib.auth.models import User
from django.utils import timezone
from irrigation.models import *

class Rollback(Exception): pass
try:
  with transaction.atomic():
    u = User.objects.create_user("smoke", password="x")
    FarmerProfile.objects.create(user=u, location_name="Lahore")
    d = Device.objects.create(owner=u, name="ESP32", api_key="k1")
    today = datetime.date.today()
    wheat = Crop.objects.get(name="Wheat"); rice = Crop.objects.get(name="Rice (Basmati)")
    f1 = Field.objects.create(owner=u, name="F1", crop=wheat, planting_date=today-datetime.timedelta(days=30), area_m2=0.05, soil_fertility="medium", device=d, channel=1)
    f2 = Field.objects.create(owner=u, name="F2", crop=rice, planting_date=today-datetime.timedelta(days=40), area_m2=10000, soil_fertility="low", device=d, channel=2)
    IrrigationSchedule.objects.create(field=f1)
    sr = SensorReading.objects.create(device=d, temperature_c=18.5, humidity_pct=60, reservoir_distance_cm=12, reservoir_level_pct=70)
    SoilReading.objects.create(sensor_reading=sr, field=f1, channel=1, raw_value=2900, moisture_pct=38.2)
    stage = GrowthStage.objects.get(crop=wheat, start_day__lte=30, end_day__gte=30)
    dec = IrrigationDecision.objects.create(field=f1, trigger_type="low_moisture", growth_stage=stage, moisture_pct=38.2, outcome="irrigate", reason="test", water_planned_l=4.25)
    cmd = IrrigationCommand.objects.create(field=f1, decision=dec, source="auto", duration_s=120)
    IrrigationEvent.objects.create(field=f1, command=cmd, source="auto", started_at=timezone.now(), duration_s=120, water_l=4.1)
    rule = FertilizerRule.objects.filter(growth_stage__crop=wheat, soil_fertility="medium").first()
    FertilizerApplication.objects.create(field=f1, fertilizer_rule=rule, due_date=today, recommended_kg=0.9)
    Notification.objects.create(user=u, field=f1, type="fertilizer_due", severity="info", message="test")
    WeatherData.objects.create(user=u, kind="forecast", valid_for=timezone.now(), rain_mm=2.0, source="test")
    print("stage for wheat day 30:", stage.name, "| rule:", stage.irrigation_rule.moisture_trigger_pct, stage.irrigation_rule.interval_days)
    with connection.cursor() as c:
        c.execute("SELECT field_name, crop, days_since_planting, current_stage, moisture_trigger_pct, interval_days, water_per_irrigation_l FROM v_field_current_stage")
        for row in c.fetchall(): print("VIEW stage:", row)
        c.execute("SELECT field_name, fertilizer_name, rate_kg_per_ha, due_date, recommended_kg FROM v_fertilizer_plan ORDER BY field_id, due_date")
        for row in c.fetchall(): print("VIEW fert:", row)
    # constraint checks
    for label, fn in [
        ("channel 4", lambda: Field.objects.create(owner=u, name="bad", crop=wheat, planting_date=today, area_m2=1, device=d, channel=4)),
        ("duplicate device+channel", lambda: Field.objects.create(owner=u, name="dup", crop=wheat, planting_date=today, area_m2=1, device=d, channel=1)),
        ("rule min>trigger", lambda: IrrigationRule.objects.filter(pk=stage.irrigation_rule.pk).update(moisture_min_pct=90)),
    ]:
        try:
            with transaction.atomic(): fn()
            print("NOT rejected:", label)
        except IntegrityError as e:
            print("rejected OK:", label, "-", str(e)[:70])
    raise Rollback
except Rollback:
    print("rolled back; users left:", User.objects.count(), "fields left:", Field.objects.count())
