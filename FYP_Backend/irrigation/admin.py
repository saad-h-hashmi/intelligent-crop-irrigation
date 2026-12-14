from django.contrib import admin

from . import models


class GrowthStageInline(admin.TabularInline):
    model = models.GrowthStage
    extra = 0


@admin.register(models.Crop)
class CropAdmin(admin.ModelAdmin):
    list_display = ("name", "total_days")
    inlines = [GrowthStageInline]


@admin.register(models.GrowthStage)
class GrowthStageAdmin(admin.ModelAdmin):
    list_display = ("crop", "stage_order", "name", "start_day", "end_day")
    list_filter = ("crop",)


@admin.register(models.IrrigationRule)
class IrrigationRuleAdmin(admin.ModelAdmin):
    list_display = ("growth_stage", "irrigation_allowed", "moisture_trigger_pct", "moisture_min_pct",
                    "moisture_target_pct", "interval_days", "water_mm")
    list_filter = ("growth_stage__crop",)


@admin.register(models.FertilizerRule)
class FertilizerRuleAdmin(admin.ModelAdmin):
    list_display = ("growth_stage", "soil_fertility", "fertilizer_name", "rate_kg_per_ha", "apply_on_day")
    list_filter = ("growth_stage__crop", "soil_fertility")


@admin.register(models.SystemSetting)
class SystemSettingAdmin(admin.ModelAdmin):
    list_display = ("name", "value", "description")


@admin.register(models.Field)
class FieldAdmin(admin.ModelAdmin):
    list_display = ("name", "owner", "crop", "planting_date", "area_m2", "device", "channel", "is_active")
    list_filter = ("crop", "is_active")


@admin.register(models.Device)
class DeviceAdmin(admin.ModelAdmin):
    list_display = ("name", "owner", "last_seen_at")


@admin.register(models.Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ("created_at", "user", "type", "severity", "is_read")
    list_filter = ("type", "severity", "is_read")


for m in (models.FarmerProfile, models.IrrigationSchedule, models.SensorReading, models.SoilReading,
          models.WeatherData, models.IrrigationDecision, models.IrrigationCommand, models.IrrigationEvent,
          models.FertilizerApplication):
    admin.site.register(m)
