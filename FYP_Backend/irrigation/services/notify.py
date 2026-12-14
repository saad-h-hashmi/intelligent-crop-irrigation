"""Create notifications without flooding the farmer with repeats."""
from datetime import timedelta

from django.utils import timezone

from irrigation.models import Notification

from .config import get_setting


def notify(user, type_, severity, message, field=None, dedupe=True, now=None, params=None):
    """Create a notification unless the same unread alert (type + field) was raised recently.

    `message` is the English text; `params` holds the same facts as values (with a "kind" where a type
    has several wordings) so the dashboard can show the alert in English or Urdu."""
    now = now or timezone.now()
    if dedupe:
        since = now - timedelta(hours=get_setting("notification_repeat_hours"))
        exists = Notification.objects.filter(
            user=user, type=type_, field=field, is_read=False, created_at__gte=since
        ).exists()
        if exists:
            return None
    return Notification.objects.create(user=user, field=field, type=type_, severity=severity, message=message,
                                       params=params or {})
