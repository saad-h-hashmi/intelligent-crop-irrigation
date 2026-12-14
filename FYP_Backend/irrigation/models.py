"""Database models for the Intelligent Crop Irrigation and Fertilizer
Management System (FYP).

Each model maps to one MySQL table (see ``Meta.db_table``).  Reference data
(crops, growth stages, irrigation rules, fertilizer rules, system settings)
is loaded by migration 0002 so it can be edited without changing code.

Units used everywhere:
  * area_m2        - square metres
  * water_mm       - millimetres of water (1 mm on 1 m2 = 1 litre)
  * rate_kg_per_ha - kilograms of fertilizer PRODUCT per hectare;
                     amount for a field = rate_kg_per_ha * area_m2 / 10 000
  * *_pct          - percent (0-100)
"""

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Q
from django.utils import timezone

PERCENT = [MinValueValidator(0), MaxValueValidator(100)]


class SoilFertility(models.TextChoices):
    LOW = "low", "Low (weak soil)"
    MEDIUM = "medium", "Medium"
    HIGH = "high", "High (fertile soil)"


# --------------------------------------------------------------------------
# Reference data
# --------------------------------------------------------------------------
class Crop(models.Model):
    name = models.CharField(max_length=50, unique=True)
    total_days = models.PositiveSmallIntegerField(
        help_text="Length of the crop cycle in days, counted from the field's planting date."
    )
    notes = models.TextField(blank=True)

    class Meta:
        db_table = "crop"
        ordering = ["name"]

    def __str__(self):
        return self.name


class GrowthStage(models.Model):
    crop = models.ForeignKey(Crop, on_delete=models.CASCADE, related_name="stages")
    name = models.CharField(max_length=80)
    stage_order = models.PositiveSmallIntegerField()
    start_day = models.PositiveSmallIntegerField(help_text="First day of the stage (day 0 = planting date).")
    end_day = models.PositiveSmallIntegerField(help_text="Last day of the stage, inclusive.")
    source = models.TextField(blank=True)

    class Meta:
        db_table = "growth_stage"
        ordering = ["crop", "stage_order"]
        constraints = [
            models.UniqueConstraint(fields=["crop", "stage_order"], name="uniq_stage_order_per_crop"),
            models.CheckConstraint(condition=Q(end_day__gte=models.F("start_day")), name="stage_end_after_start"),
        ]

    def __str__(self):
        return f"{self.crop.name} - {self.name} (day {self.start_day}-{self.end_day})"


class IrrigationRule(models.Model):
    growth_stage = models.OneToOneField(GrowthStage, on_delete=models.CASCADE, related_name="irrigation_rule")
    irrigation_allowed = models.BooleanField(
        default=True, help_text="False = do not irrigate in this stage (e.g. crop drying before harvest)."
    )
    moisture_trigger_pct = models.DecimalField(max_digits=5, decimal_places=1, validators=PERCENT)
    moisture_min_pct = models.DecimalField(max_digits=5, decimal_places=1, validators=PERCENT)
    moisture_target_pct = models.DecimalField(max_digits=5, decimal_places=1, validators=PERCENT)
    interval_days = models.PositiveSmallIntegerField(
        null=True, blank=True,
        help_text="Nominal days between scheduled irrigations. Empty = no calendar schedule; soil moisture decides.",
    )
    water_mm = models.DecimalField(max_digits=6, decimal_places=1, help_text="Water per irrigation, mm.")
    source = models.TextField(blank=True)

    class Meta:
        db_table = "irrigation_rule"
        constraints = [
            models.CheckConstraint(
                condition=Q(moisture_min_pct__lte=models.F("moisture_trigger_pct"))
                & Q(moisture_trigger_pct__lte=models.F("moisture_target_pct")),
                name="rule_min_le_trigger_le_target",
            ),
        ]

    def __str__(self):
        return f"Irrigation rule: {self.growth_stage}"


class FertilizerRule(models.Model):
    class Fertility(models.TextChoices):
        ANY = "any", "Any soil"
        LOW = "low", "Low (weak soil)"
        MEDIUM = "medium", "Medium"
        HIGH = "high", "High (fertile soil)"

    growth_stage = models.ForeignKey(GrowthStage, on_delete=models.CASCADE, related_name="fertilizer_rules")
    soil_fertility = models.CharField(max_length=10, choices=Fertility.choices, default=Fertility.ANY)
    fertilizer_name = models.CharField(max_length=60)
    rate_kg_per_ha = models.DecimalField(max_digits=7, decimal_places=1)
    apply_on_day = models.PositiveSmallIntegerField(help_text="Day after planting on which the dose is due.")
    instructions = models.TextField(blank=True)
    source = models.TextField(blank=True)

    class Meta:
        db_table = "fertilizer_rule"
        ordering = ["growth_stage__crop", "apply_on_day", "id"]

    def __str__(self):
        return f"{self.growth_stage.crop.name}: {self.fertilizer_name} {self.rate_kg_per_ha} kg/ha (day {self.apply_on_day}, {self.soil_fertility})"


class SystemSetting(models.Model):
    name = models.CharField(max_length=60, unique=True)
    value = models.CharField(max_length=200)
    description = models.TextField(blank=True)

    class Meta:
        db_table = "system_setting"
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} = {self.value}"


# --------------------------------------------------------------------------
# Farmers, devices and fields
# --------------------------------------------------------------------------
class FarmerProfile(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="farmer_profile")
    phone = models.CharField(max_length=20, blank=True)
    location_name = models.CharField(max_length=100, blank=True)
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)

    class Meta:
        db_table = "farmer_profile"

    def __str__(self):
        return f"Profile of {self.user}"


class Device(models.Model):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="devices")
    name = models.CharField(max_length=60)
    api_key = models.CharField(max_length=64, unique=True)
    last_seen_at = models.DateTimeField(null=True, blank=True)
    reservoir_empty_cm = models.DecimalField(
        max_digits=5, decimal_places=1, null=True, blank=True,
        help_text="Ultrasonic distance (cm) when the tank is empty.",
    )
    reservoir_full_cm = models.DecimalField(
        max_digits=5, decimal_places=1, null=True, blank=True,
        help_text="Ultrasonic distance (cm) when the tank is full.",
    )
    reservoir_capacity_l = models.DecimalField(max_digits=7, decimal_places=2, null=True, blank=True)
    low_level_pct = models.PositiveSmallIntegerField(default=25, validators=PERCENT)
    critical_level_pct = models.PositiveSmallIntegerField(default=10, validators=PERCENT)
    # Message numbering: the ESP32 numbers every upload ("seq"), so lost or repeated uploads can be counted
    # (data-transfer reliability, proposal section 5.7). The counters start again from "sync_counted_since".
    sync_seq = models.PositiveIntegerField(null=True, blank=True, help_text="Number of the last upload received.")
    sync_received = models.PositiveIntegerField(default=0, db_default=0, help_text="Uploads received.")
    sync_missed = models.PositiveIntegerField(default=0, db_default=0, help_text="Uploads that never arrived (gaps in the numbers).")
    sync_repeats = models.PositiveIntegerField(default=0, db_default=0, help_text="Uploads received twice (ignored the second time).")
    sync_restarts = models.PositiveIntegerField(default=0, db_default=0, help_text="Times the ESP32 started counting again from 1.")
    sync_counted_since = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "device"

    def __str__(self):
        return self.name


class Field(models.Model):
    class SoilType(models.TextChoices):
        SANDY = "sandy", "Sandy"
        SANDY_LOAM = "sandy_loam", "Sandy loam"
        LOAM = "loam", "Loam"
        CLAY_LOAM = "clay_loam", "Clay loam"
        CLAY = "clay", "Clay"

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="fields")
    name = models.CharField(max_length=60)
    crop = models.ForeignKey(Crop, on_delete=models.PROTECT, related_name="fields")
    planting_date = models.DateField(help_text="Sowing date (transplanting date for rice).")
    area_m2 = models.DecimalField(max_digits=10, decimal_places=2, validators=[MinValueValidator(0.01)])
    soil_type = models.CharField(max_length=12, choices=SoilType.choices, default=SoilType.LOAM)
    soil_fertility = models.CharField(max_length=10, choices=SoilFertility.choices, default=SoilFertility.MEDIUM)
    device = models.ForeignKey(Device, on_delete=models.SET_NULL, null=True, blank=True, related_name="fields")
    channel = models.PositiveSmallIntegerField(
        null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(3)],
        help_text="Sensor/pump channel on the device (1-3).",
    )
    soil_raw_dry = models.PositiveSmallIntegerField(null=True, blank=True, help_text="Sensor raw value in dry soil/air.")
    soil_raw_wet = models.PositiveSmallIntegerField(null=True, blank=True, help_text="Sensor raw value in water.")
    pump_flow_ml_s = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "field"
        ordering = ["owner", "name"]
        constraints = [
            models.UniqueConstraint(fields=["device", "channel"], name="uniq_device_channel"),
            models.CheckConstraint(condition=Q(channel__isnull=True) | Q(channel__gte=1, channel__lte=3), name="field_channel_1_to_3"),
        ]

    def __str__(self):
        return f"{self.name} ({self.crop.name})"


class IrrigationSchedule(models.Model):
    field = models.OneToOneField(Field, on_delete=models.CASCADE, related_name="schedule")
    next_due_at = models.DateTimeField(null=True, blank=True)
    postponed_until = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "irrigation_schedule"

    def __str__(self):
        return f"Schedule for {self.field}"


# --------------------------------------------------------------------------
# Readings and weather
# --------------------------------------------------------------------------
class SensorReading(models.Model):
    device = models.ForeignKey(Device, on_delete=models.CASCADE, related_name="readings")
    recorded_at = models.DateTimeField(default=timezone.now, db_index=True)
    temperature_c = models.FloatField(null=True, blank=True)
    humidity_pct = models.FloatField(null=True, blank=True)
    reservoir_distance_cm = models.FloatField(null=True, blank=True)
    reservoir_level_pct = models.FloatField(null=True, blank=True)
    light_lux = models.FloatField(null=True, blank=True, help_text="BH1750 light intensity, lux.")

    class Meta:
        db_table = "sensor_reading"
        ordering = ["-recorded_at"]
        indexes = [models.Index(fields=["device", "recorded_at"], name="idx_reading_device_time")]


class SoilReading(models.Model):
    sensor_reading = models.ForeignKey(SensorReading, on_delete=models.CASCADE, related_name="soil_readings")
    field = models.ForeignKey(Field, on_delete=models.CASCADE, null=True, blank=True, related_name="soil_readings")
    channel = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(3)])
    raw_value = models.PositiveSmallIntegerField()
    moisture_pct = models.FloatField(null=True, blank=True)
    is_valid = models.BooleanField(default=True)

    class Meta:
        db_table = "soil_reading"
        indexes = [models.Index(fields=["field", "sensor_reading"], name="idx_soil_field_reading")]


class WeatherData(models.Model):
    class Kind(models.TextChoices):
        CURRENT = "current", "Current"
        FORECAST = "forecast", "Forecast"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="weather")
    kind = models.CharField(max_length=10, choices=Kind.choices)
    valid_for = models.DateTimeField()
    temperature_c = models.FloatField(null=True, blank=True)
    humidity_pct = models.FloatField(null=True, blank=True)
    rain_mm = models.FloatField(null=True, blank=True)
    rain_probability_pct = models.FloatField(null=True, blank=True)
    fetched_at = models.DateTimeField(auto_now_add=True)
    source = models.CharField(max_length=60, blank=True)

    class Meta:
        db_table = "weather_data"
        ordering = ["valid_for"]
        indexes = [models.Index(fields=["user", "kind", "valid_for"], name="idx_weather_user_kind_time")]


# --------------------------------------------------------------------------
# Irrigation decisions, commands and history
# --------------------------------------------------------------------------
class IrrigationDecision(models.Model):
    class TriggerType(models.TextChoices):
        SCHEDULE = "schedule", "Schedule due"
        LOW_MOISTURE = "low_moisture", "Soil moisture below trigger"
        RECHECK = "recheck", "Re-check after postponement"
        MANUAL = "manual", "Manual request"

    class Outcome(models.TextChoices):
        IRRIGATE = "irrigate", "Irrigate"
        POSTPONE = "postpone", "Postpone (rain expected)"
        NOT_NEEDED = "not_needed", "Not needed"
        BLOCKED = "blocked", "Blocked (reservoir critical)"
        FARMER_CHECK = "farmer_check", "Farmer check needed (sensor problem)"

    field = models.ForeignKey(Field, on_delete=models.CASCADE, related_name="decisions")
    decided_at = models.DateTimeField(default=timezone.now)
    trigger_type = models.CharField(max_length=15, choices=TriggerType.choices)
    growth_stage = models.ForeignKey(GrowthStage, on_delete=models.SET_NULL, null=True, blank=True)
    moisture_pct = models.FloatField(null=True, blank=True)
    reservoir_level_pct = models.FloatField(null=True, blank=True)
    forecast_rain_mm = models.FloatField(null=True, blank=True)
    outcome = models.CharField(max_length=15, choices=Outcome.choices)
    reason = models.TextField(blank=True)
    # The same explanation as structured values, so the dashboard can show it in English or Urdu.
    params = models.JSONField(default=dict, blank=True)
    water_planned_l = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)

    class Meta:
        db_table = "irrigation_decision"
        ordering = ["-decided_at"]
        indexes = [models.Index(fields=["field", "decided_at"], name="idx_decision_field_time")]


class Source(models.TextChoices):
    AUTO = "auto", "Automatic"
    MANUAL = "manual", "Manual"


class IrrigationCommand(models.Model):
    class Action(models.TextChoices):
        START = "start", "Start"
        STOP = "stop", "Stop"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        SENT = "sent", "Sent to device"
        DONE = "done", "Done"
        FAILED = "failed", "Failed"
        CANCELLED = "cancelled", "Cancelled"

    field = models.ForeignKey(Field, on_delete=models.CASCADE, related_name="commands")
    decision = models.ForeignKey(IrrigationDecision, on_delete=models.SET_NULL, null=True, blank=True, related_name="commands")
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    source = models.CharField(max_length=10, choices=Source.choices)
    action = models.CharField(max_length=10, choices=Action.choices, default=Action.START)
    duration_s = models.PositiveIntegerField(null=True, blank=True)
    # For stop commands: farmer (Stop button), target_reached (soil reached the stage's upper moisture limit),
    # tank_critical (the tank fell to its critical level during the run).
    reason = models.CharField(max_length=20, blank=True, default="", db_default="")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "irrigation_command"
        ordering = ["created_at"]


class IrrigationEvent(models.Model):
    class Result(models.TextChoices):
        COMPLETED = "completed", "Completed"
        STOPPED = "stopped", "Stopped early"
        FAILED = "failed", "Failed"

    field = models.ForeignKey(Field, on_delete=models.CASCADE, related_name="irrigation_events")
    command = models.OneToOneField(IrrigationCommand, on_delete=models.SET_NULL, null=True, blank=True, related_name="event")
    source = models.CharField(max_length=10, choices=Source.choices)
    started_at = models.DateTimeField()
    ended_at = models.DateTimeField(null=True, blank=True)
    duration_s = models.PositiveIntegerField(null=True, blank=True)
    water_l = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    result = models.CharField(max_length=10, choices=Result.choices, default=Result.COMPLETED)
    stop_reason = models.CharField(max_length=20, blank=True, default="", db_default="",
                                   help_text="Why a run stopped early: farmer, target_reached or tank_critical.")

    class Meta:
        db_table = "irrigation_event"
        ordering = ["-started_at"]


# --------------------------------------------------------------------------
# Fertilizer history and notifications
# --------------------------------------------------------------------------
class FertilizerApplication(models.Model):
    class Status(models.TextChoices):
        DUE = "due", "Due"
        APPLIED = "applied", "Applied"
        SKIPPED = "skipped", "Skipped"

    field = models.ForeignKey(Field, on_delete=models.CASCADE, related_name="fertilizer_applications")
    # Empty for an application outside the plan (recorded by the farmer); fertilizer_name then says what it was.
    fertilizer_rule = models.ForeignKey(FertilizerRule, on_delete=models.PROTECT, related_name="applications",
                                        null=True, blank=True)
    fertilizer_name = models.CharField(max_length=60, blank=True, default="", db_default="",
                                       help_text="For applications outside the plan.")
    due_date = models.DateField()
    recommended_kg = models.DecimalField(max_digits=10, decimal_places=4, null=True, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DUE)
    applied_date = models.DateField(null=True, blank=True)
    applied_kg = models.DecimalField(max_digits=10, decimal_places=4, null=True, blank=True)
    confirmed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    notes = models.TextField(blank=True)

    class Meta:
        db_table = "fertilizer_application"
        ordering = ["due_date"]
        constraints = [
            models.UniqueConstraint(fields=["field", "fertilizer_rule", "due_date"], name="uniq_fert_app_per_due_date"),
        ]


class Notification(models.Model):
    class Type(models.TextChoices):
        RESERVOIR_LOW = "reservoir_low", "Reservoir low"
        RESERVOIR_CRITICAL = "reservoir_critical", "Reservoir critical"
        FERTILIZER_DUE = "fertilizer_due", "Fertilizer due"
        IRRIGATION_POSTPONED = "irrigation_postponed", "Irrigation postponed"
        IRRIGATION_EVENT = "irrigation_event", "Irrigation event"
        SENSOR_FAULT = "sensor_fault", "Sensor fault"
        NEEDS_WATER = "needs_water", "Needs water (automatic watering off)"
        WEATHER_UNAVAILABLE = "weather_unavailable", "Rain forecast unavailable"
        RULE_MISSING = "rule_missing", "Growth stage without irrigation rule"

    class Severity(models.TextChoices):
        INFO = "info", "Info"
        WARNING = "warning", "Warning"
        CRITICAL = "critical", "Critical"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications")
    field = models.ForeignKey(Field, on_delete=models.SET_NULL, null=True, blank=True, related_name="notifications")
    type = models.CharField(max_length=25, choices=Type.choices)
    severity = models.CharField(max_length=10, choices=Severity.choices, default=Severity.INFO)
    message = models.TextField()
    # The message's values (levels, litres, doses...), so the dashboard can show it in English or Urdu.
    params = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    is_read = models.BooleanField(default=False)

    class Meta:
        db_table = "notification"
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["user", "is_read", "created_at"], name="idx_notif_user_read_time")]
