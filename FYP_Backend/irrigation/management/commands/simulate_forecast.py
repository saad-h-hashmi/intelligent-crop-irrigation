"""A SIMULATED rain forecast, for testing the proposal's rain scenarios on the real prototype
(proposal section 5.7: "forecast values will be simulated where necessary").

    python manage.py simulate_forecast --rain 1            # 1 mm every hour for the next 24 h (24 mm in all)
    python manage.py simulate_forecast --rain 0            # a dry forecast
    python manage.py simulate_forecast --recheck-now       # end every postponement: re-checked at the next pass
    python manage.py simulate_forecast --clear             # remove the simulated forecast

The rows are stored as source "simulated (test)", so they can be told apart from Open-Meteo's. The next
real weather refresh (setting weather_refresh_min, 60 min) replaces them, so run the test within the hour,
or run the command again. Only a farmer's own forecast is changed (--user, default: every farmer).
"""
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from irrigation.models import IrrigationSchedule, WeatherData

SOURCE = "simulated (test)"


class Command(BaseCommand):
    help = "Store a simulated rain forecast (for testing the rain scenarios)."

    def add_arguments(self, parser):
        parser.add_argument("--rain", type=float, help="Rain in mm per hour for every forecast hour.")
        parser.add_argument("--hours", type=int, default=24, help="How many hours ahead (default 24).")
        parser.add_argument("--user", help="Only this farmer (username). Default: every farmer.")
        parser.add_argument("--recheck-now", action="store_true",
                            help="End the current postponements, so the fields are re-checked at the next pass.")
        parser.add_argument("--clear", action="store_true", help="Remove the simulated forecast.")

    def handle(self, *args, **opts):
        users = get_user_model().objects.all()
        if opts["user"]:
            users = users.filter(username=opts["user"])
            if not users.exists():
                raise CommandError(f"No user called {opts['user']}.")
        if opts["rain"] is None and not opts["clear"] and not opts["recheck_now"]:
            raise CommandError("Give --rain MM, --recheck-now or --clear.")
        if opts["rain"] is not None and not (0 <= opts["rain"] <= 200 and 1 <= opts["hours"] <= 72):
            raise CommandError("--rain must be 0 to 200 mm per hour and --hours 1 to 72.")
        now = timezone.now()

        if opts["clear"]:
            n, _ = WeatherData.objects.filter(user__in=users, source=SOURCE).delete()
            self.stdout.write(f"Removed {n} simulated forecast rows.")

        if opts["rain"] is not None:
            rows = 0
            for user in users:
                WeatherData.objects.filter(user=user, kind=WeatherData.Kind.FORECAST).delete()
                WeatherData.objects.bulk_create([
                    WeatherData(user=user, kind=WeatherData.Kind.FORECAST, source=SOURCE,
                                valid_for=now + timedelta(hours=h, minutes=30), rain_mm=opts["rain"],
                                rain_probability_pct=90 if opts["rain"] > 0 else 0,
                                temperature_c=None, humidity_pct=None)
                    for h in range(opts["hours"])])
                rows += opts["hours"]
            total = round(opts["rain"] * opts["hours"], 1)
            self.stdout.write(f"Simulated forecast: {opts['rain']:g} mm/h for {opts['hours']} h ({total:g} mm) "
                              f"for {users.count()} farmer(s), {rows} rows. Real weather replaces it at the next refresh.")

        if opts["recheck_now"]:
            n = IrrigationSchedule.objects.filter(field__owner__in=users, postponed_until__gt=now).update(
                postponed_until=now - timedelta(seconds=1))
            self.stdout.write(f"Ended {n} postponement(s): those fields are re-checked at the next pass.")
