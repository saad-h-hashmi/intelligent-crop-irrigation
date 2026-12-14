"""REST API for the React dashboard and the ESP32."""
import secrets

from django.contrib.auth import authenticate
from django.db.models import Prefetch
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.authtoken.models import Token
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from . import serializers as s
from .authentication import DeviceKeyAuthentication, IsDevice
from .models import (
    Crop, Device, FarmerProfile, FertilizerApplication, FertilizerRule, Field, GrowthStage,
    IrrigationCommand, IrrigationDecision, IrrigationEvent, IrrigationSchedule, Notification, SystemSetting,
)
from .services import assistant, engine, fertilizer, ingest, status as st, weather
from .services.config import get_setting


def _int_param(request, name, default, minimum=1, maximum=1000):
    try:
        value = int(request.query_params.get(name, default))
    except (TypeError, ValueError):
        value = default
    return max(minimum, min(maximum, value))


# ================================================================ auth
class RegisterView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        ser = s.RegisterSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        user = ser.save()
        token, _ = Token.objects.get_or_create(user=user)
        return Response({"token": token.key, "user": s.UserSerializer(user).data}, status=status.HTTP_201_CREATED)


class LoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        user = authenticate(username=request.data.get("username", ""), password=request.data.get("password", ""))
        if user is None:
            return Response({"detail": "Wrong username or password."}, status=status.HTTP_400_BAD_REQUEST)
        FarmerProfile.objects.get_or_create(user=user)
        token, _ = Token.objects.get_or_create(user=user)
        return Response({"token": token.key, "user": s.UserSerializer(user).data})


class LogoutView(APIView):
    def post(self, request):
        Token.objects.filter(user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    def get(self, request):
        FarmerProfile.objects.get_or_create(user=request.user)
        return Response(s.UserSerializer(request.user).data)

    def patch(self, request):
        FarmerProfile.objects.get_or_create(user=request.user)
        ser = s.UserSerializer(request.user, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(ser.data)


# ================================================================ reference data
class CropViewSet(viewsets.ReadOnlyModelViewSet):
    """Crops with their growth stages, irrigation rules and fertilizer rules."""

    def get_queryset(self):
        stages = GrowthStage.objects.select_related("irrigation_rule").prefetch_related(
            Prefetch("fertilizer_rules", queryset=FertilizerRule.objects.order_by("apply_on_day", "id")))
        return Crop.objects.prefetch_related(Prefetch("stages", queryset=stages.order_by("stage_order")))

    def get_serializer_class(self):
        if self.action == "list" and self.request.query_params.get("detail") not in ("1", "true"):
            return s.CropListSerializer
        return s.CropSerializer


class SettingsView(APIView):
    def get(self, request):
        return Response(s.SystemSettingSerializer(SystemSetting.objects.all(), many=True).data)


# ================================================================ devices
class DeviceViewSet(viewsets.ModelViewSet):
    serializer_class = s.DeviceSerializer

    def get_queryset(self):
        return Device.objects.filter(owner=self.request.user).order_by("id")

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)

    @action(detail=True, methods=["post"], url_path="regenerate-key")
    def regenerate_key(self, request, pk=None):
        device = self.get_object()
        device.api_key = secrets.token_hex(16)
        device.save(update_fields=["api_key"])
        return Response(s.DeviceSerializer(device).data)

    @action(detail=True, methods=["get"])
    def status(self, request, pk=None):
        return Response(st.device_status(self.get_object()))

    @action(detail=True, methods=["get"])
    def readings(self, request, pk=None):
        hours = _int_param(request, "hours", 24, 1, 24 * 31)
        return Response(st.device_readings(self.get_object(), hours))

    @action(detail=True, methods=["post"], url_path="reset-counts")
    def reset_counts(self, request, pk=None):
        """Start counting the ESP32's uploads again (e.g. at the start of a reliability test)."""
        device = self.get_object()
        ingest.reset_upload_counts(device)
        return Response(s.DeviceSerializer(device).data)


# ================================================================ fields
class FieldViewSet(viewsets.ModelViewSet):
    serializer_class = s.FieldSerializer

    def get_queryset(self):
        return Field.objects.filter(owner=self.request.user).select_related("crop", "device").order_by("id")

    def perform_create(self, serializer):
        field = serializer.save(owner=self.request.user)
        IrrigationSchedule.objects.get_or_create(field=field)
        fertilizer.refresh_reminders(field, timezone.localdate())

    def perform_update(self, serializer):
        old = self.get_object()
        before = (old.crop_id, old.planting_date, old.area_m2, old.soil_fertility)
        field = serializer.save()
        if (field.crop_id, field.planting_date, field.area_m2, field.soil_fertility) != before:
            fertilizer.reset_pending(field)
            IrrigationSchedule.objects.update_or_create(field=field, defaults={"next_due_at": None,
                                                                               "postponed_until": None})
            fertilizer.refresh_reminders(field, timezone.localdate())

    @action(detail=True, methods=["get"])
    def status(self, request, pk=None):
        return Response(st.field_status(self.get_object()))

    @action(detail=True, methods=["get"])
    def readings(self, request, pk=None):
        hours = _int_param(request, "hours", 24, 1, 24 * 31)
        return Response(st.field_readings(self.get_object(), hours))

    @action(detail=True, methods=["get"], url_path="fertilizer-plan")
    def fertilizer_plan(self, request, pk=None):
        field = self.get_object()
        fertilizer.refresh_reminders(field, timezone.localdate())
        return Response(fertilizer.plan_for_field(field))

    @action(detail=True, methods=["post"])
    def irrigate(self, request, pk=None):
        """Manual override: start irrigation (body: {"duration_s": 30} or {"water_l": 2.5} or {})."""
        field = self.get_object()
        ser = s.ManualIrrigationSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        try:
            cmd = engine.request_manual_irrigation(field, request.user, **ser.validated_data)
        except engine.IrrigationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_409_CONFLICT)
        return Response(s.CommandSerializer(cmd).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def stop(self, request, pk=None):
        """Manual override: stop irrigation (cancels a queued start or stops the running pump)."""
        try:
            cmd = engine.request_stop(self.get_object(), request.user)
        except engine.IrrigationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_409_CONFLICT)
        if cmd is None:
            return Response({"detail": "Queued irrigation cancelled."})
        return Response(s.CommandSerializer(cmd).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def evaluate(self, request, pk=None):
        """Run the decision engine for this field now (useful for testing and the viva demo)."""
        decision = engine.evaluate_field(self.get_object())
        if decision is None:
            return Response({"detail": "Nothing triggered: moisture is above the trigger, no schedule or "
                                       "re-check is due, or an irrigation is already waiting."})
        return Response(s.DecisionSerializer(decision).data)


# ================================================================ history (read-only, owner's fields only)
class _OwnedHistory(viewsets.ReadOnlyModelViewSet):
    model = None
    order = "-id"

    def get_queryset(self):
        qs = self.model.objects.filter(field__owner=self.request.user).select_related("field")
        field = self.request.query_params.get("field")
        if field:
            qs = qs.filter(field_id=field)
        return qs.order_by(self.order)

    def list(self, request, *args, **kwargs):
        limit = _int_param(request, "limit", 100)
        data = self.get_serializer(self.get_queryset()[:limit], many=True).data
        return Response(data)


class DecisionViewSet(_OwnedHistory):
    model, order, serializer_class = IrrigationDecision, "-decided_at", s.DecisionSerializer

    def get_queryset(self):
        qs = super().get_queryset().select_related("growth_stage")
        outcome = self.request.query_params.get("outcome")
        return qs.filter(outcome=outcome) if outcome else qs


class CommandViewSet(_OwnedHistory):
    model, order, serializer_class = IrrigationCommand, "-created_at", s.CommandSerializer


class EventViewSet(_OwnedHistory):
    model, order, serializer_class = IrrigationEvent, "-started_at", s.EventSerializer


class WaterUsageView(APIView):
    def get(self, request):
        days = _int_param(request, "days", 7, 1, 366)
        return Response(st.water_usage(request.user, days, request.query_params.get("field")))


# ================================================================ fertilizer
class FertilizerApplicationViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    serializer_class = s.FertilizerApplicationSerializer

    def get_queryset(self):
        qs = (FertilizerApplication.objects.filter(field__owner=self.request.user)
              .select_related("field", "fertilizer_rule", "fertilizer_rule__growth_stage").order_by("due_date", "id"))
        for key in ("status", "field"):
            value = self.request.query_params.get(key)
            if value:
                qs = qs.filter(**{key: value})
        return qs

    def list(self, request, *args, **kwargs):
        today = timezone.localdate()
        for field in Field.objects.filter(owner=request.user, is_active=True):
            fertilizer.refresh_reminders(field, today)
        return super().list(request, *args, **kwargs)

    @action(detail=True, methods=["post"])
    def apply(self, request, pk=None):
        app = self.get_object()
        ser = s.ApplyFertilizerSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        app.status = FertilizerApplication.Status.APPLIED
        app.applied_date = ser.validated_data.get("applied_date", timezone.localdate())
        app.applied_kg = ser.validated_data.get("applied_kg", app.recommended_kg or app.applied_kg)
        app.notes = ser.validated_data.get("notes", app.notes)
        app.confirmed_by = request.user
        app.save()
        return Response(self.get_serializer(app).data)

    @action(detail=False, methods=["post"])
    def extra(self, request):
        """Record fertilizer applied outside the plan: {field, fertilizer_name, applied_kg, applied_date?, notes?}."""
        ser = s.ExtraFertilizerSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        v = ser.validated_data
        field = get_object_or_404(Field, pk=v["field"], owner=request.user)
        day = v.get("applied_date", timezone.localdate())
        app = FertilizerApplication.objects.create(
            field=field, fertilizer_rule=None, fertilizer_name=v["fertilizer_name"], due_date=day,
            recommended_kg=None, status=FertilizerApplication.Status.APPLIED, applied_date=day,
            applied_kg=v["applied_kg"], notes=v.get("notes", ""), confirmed_by=request.user)
        return Response(self.get_serializer(app).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def skip(self, request, pk=None):
        app = self.get_object()
        app.status = FertilizerApplication.Status.SKIPPED
        app.notes = request.data.get("notes", app.notes)
        app.confirmed_by = request.user
        app.save()
        return Response(self.get_serializer(app).data)


# ================================================================ notifications
class NotificationViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = s.NotificationSerializer

    def get_queryset(self):
        qs = Notification.objects.filter(user=self.request.user).select_related("field").order_by("-created_at", "-id")
        if self.request.query_params.get("unread") in ("1", "true"):
            qs = qs.filter(is_read=False)
        return qs

    def list(self, request, *args, **kwargs):
        limit = _int_param(request, "limit", 100)
        return Response(self.get_serializer(self.get_queryset()[:limit], many=True).data)

    @action(detail=True, methods=["post"])
    def read(self, request, pk=None):
        n = get_object_or_404(Notification, pk=pk, user=request.user)
        n.is_read = True
        n.save(update_fields=["is_read"])
        return Response(self.get_serializer(n).data)

    @action(detail=False, methods=["post"], url_path="read-all")
    def read_all(self, request):
        count = Notification.objects.filter(user=request.user, is_read=False).update(is_read=True)
        return Response({"marked_read": count})

    @action(detail=False, methods=["get"], url_path="unread-count")
    def unread_count(self, request):
        return Response({"unread": Notification.objects.filter(user=request.user, is_read=False).count()})


# ================================================================ weather
def _weather_payload(user, hours=24):
    current = weather.latest_current(user)
    forecast = list(weather.upcoming_forecast(user, hours))
    return {
        "location": getattr(getattr(user, "farmer_profile", None), "location_name", ""),
        "current": s.WeatherSerializer(current).data if current else None,
        "forecast": s.WeatherSerializer(forecast, many=True).data,
        "rain_next_hours": get_setting("rain_forecast_hours"),
        "rain_next_mm": weather.forecast_rain_mm(user),
        "significant_rain_mm": get_setting("significant_rain_mm"),
        "last_fetched_at": timezone.localtime(fetched) if (fetched := weather.last_fetch_time(user)) else None,
    }


class WeatherView(APIView):
    def get(self, request):
        weather.refresh_weather(request.user)   # only fetches if older than weather_refresh_min
        return Response(_weather_payload(request.user, _int_param(request, "hours", 24, 1, 48)))

    def post(self, request):
        ok = weather.refresh_weather(request.user, force=True)
        data = _weather_payload(request.user)
        data["refreshed"] = ok
        if not ok:
            data["detail"] = ("Could not fetch weather. Check the internet connection and that your profile "
                              "has latitude and longitude.")
        return Response(data)


# ================================================================ dashboard
class DashboardView(APIView):
    """Everything the main dashboard page needs in one request."""

    def get(self, request):
        user = request.user
        weather.refresh_weather(user)
        today = timezone.localdate()
        fields = list(Field.objects.filter(owner=user).select_related("crop", "device").order_by("id"))
        for f in fields:
            if f.is_active:
                fertilizer.refresh_reminders(f, today)
        due = (FertilizerApplication.objects.filter(field__owner=user, status="due")
               .select_related("field", "fertilizer_rule", "fertilizer_rule__growth_stage").order_by("due_date"))
        week = st.water_usage(user, 7)
        return Response({
            "user": s.UserSerializer(user).data,
            "server_time": timezone.localtime(),
            "devices": [st.device_status(d) for d in Device.objects.filter(owner=user).order_by("id")],
            "fields": [st.field_status(f) for f in fields],
            "weather": _weather_payload(user, 24),
            "fertilizer_due": s.FertilizerApplicationSerializer(due, many=True).data,
            "notifications_unread": Notification.objects.filter(user=user, is_read=False).count(),
            "latest_notifications": s.NotificationSerializer(
                Notification.objects.filter(user=user).select_related("field").order_by("-created_at", "-id")[:5],
                many=True).data,
            "water_last_7_days": {"total_l": week["total_l"], "per_field": week["totals"]},
        })


class HealthView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response({"status": "ok", "server_time": timezone.localtime()})


# ================================================================ ESP32
def _commands_payload(cmds):
    return [{"id": c.id, "channel": c.field.channel, "action": c.action, "duration_s": c.duration_s or 0}
            for c in cmds]


def _tank_payload(device):
    """Tank limits for the ESP32, so it protects the pumps by itself even when it loses the server:
    no start, and a running pump is stopped, while the level is at or below critical_pct.
    None until the tank is calibrated (empty and full distances set)."""
    empty, full = device.reservoir_empty_cm, device.reservoir_full_cm
    if empty is None or full is None or empty == full:
        return None
    return {"empty_cm": float(empty), "full_cm": float(full), "critical_pct": device.critical_level_pct}


class DeviceSyncView(APIView):
    """ESP32 -> server every reading interval: its upload number (seq), readings and finished command results.
    Server -> ESP32: the commands to carry out now (a stop when an automatic run reached the target moisture)."""
    authentication_classes = [DeviceKeyAuthentication]
    permission_classes = [IsDevice]

    def post(self, request):
        device = request.auth
        ser = s.DeviceSyncSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        data = ser.validated_data
        now = timezone.now()
        errors = []
        for r in data.get("results", []):
            try:
                engine.complete_command(device, r["command_id"], r["status"], r.get("run_s"), now)
            except engine.IrrigationError as exc:
                errors.append(str(exc))
        if ingest.count_upload(device, data.get("seq"), now) == "new":   # a repeated upload is not stored twice
            ingest.store_upload(device, data, now)
            engine.stop_at_target(device, now)
        engine.expire_commands(now)
        engine.evaluate_device(device, now)
        cmds = engine.next_commands(device, now)
        body = {"server_time": timezone.localtime(now), "interval_s": get_setting("reading_interval_s"),
                "max_run_s": get_setting("max_pump_run_s"), "tank": _tank_payload(device),
                "commands": _commands_payload(cmds)}
        if errors:
            body["errors"] = errors
        return Response(body)


class DeviceResultView(APIView):
    """ESP32 reports a finished pump run straight away: {"command_id": 12, "status": "done", "run_s": 45}."""
    authentication_classes = [DeviceKeyAuthentication]
    permission_classes = [IsDevice]

    def post(self, request):
        ser = s.CommandResultSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        try:
            cmd = engine.complete_command(request.auth, **{k: ser.validated_data.get(k) for k in
                                                         ("command_id", "status", "run_s")})
        except engine.IrrigationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
        return Response({"ok": True, "command_id": cmd.id, "status": cmd.status})


# ================================================================ farm assistant (Gemini)
class AssistantStatusView(APIView):
    """Whether the assistant is switched on (the frontend shows a setup message if not)."""

    def get(self, request):
        return Response({"enabled": assistant.is_configured(), "model": assistant.model_name()})


class AssistantChatView(APIView):
    """POST {message, language: en|ur, history: [{role: user|model, text}]} -> {reply, model, language}.

    The Gemini key never leaves the server. Limited per user (ASSISTANT_RATE, default 30 an hour)."""
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "assistant"

    def post(self, request):
        data = s.AssistantChatSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        try:
            result = assistant.answer(request.user, v["message"], v["history"], v["language"])
        except assistant.AssistantError as exc:
            return Response({"detail": exc.message, "code": exc.code}, status=exc.status)
        return Response(result)
