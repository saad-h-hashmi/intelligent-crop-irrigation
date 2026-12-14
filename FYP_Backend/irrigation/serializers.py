import secrets
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from .models import (
    Crop, Device, FarmerProfile, FertilizerApplication, FertilizerRule, Field, GrowthStage,
    IrrigationCommand, IrrigationDecision, IrrigationEvent, IrrigationRule, Notification,
    SystemSetting, WeatherData,
)
from .services.ingest import upload_counts

User = get_user_model()


# ---------------------------------------------------------------- users
class UserSerializer(serializers.ModelSerializer):
    phone = serializers.CharField(source="farmer_profile.phone", required=False, allow_blank=True)
    location_name = serializers.CharField(source="farmer_profile.location_name", required=False, allow_blank=True)
    latitude = serializers.DecimalField(source="farmer_profile.latitude", max_digits=9, decimal_places=6,
                                        required=False, allow_null=True)
    longitude = serializers.DecimalField(source="farmer_profile.longitude", max_digits=9, decimal_places=6,
                                         required=False, allow_null=True)

    class Meta:
        model = User
        fields = ["id", "username", "email", "first_name", "last_name", "is_staff",
                  "phone", "location_name", "latitude", "longitude"]
        read_only_fields = ["id", "username", "is_staff"]

    def validate_latitude(self, v):
        if v is not None and not -90 <= v <= 90:
            raise serializers.ValidationError("Latitude must be between -90 and 90.")
        return v

    def validate_longitude(self, v):
        if v is not None and not -180 <= v <= 180:
            raise serializers.ValidationError("Longitude must be between -180 and 180.")
        return v

    @transaction.atomic
    def update(self, instance, validated_data):
        profile_data = validated_data.pop("farmer_profile", {})
        for k, v in validated_data.items():
            setattr(instance, k, v)
        instance.save()
        profile, _ = FarmerProfile.objects.get_or_create(user=instance)
        for k, v in profile_data.items():
            setattr(profile, k, v)
        profile.save()
        return instance


class RegisterSerializer(UserSerializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(write_only=True, style={"input_type": "password"})

    class Meta(UserSerializer.Meta):
        fields = UserSerializer.Meta.fields + ["password"]
        read_only_fields = ["id", "is_staff"]

    def validate_username(self, v):
        if User.objects.filter(username__iexact=v).exists():
            raise serializers.ValidationError("This username is already taken.")
        return v

    def validate(self, attrs):
        user = User(username=attrs.get("username"), email=attrs.get("email", ""))
        validate_password(attrs["password"], user)
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        profile_data = validated_data.pop("farmer_profile", {})
        password = validated_data.pop("password")
        user = User.objects.create_user(password=password, **validated_data)
        FarmerProfile.objects.create(user=user, **profile_data)
        return user


# ---------------------------------------------------------------- reference data
class IrrigationRuleSerializer(serializers.ModelSerializer):
    class Meta:
        model = IrrigationRule
        exclude = ["growth_stage"]


class FertilizerRuleSerializer(serializers.ModelSerializer):
    class Meta:
        model = FertilizerRule
        exclude = ["growth_stage"]


class GrowthStageSerializer(serializers.ModelSerializer):
    irrigation_rule = IrrigationRuleSerializer(read_only=True)
    fertilizer_rules = FertilizerRuleSerializer(many=True, read_only=True)

    class Meta:
        model = GrowthStage
        fields = ["id", "name", "stage_order", "start_day", "end_day", "source",
                  "irrigation_rule", "fertilizer_rules"]


class CropSerializer(serializers.ModelSerializer):
    stages = GrowthStageSerializer(many=True, read_only=True)

    class Meta:
        model = Crop
        fields = ["id", "name", "total_days", "notes", "stages"]


class CropListSerializer(serializers.ModelSerializer):
    class Meta:
        model = Crop
        fields = ["id", "name", "total_days", "notes"]


class SystemSettingSerializer(serializers.ModelSerializer):
    class Meta:
        model = SystemSetting
        fields = ["name", "value", "description"]


# ---------------------------------------------------------------- devices and fields
class DeviceSerializer(serializers.ModelSerializer):
    uploads = serializers.SerializerMethodField()

    class Meta:
        model = Device
        fields = ["id", "name", "api_key", "last_seen_at", "reservoir_empty_cm", "reservoir_full_cm",
                  "reservoir_capacity_l", "low_level_pct", "critical_level_pct", "uploads", "created_at"]
        read_only_fields = ["id", "api_key", "last_seen_at", "uploads", "created_at"]

    def get_uploads(self, obj):
        return upload_counts(obj)

    def validate(self, attrs):
        inst = self.instance
        low = attrs.get("low_level_pct", inst.low_level_pct if inst else 25)
        critical = attrs.get("critical_level_pct", inst.critical_level_pct if inst else 10)
        if critical >= low:
            raise serializers.ValidationError("critical_level_pct must be lower than low_level_pct.")
        empty = attrs.get("reservoir_empty_cm", inst.reservoir_empty_cm if inst else None)
        full = attrs.get("reservoir_full_cm", inst.reservoir_full_cm if inst else None)
        if empty is not None and full is not None and full >= empty:
            raise serializers.ValidationError(
                "reservoir_full_cm must be smaller than reservoir_empty_cm (the sensor is above the water).")
        return attrs

    def create(self, validated_data):
        validated_data["api_key"] = secrets.token_hex(16)
        return super().create(validated_data)


class FieldSerializer(serializers.ModelSerializer):
    area_m2 = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.01"))
    crop_name = serializers.CharField(source="crop.name", read_only=True)
    device_name = serializers.CharField(source="device.name", read_only=True, default=None)

    class Meta:
        model = Field
        fields = ["id", "name", "crop", "crop_name", "planting_date", "area_m2", "soil_type", "soil_fertility",
                  "device", "device_name", "channel", "soil_raw_dry", "soil_raw_wet", "pump_flow_ml_s",
                  "is_active", "created_at"]
        read_only_fields = ["id", "created_at"]

    def validate_device(self, device):
        user = self.context["request"].user
        if device is not None and device.owner_id != user.id:
            raise serializers.ValidationError("Unknown device.")
        return device

    def validate(self, attrs):
        inst = self.instance
        device = attrs.get("device", inst.device if inst else None)
        channel = attrs.get("channel", inst.channel if inst else None)
        if (device is None) != (channel is None):
            raise serializers.ValidationError("Give both device and channel, or neither.")
        if channel is not None and not 1 <= channel <= 3:
            raise serializers.ValidationError({"channel": "Channel must be 1, 2 or 3."})
        if device is not None:
            clash = Field.objects.filter(device=device, channel=channel)
            if inst:
                clash = clash.exclude(pk=inst.pk)
            if clash.exists():
                raise serializers.ValidationError({"channel": f"Channel {channel} is already used by '{clash.first().name}'."})
        dry = attrs.get("soil_raw_dry", inst.soil_raw_dry if inst else None)
        wet = attrs.get("soil_raw_wet", inst.soil_raw_wet if inst else None)
        if dry is not None and wet is not None and dry <= wet:
            raise serializers.ValidationError("soil_raw_dry must be higher than soil_raw_wet (the value falls as soil gets wetter).")
        return attrs


# ---------------------------------------------------------------- history
class DecisionSerializer(serializers.ModelSerializer):
    field_name = serializers.CharField(source="field.name", read_only=True)
    growth_stage_name = serializers.CharField(source="growth_stage.name", read_only=True, default=None)

    class Meta:
        model = IrrigationDecision
        fields = ["id", "field", "field_name", "decided_at", "trigger_type", "growth_stage", "growth_stage_name",
                  "moisture_pct", "reservoir_level_pct", "forecast_rain_mm", "outcome", "reason", "params",
                  "water_planned_l"]


class CommandSerializer(serializers.ModelSerializer):
    field_name = serializers.CharField(source="field.name", read_only=True)
    requested_by_username = serializers.CharField(source="requested_by.username", read_only=True, default=None)

    class Meta:
        model = IrrigationCommand
        fields = ["id", "field", "field_name", "decision", "requested_by", "requested_by_username", "source",
                  "action", "duration_s", "status", "created_at", "sent_at", "completed_at"]


class EventSerializer(serializers.ModelSerializer):
    field_name = serializers.CharField(source="field.name", read_only=True)

    class Meta:
        model = IrrigationEvent
        fields = ["id", "field", "field_name", "command", "source", "started_at", "ended_at", "duration_s",
                  "water_l", "result", "stop_reason"]


class FertilizerApplicationSerializer(serializers.ModelSerializer):
    field_name = serializers.CharField(source="field.name", read_only=True)
    fertilizer_name = serializers.SerializerMethodField()
    instructions = serializers.SerializerMethodField()
    stage = serializers.SerializerMethodField()
    recommended_g = serializers.SerializerMethodField()
    is_extra = serializers.SerializerMethodField()

    class Meta:
        model = FertilizerApplication
        fields = ["id", "field", "field_name", "fertilizer_rule", "fertilizer_name", "stage", "instructions",
                  "due_date", "recommended_kg", "recommended_g", "status", "applied_date", "applied_kg",
                  "confirmed_by", "notes", "is_extra"]
        read_only_fields = fields

    def get_fertilizer_name(self, obj):
        return obj.fertilizer_rule.fertilizer_name if obj.fertilizer_rule_id else obj.fertilizer_name

    def get_instructions(self, obj):
        return obj.fertilizer_rule.instructions if obj.fertilizer_rule_id else None

    def get_stage(self, obj):
        return obj.fertilizer_rule.growth_stage.name if obj.fertilizer_rule_id else None

    def get_recommended_g(self, obj):
        return None if obj.recommended_kg is None else round(float(obj.recommended_kg) * 1000, 1)

    def get_is_extra(self, obj):
        return obj.fertilizer_rule_id is None


class ApplyFertilizerSerializer(serializers.Serializer):
    applied_date = serializers.DateField(required=False)
    applied_kg = serializers.DecimalField(max_digits=10, decimal_places=4, required=False, min_value=0)
    notes = serializers.CharField(required=False, allow_blank=True)


class ExtraFertilizerSerializer(serializers.Serializer):
    """Fertilizer the farmer applied outside the plan, for the history."""
    field = serializers.IntegerField()
    fertilizer_name = serializers.CharField(max_length=60, trim_whitespace=True)
    applied_kg = serializers.DecimalField(max_digits=10, decimal_places=4, min_value=Decimal("0.0001"))
    applied_date = serializers.DateField(required=False)
    notes = serializers.CharField(required=False, allow_blank=True, max_length=500)

    def validate_applied_date(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError("The date can't be in the future.")
        return value


class NotificationSerializer(serializers.ModelSerializer):
    field_name = serializers.CharField(source="field.name", read_only=True, default=None)

    class Meta:
        model = Notification
        fields = ["id", "type", "severity", "message", "params", "field", "field_name", "created_at", "is_read"]
        read_only_fields = fields


class WeatherSerializer(serializers.ModelSerializer):
    class Meta:
        model = WeatherData
        fields = ["kind", "valid_for", "temperature_c", "humidity_pct", "rain_mm", "rain_probability_pct",
                  "fetched_at", "source"]


class ManualIrrigationSerializer(serializers.Serializer):
    duration_s = serializers.IntegerField(required=False, min_value=1)
    water_l = serializers.DecimalField(required=False, max_digits=8, decimal_places=2, min_value=Decimal("0.01"))


# ---------------------------------------------------------------- device (ESP32)
class SoilValueSerializer(serializers.Serializer):
    channel = serializers.IntegerField(min_value=1, max_value=3)
    raw = serializers.IntegerField(min_value=0, max_value=65535)


class CommandResultSerializer(serializers.Serializer):
    command_id = serializers.IntegerField()
    status = serializers.ChoiceField(choices=["done", "stopped", "failed"])
    run_s = serializers.IntegerField(required=False, min_value=0)


class DeviceSyncSerializer(serializers.Serializer):
    seq = serializers.IntegerField(required=False, min_value=0, max_value=4294967295)   # upload number
    temperature_c = serializers.FloatField(required=False, allow_null=True)
    humidity_pct = serializers.FloatField(required=False, allow_null=True)
    distance_cm = serializers.FloatField(required=False, allow_null=True)
    light_lux = serializers.FloatField(required=False, allow_null=True)
    soil = SoilValueSerializer(many=True, required=False)
    results = CommandResultSerializer(many=True, required=False)


class AssistantTurnSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=["user", "model"])
    text = serializers.CharField(max_length=4000, trim_whitespace=True)


class AssistantChatSerializer(serializers.Serializer):
    message = serializers.CharField(max_length=1000, trim_whitespace=True)
    language = serializers.ChoiceField(choices=["en", "ur"], default="en")
    history = AssistantTurnSerializer(many=True, required=False, default=list)

    def validate_history(self, value):
        return value[-10:]   # the last 10 turns are enough context and keep the request small
