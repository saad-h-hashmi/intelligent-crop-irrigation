from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("crops", views.CropViewSet, basename="crop")
router.register("devices", views.DeviceViewSet, basename="device")
router.register("fields", views.FieldViewSet, basename="field")
router.register("decisions", views.DecisionViewSet, basename="decision")
router.register("commands", views.CommandViewSet, basename="command")
router.register("irrigation-events", views.EventViewSet, basename="irrigation-event")
router.register("fertilizer-applications", views.FertilizerApplicationViewSet, basename="fertilizer-application")
router.register("notifications", views.NotificationViewSet, basename="notification")

urlpatterns = [
    path("health/", views.HealthView.as_view(), name="health"),
    path("auth/register/", views.RegisterView.as_view(), name="register"),
    path("auth/login/", views.LoginView.as_view(), name="login"),
    path("auth/logout/", views.LogoutView.as_view(), name="logout"),
    path("auth/me/", views.MeView.as_view(), name="me"),
    path("dashboard/", views.DashboardView.as_view(), name="dashboard"),
    path("weather/", views.WeatherView.as_view(), name="weather"),
    path("water-usage/", views.WaterUsageView.as_view(), name="water-usage"),
    path("settings/", views.SettingsView.as_view(), name="settings"),
    path("assistant/status/", views.AssistantStatusView.as_view(), name="assistant-status"),
    path("assistant/chat/", views.AssistantChatView.as_view(), name="assistant-chat"),
    # ESP32
    path("device/sync/", views.DeviceSyncView.as_view(), name="device-sync"),
    path("device/command-result/", views.DeviceResultView.as_view(), name="device-command-result"),
    path("api-auth/", include("rest_framework.urls")),   # log in on the browsable API pages
    path("", include(router.urls)),
]
