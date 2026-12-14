"""A pretend ESP32 for testing the backend without the hardware.

It talks to the running server exactly like the real firmware will:
POST /api/device/sync/ with readings, carries out the returned commands, reports the results.
The soil slowly dries out; a pump run makes it wetter; the tank level drops as water is used.
All values are SIMULATED test values, not measurements.

    python manage.py simulate_device --key <device api key>
    python manage.py simulate_device --key <key> --url http://127.0.0.1:8000 --every 5 --cycles 40
"""
import json
import random
import time
import urllib.error
import urllib.request

from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Simulate the ESP32 talking to the backend (for testing without hardware)."

    def add_arguments(self, parser):
        parser.add_argument("--key", required=True, help="Device API key (from /api/devices/).")
        parser.add_argument("--url", default="http://127.0.0.1:8000", help="Backend base URL.")
        parser.add_argument("--every", type=float, default=5.0, help="Seconds between syncs (default 5).")
        parser.add_argument("--cycles", type=int, default=0, help="Number of syncs (0 = run until Ctrl+C).")
        parser.add_argument("--start-raw", type=int, default=2900, help="Starting soil raw value for every channel.")
        parser.add_argument("--dry-step", type=int, default=25, help="Raw increase per sync (soil drying).")
        parser.add_argument("--tank-cm", type=float, default=5.0, help="Starting ultrasonic distance to the water (cm).")
        parser.add_argument("--fast-pump", action="store_true", help="Finish pump runs at once instead of waiting.")

    def _post(self, url, key, body):
        req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                     headers={"Content-Type": "application/json", "X-Device-Key": key})
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                return json.loads(resp.read().decode())
        except urllib.error.HTTPError as exc:
            raise CommandError(f"HTTP {exc.code}: {exc.read().decode()[:300]}")
        except urllib.error.URLError as exc:
            raise CommandError(f"Cannot reach {url}: {exc.reason}. Is 'python manage.py runserver' running?")

    def handle(self, *args, **o):
        sync_url = o["url"].rstrip("/") + "/api/device/sync/"
        raw = {1: o["start_raw"], 2: o["start_raw"] + 60, 3: o["start_raw"] - 60}
        distance = o["tank_cm"]
        results, n = [], 0
        self.stdout.write(self.style.WARNING("SIMULATED device - values are not real measurements."))
        while o["cycles"] == 0 or n < o["cycles"]:
            n += 1
            for ch in raw:
                raw[ch] = min(4000, raw[ch] + o["dry_step"] + random.randint(-5, 5))
            body = {
                "seq": n,                            # numbered like the real ESP32's uploads
                "temperature_c": round(random.uniform(17, 24), 1),
                "humidity_pct": round(random.uniform(45, 70), 1),
                "distance_cm": round(distance, 1),
                "light_lux": round(random.uniform(30, 45)),
                "soil": [{"channel": ch, "raw": v} for ch, v in raw.items()],
            }
            if results:
                body["results"], results = results, []
            reply = self._post(sync_url, o["key"], body)
            cmds = reply.get("commands", [])
            self.stdout.write(f"#{n} sent raw={dict(raw)} tank={distance:.1f}cm -> commands={cmds}")
            for c in cmds:
                if c["action"] == "start":
                    run = c["duration_s"]
                    if not o["fast_pump"]:
                        time.sleep(min(run, 3))      # pretend to run (shortened)
                    raw[c["channel"]] = max(1500, raw[c["channel"]] - run * 12)
                    distance += run * 0.02           # tank level falls a little
                    results.append({"command_id": c["id"], "status": "done", "run_s": run})
                    self.stdout.write(f"   pump {c['channel']} ran {run} s")
            time.sleep(o["every"])
        if results:
            self._post(sync_url, o["key"], {"seq": n + 1, "results": results,
                                            "soil": [{"channel": c, "raw": v} for c, v in raw.items()]})
