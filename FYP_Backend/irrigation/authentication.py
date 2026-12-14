"""The ESP32 identifies itself with its API key in the X-Device-Key header."""
from rest_framework import authentication, exceptions, permissions

from .models import Device


class DeviceKeyAuthentication(authentication.BaseAuthentication):
    header = "HTTP_X_DEVICE_KEY"

    def authenticate(self, request):
        key = request.META.get(self.header)
        if not key:
            return None
        device = Device.objects.select_related("owner").filter(api_key=key.strip()).first()
        if device is None:
            raise exceptions.AuthenticationFailed("Unknown device key.")
        return (device.owner, device)   # request.user = owner, request.auth = device

    def authenticate_header(self, request):
        return "X-Device-Key"


class IsDevice(permissions.BasePermission):
    message = "Send the device API key in the X-Device-Key header."

    def has_permission(self, request, view):
        return isinstance(request.auth, Device)
