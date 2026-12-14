"""Figure 3 additions: why a run stopped, the settling wait setting, fertilizer applied outside the plan,
message numbers from the ESP32 and three new alert types."""

import django.db.models.deletion
from django.db import migrations, models

SETTINGS = [
    ("settle_after_watering_min", "30",
     "After a field is watered, automatic watering for it waits this many minutes so the soil sensor can show "
     "the new water (prototype default; a large field needs longer)."),
]


def add_settings(apps, schema_editor):
    SystemSetting = apps.get_model("irrigation", "SystemSetting")
    for name, value, description in SETTINGS:
        SystemSetting.objects.get_or_create(name=name, defaults={"value": value, "description": description})


def remove_settings(apps, schema_editor):
    apps.get_model("irrigation", "SystemSetting").objects.filter(name__in=[s[0] for s in SETTINGS]).delete()


class Migration(migrations.Migration):

    dependencies = [
        ("irrigation", "0006_decision_and_notification_params"),
    ]

    operations = [
        migrations.AddField(
            model_name="device",
            name="sync_counted_since",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="device",
            name="sync_missed",
            field=models.PositiveIntegerField(
                db_default=0,
                default=0,
                help_text="Uploads that never arrived (gaps in the numbers).",
            ),
        ),
        migrations.AddField(
            model_name="device",
            name="sync_received",
            field=models.PositiveIntegerField(
                db_default=0, default=0, help_text="Uploads received."
            ),
        ),
        migrations.AddField(
            model_name="device",
            name="sync_repeats",
            field=models.PositiveIntegerField(
                db_default=0,
                default=0,
                help_text="Uploads received twice (ignored the second time).",
            ),
        ),
        migrations.AddField(
            model_name="device",
            name="sync_restarts",
            field=models.PositiveIntegerField(
                db_default=0,
                default=0,
                help_text="Times the ESP32 started counting again from 1.",
            ),
        ),
        migrations.AddField(
            model_name="device",
            name="sync_seq",
            field=models.PositiveIntegerField(
                blank=True, help_text="Number of the last upload received.", null=True
            ),
        ),
        migrations.AddField(
            model_name="fertilizerapplication",
            name="fertilizer_name",
            field=models.CharField(
                blank=True,
                db_default="",
                default="",
                help_text="For applications outside the plan.",
                max_length=60,
            ),
        ),
        migrations.AddField(
            model_name="irrigationcommand",
            name="reason",
            field=models.CharField(
                blank=True, db_default="", default="", max_length=20
            ),
        ),
        migrations.AddField(
            model_name="irrigationevent",
            name="stop_reason",
            field=models.CharField(
                blank=True,
                db_default="",
                default="",
                help_text="Why a run stopped early: farmer, target_reached or tank_critical.",
                max_length=20,
            ),
        ),
        migrations.AlterField(
            model_name="fertilizerapplication",
            name="fertilizer_rule",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="applications",
                to="irrigation.fertilizerrule",
            ),
        ),
        migrations.AlterField(
            model_name="fertilizerapplication",
            name="recommended_kg",
            field=models.DecimalField(
                blank=True, decimal_places=4, max_digits=10, null=True
            ),
        ),
        migrations.AlterField(
            model_name="notification",
            name="type",
            field=models.CharField(
                choices=[
                    ("reservoir_low", "Reservoir low"),
                    ("reservoir_critical", "Reservoir critical"),
                    ("fertilizer_due", "Fertilizer due"),
                    ("irrigation_postponed", "Irrigation postponed"),
                    ("irrigation_event", "Irrigation event"),
                    ("sensor_fault", "Sensor fault"),
                    ("needs_water", "Needs water (automatic watering off)"),
                    ("weather_unavailable", "Rain forecast unavailable"),
                    ("rule_missing", "Growth stage without irrigation rule"),
                ],
                max_length=25,
            ),
        ),
        migrations.RunPython(add_settings, remove_settings),
    ]
