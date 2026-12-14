"""Extra system settings used by the backend services (all editable in Django admin)."""
from django.db import migrations

SETTINGS = [
    ("default_soil_raw_dry", "3960",
     "Soil sensor raw value in dry air, used until a field has its own calibration "
     "(bench test of this project's sensors: about 3960)."),
    ("default_soil_raw_wet", "1500",
     "Soil sensor raw value in water, used until a field has its own calibration "
     "(bench test of this project's sensors: about 1500)."),
    ("sensor_stale_after_s", "180",
     "A field's soil reading older than this many seconds counts as missing."),
    ("command_timeout_s", "120",
     "Extra seconds after a pump command's run time before it is marked failed if the device has not reported."),
    ("decision_repeat_min", "60",
     "A 'blocked' or 'farmer check' decision for the same field is not repeated within this many minutes."),
    ("notification_repeat_hours", "6",
     "The same unread alert for the same field is not raised again within this many hours."),
]


def add(apps, schema_editor):
    SystemSetting = apps.get_model("irrigation", "SystemSetting")
    for name, value, description in SETTINGS:
        SystemSetting.objects.get_or_create(name=name, defaults={"value": value, "description": description})


def remove(apps, schema_editor):
    apps.get_model("irrigation", "SystemSetting").objects.filter(name__in=[s[0] for s in SETTINGS]).delete()


class Migration(migrations.Migration):
    dependencies = [("irrigation", "0003_helper_views")]
    operations = [migrations.RunPython(add, remove)]
