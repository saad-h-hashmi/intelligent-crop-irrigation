#!/usr/bin/env python3
"""End-to-end test of the ESP32 program with the real backend, on a PC.

The real FYP_Firmware.ino is compiled for the PC with a simulated board (sim.cpp): simulated pots, tank,
sensors and pumps, and a clock that runs as fast as the program allows. Its uploads go to the real
Django backend. This driver creates a test account, device and three fields, then runs the scenarios
below and checks what the program did (which pump ran, for how long) and what the backend recorded.

    python3 run_e2e.py --backend http://127.0.0.1:8031

All values here are SIMULATED test values, not measurements.
"""
import argparse
import json
import os
import random
import shutil
import string
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from datetime import date, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
SKETCH = os.path.normpath(os.path.join(HERE, "..", ".."))
WRAP_START_MS = 2**32 - 90_000          # 90 s before millis() wraps round (after 49.7 days)


def http(method, url, body=None, headers=None):
    data = None if body is None else (body if isinstance(body, bytes) else json.dumps(body).encode())
    req = urllib.request.Request(url, data=data, method=method,
                                 headers={"Content-Type": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


class Api:
    def __init__(self, base):
        self.base = base.rstrip("/") + "/api/"
        self.token = None

    def call(self, method, path, body=None):
        headers = {"Authorization": f"Token {self.token}"} if self.token else {}
        code, text = http(method, self.base + path, body, headers)
        try:
            return code, json.loads(text)
        except ValueError:
            return code, text


class Device:
    """The firmware program running on the simulated board."""

    def __init__(self, binary, extra_env=None):
        env = dict(os.environ, **(extra_env or {}))
        self.p = subprocess.Popen([binary], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1,
                                  env=env)
        self.serial, self.relay, self.power, self.posts, self.pending_sets = [], [], [], [], []
        self.fail_next = 0
        self.t = 0.0

    def set(self, **values):
        self.pending_sets += [f"{k}={v}" for k, v in values.items()]

    def handle_one(self):
        while True:
            line = self.p.stdout.readline()
            if not line:
                raise AssertionError("the program stopped:\n" + "\n".join(self.serial[-25:]))
            line = line.rstrip("\n")
            if line.startswith("@@POWER "):
                _, state, t = line.split()
                self.power.append((state == "on", float(t)))
            elif line.startswith("@@RELAY "):
                _, ch, state, t = line.split()
                self.relay.append((int(ch), state == "on", float(t)))
            elif line.startswith("@@VIOLATION"):
                raise AssertionError(line)
            elif line.startswith("@@RESTART"):
                raise AssertionError("unexpected restart: " + line + "\n" + "\n".join(self.serial[-15:]))
            elif line.startswith("@@POST "):
                _, t, url, key, body = line.split(" ", 4)
                self.t = float(t)
                for s in self.pending_sets:
                    self.p.stdin.write("@@SET " + s + "\n")
                self.pending_sets = []
                rec = {"t": self.t, "url": url, "key": key, "body": json.loads(body), "code": -1, "reply": None}
                if self.fail_next > 0:
                    self.fail_next -= 1
                    self.p.stdin.write("@@REPLY -1\n")
                else:
                    code, text = http("POST", url, body.encode(), {"X-Device-Key": key})
                    rec["code"] = code
                    rec["reply"] = json.loads(text) if code == 200 else text
                    self.p.stdin.write(f"@@REPLY {code} {text}\n")
                self.p.stdin.flush()
                self.posts.append(rec)
                return rec
            else:
                self.serial.append(line)

    def until(self, cond, what, max_posts=80):
        for _ in range(max_posts):
            rec = self.handle_one()
            if cond(rec):
                return rec
        raise AssertionError(f"not reached within {max_posts} uploads: {what}")

    def runs(self, ch=None):
        """Finished relay runs [(channel, on_time, off_time)], ignoring the microsecond pulse at power-up."""
        out, started = [], {}
        for c, on, t in self.relay:
            if on:
                started[c] = t
            elif c in started:
                t0 = started.pop(c)
                if t - t0 >= 0.001:
                    out.append((c, t0, t))
        return [r for r in out if ch is None or r[0] == ch]

    def powered_seconds(self, t0, t1):
        """How long the soil boards + DHT22 were powered between t0 and t1."""
        total, on_since = 0.0, None
        for on, t in self.power:
            if on and on_since is None:
                on_since = t
            elif not on and on_since is not None:
                total += max(0.0, min(t, t1) - max(on_since, t0))
                on_since = None
        if on_since is not None:
            total += max(0.0, t1 - max(on_since, t0))
        return total

    def stop(self):
        self.p.kill()
        self.p.wait()


def reported(cmd_id):
    return lambda rec: rec["code"] == 200 and any(r["command_id"] == cmd_id for r in rec["body"].get("results", []))


def delivered(cmd_id):
    return lambda rec: rec["code"] == 200 and any(c["id"] == cmd_id for c in rec["reply"]["commands"])


class Checks:
    def __init__(self):
        self.n, self.failed = 0, []

    def __call__(self, cond, text):
        self.n += 1
        print(("  ok   " if cond else "  FAIL ") + text)
        if not cond:
            self.failed.append(text)


def build(key, backend):
    work = tempfile.mkdtemp(prefix="fw_e2e_")
    src = os.path.join(work, "FYP_Firmware")
    shutil.copytree(SKETCH, src, ignore=shutil.ignore_patterns("*.o"))
    with open(os.path.join(src, "secrets.h"), "w") as f:
        f.write('#define WIFI_NAME "simulated-wifi"\n#define WIFI_PASSWORD "simulated-password"\n'
                f'#define SERVER_URL "{backend.rstrip("/")}/api"\n#define DEVICE_KEY "{key}"\n')
    binary = os.path.join(work, "fw_sim")
    mock = os.path.join(src, "extras", "host_tests")
    subprocess.run(["g++", "-std=gnu++17", "-O1", "-Wall", "-Wextra", "-Werror", "-Wno-unused-parameter",
                    "-I", os.path.join(mock, "mock"), "-I", src, os.path.join(mock, "host_main.cpp"),
                    os.path.join(mock, "sim.cpp"), "-o", binary], check=True)
    return binary


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--backend", default="http://127.0.0.1:8031")
    args = ap.parse_args()
    ok = Checks()
    api = Api(args.backend)

    # ---------------------------------------------------------------- test account, device, fields
    user = "fwtest_" + "".join(random.choices(string.ascii_lowercase, k=6))
    code, d = api.call("POST", "auth/register/", {"username": user, "password": "Firmware-test-2026",
                                                  "location_name": "Lahore", "latitude": 31.5204, "longitude": 74.3587})
    assert code == 201, d
    api.token = d["token"]
    code, crops = api.call("GET", "crops/")
    crops = crops["results"] if isinstance(crops, dict) else crops
    crop = {c["name"]: c["id"] for c in crops}
    code, dev = api.call("POST", "devices/", {"name": "ESP32 (simulated, firmware test)", "reservoir_empty_cm": 30,
                                              "reservoir_full_cm": 5, "reservoir_capacity_l": 20,
                                              "low_level_pct": 25, "critical_level_pct": 10})
    assert code == 201, dev
    key = dev["api_key"]
    fid = {}
    for ch, name in [(1, "Wheat"), (2, "Rice (Basmati)"), (3, "Sugarcane")]:
        code, f = api.call("POST", "fields/", {"name": f"Test pot {ch}", "crop": crop[name], "device": dev["id"],
                                               "channel": ch, "planting_date": str(date.today() - timedelta(days=30)),
                                               "area_m2": 0.05, "pump_flow_ml_s": 17.4, "soil_raw_dry": 3960,
                                               "soil_raw_wet": 1500})
        assert code == 201, f
        fid[ch] = f["id"]
    print(f"Test account {user}, device {dev['id']}, fields {fid}")

    binary = build(key, args.backend)
    print("Firmware built for the PC with the simulated board\n")

    def event(cmd_id):
        code, evs = api.call("GET", "irrigation-events/")
        evs = evs["results"] if isinstance(evs, dict) else evs
        return next((e for e in evs if e.get("command") == cmd_id), None)

    def irrigate(ch, seconds):
        code, c = api.call("POST", f"fields/{fid[ch]}/irrigate/", {"duration_s": seconds})
        assert code == 201, (code, c)
        return c["id"]

    dv = Device(binary)
    try:
        # 1. start-up and the first upload
        print("1. Start-up and first upload")
        first = dv.until(lambda r: r["code"] == 200, "first upload")
        b = first["body"]
        ok(first["url"] == args.backend.rstrip("/") + "/api/device/sync/", "uploads go to /api/device/sync/")
        ok(first["key"] == key, "the device key is sent in X-Device-Key")
        ok(len(b["soil"]) == 3 and all(1550 < s["raw"] < 1700 for s in b["soil"]), "three soil values (wet pots)")
        ok(abs(b["temperature_c"] - 22.0) < 0.05 and abs(b["humidity_pct"] - 60) < 0.05, "temperature and humidity")
        ok(abs(b["distance_cm"] - 8.0) < 0.15, f"tank distance {b['distance_cm']} cm (stray echoes filtered)")
        ok(abs(b["light_lux"] - 350) < 1, "light level")
        ok(first["reply"]["tank"] == {"empty_cm": 30.0, "full_cm": 5.0, "critical_pct": 10}
           and first["reply"]["max_run_s"] == 300, "the backend sends the tank limits and the 300 s limit")
        ok(not dv.runs(), "no pump ran by itself")
        nxt = dv.until(lambda r: True, "second upload")
        ok(59 <= nxt["t"] - first["t"] <= 63, f"next upload {nxt['t'] - first['t']:.1f} s later (every 60 s)")
        on_s = dv.powered_seconds(first["t"], nxt["t"])
        ok(on_s / (nxt["t"] - first["t"]) < 0.06,
           f"soil probes + DHT22 powered {on_s:.1f} s of {nxt['t'] - first['t']:.0f} s (only while read)")

        # 2. automatic watering: pot 1 dries out; the backend starts the pump by itself and stops it when the
        #    soil reaches the stage's target moisture (proposal Figure 3: "stop at the upper moisture limit")
        print("2. Pot 1 dries out: automatic watering, stopped at the target moisture")
        dv.set(soil1=3800, wet=20)
        start = dv.until(lambda r: r["code"] == 200 and any(c["action"] == "start" and c["channel"] == 1
                                                            for c in r["reply"]["commands"]), "automatic start", max_posts=10)
        c2 = [c for c in start["reply"]["commands"] if c["channel"] == 1][0]
        stop = dv.until(lambda r: r["code"] == 200 and any(c["action"] == "stop" and c["channel"] == 1
                                                           for c in r["reply"]["commands"]), "stop at the target", max_posts=40)
        target_raw = round(3960 - 0.85 * (3960 - 1500))             # 85 % (wheat, tillering) with this calibration
        soil_at_stop = [x["raw"] for x in stop["body"]["soil"] if x["channel"] == 1][0]
        ok(soil_at_stop <= target_raw, f"the stop came with a reading at the target (raw {soil_at_stop} <= {target_raw})")
        rep = dv.until(reported(c2["id"]), "automatic run reported", max_posts=10)
        res = [r for r in rep["body"]["results"] if r["command_id"] == c2["id"]][0]
        e = event(c2["id"])
        run = dv.runs(1)[-1]
        ok(res["status"] == "stopped" and res["run_s"] < c2["duration_s"],
           f"automatic run stopped early: {res['run_s']} s of {c2['duration_s']} s")
        ok(run[2] - stop["t"] < 1.0, f"pump 1 off {run[2] - stop['t']:.2f} s after the stop arrived")
        ok(e["source"] == "auto" and e["result"] == "stopped" and e["stop_reason"] == "target_reached",
           f"backend event: {e['source']}, {e['result']}, {e['stop_reason']}, {e['water_l']} L (estimated)")
        dv.set(wet=8)
        dv.until(lambda r: True, "wetting back to normal")

        # 3. a manual run of 30 s
        print("3. Manual watering of pot 1 for 30 s")
        before_raw = [x["raw"] for x in dv.posts[-1]["body"]["soil"] if x["channel"] == 1][0]
        c1 = irrigate(1, 30)
        dv.until(delivered(c1), "start delivered")
        rep = dv.until(reported(c1), "result reported")
        run = dv.runs(1)[-1]
        ok(abs((run[2] - run[1]) - 30.0) < 0.01, f"pump 1 ran {run[2] - run[1]:.3f} s")
        ok(rep["t"] - run[2] < 3.5, f"reported {rep['t'] - run[2]:.1f} s after the pump stopped")
        res = [r for r in rep["body"]["results"] if r["command_id"] == c1][0]
        ok(res["status"] == "done" and res["run_s"] == 30, "result: done, 30 s")
        e = event(c1)
        ok(e and e["result"] == "completed" and float(e["water_l"]) == 0.52, f"backend event: {e and (e['result'], e['water_l'])} (30 s x 17.4 mL/s)")
        after_raw = [x["raw"] for x in rep["body"]["soil"] if x["channel"] == 1][0]
        ok(after_raw < before_raw - 150, f"pot 1 soil wetter after watering (raw {before_raw} -> {after_raw})")

        # 4. three fields queued at once: one pump at a time, back to back
        print("4. Pots 1, 2 and 3 queued together (20 s each)")
        ids = [irrigate(ch, 20) for ch in (1, 2, 3)]
        before = len(dv.runs())
        dv.until(reported(ids[2]), "all three reported", max_posts=40)
        runs = dv.runs()[before:]
        ok([r[0] for r in runs] == [1, 2, 3], f"pumps ran in order {[r[0] for r in runs]}")
        ok(all(abs((r[2] - r[1]) - 20) < 0.01 for r in runs), "each ran 20 s")
        ok(all(runs[i + 1][1] >= runs[i][2] for i in range(2)), "never two pumps at once")
        gaps = [runs[i + 1][1] - runs[i][2] for i in range(2)]
        ok(all(g < 4 for g in gaps), f"next pump started {max(gaps):.1f} s after the last one stopped")
        ok(all(event(i) and event(i)["result"] == "completed" for i in ids), "three completed events")

        # 5. stopped from the dashboard
        print("5. Pot 2 for 120 s, stopped from the dashboard")
        c4 = irrigate(2, 120)
        dv.until(delivered(c4), "start delivered")
        dv.until(lambda r: True, "one upload during the run")
        code, _ = api.call("POST", f"fields/{fid[2]}/stop/")
        ok(code in (200, 201, 202), f"stop accepted ({code})")
        stop_t = dv.t
        rep = dv.until(reported(c4), "stopped run reported")
        run = dv.runs(2)[-1]
        res = [r for r in rep["body"]["results"] if r["command_id"] == c4][0]
        ok(run[2] - stop_t <= 11.0, f"pump stopped {run[2] - stop_t:.1f} s after the Stop (one 10 s upload cycle while running)")
        ok(res["status"] == "stopped" and 15 <= res["run_s"] <= 25, f"result: {res['status']}, {res['run_s']} s")
        ok(event(c4)["result"] == "stopped" and event(c4)["stop_reason"] == "farmer", "backend event: stopped by the farmer")

        # 6. the tank runs dry during a run while the laptop cannot be reached: the ESP32 stops the pump itself
        print("6. Tank running dry during a run, laptop not answering")
        dv.set(tank=26.0, drain=0.15)
        dv.until(lambda r: True, "tank change applied")
        c5 = irrigate(3, 120)
        dv.until(delivered(c5), "start delivered")
        n3 = len(dv.runs(3))
        dv.fail_next = 1000
        dv.until(lambda r: len(dv.runs(3)) > n3, "pump 3 stopped", max_posts=40)
        run = dv.runs(3)[-1]
        ok(run[2] - run[1] < 30, f"pump 3 stopped after {run[2] - run[1]:.1f} s (asked for 120 s)")
        ok(any("tank is critically low" in s for s in dv.serial), "stopped by the ESP32 itself")
        dv.fail_next = 0
        rep = dv.until(reported(c5), "reported once the laptop answers again")
        res = [r for r in rep["body"]["results"] if r["command_id"] == c5][0]
        ok(res["status"] == "stopped", f"result: {res['status']}, {res['run_s']} s")
        ok(event(c5)["result"] == "stopped" and event(c5)["stop_reason"] == "tank_critical",
           "backend event: stopped because the tank was critically low")
        code, refused = api.call("POST", f"fields/{fid[3]}/irrigate/", {"duration_s": 20})
        ok(code == 409, f"backend refuses watering while the tank is critical ({code})")
        dv.set(tank=8.0, drain=0.02175)
        dv.until(lambda r: True, "tank refilled")
        dv.until(lambda r: True, "level read after refill")

        # 7. no echo from the ultrasonic sensor: the ESP32 refuses to start
        print("7. No echo from the tank sensor")
        dv.set(echo=0)
        dv.until(lambda r: True, "echo off")
        c6 = irrigate(1, 30)
        n_runs = len(dv.runs(1))
        rep = dv.until(reported(c6), "refusal reported")
        res = [r for r in rep["body"]["results"] if r["command_id"] == c6][0]
        ok(len(dv.runs(1)) == n_runs, "pump 1 did not run")
        ok(res["status"] == "failed" and res["run_s"] == 0, "reported as failed, 0 s")
        ok(event(c6)["result"] == "failed", "backend event: failed")
        ok(rep["body"]["distance_cm"] is None, "distance sent as null")
        dv.set(echo=1)
        dv.until(lambda r: True, "echo back")

        # 8. Wi-Fi / laptop away during a run: the run still ends on time and is reported later
        print("8. Laptop not answering during a 25 s run")
        c7 = irrigate(2, 25)
        dv.until(delivered(c7), "start delivered")
        dv.fail_next = 3
        rep = dv.until(reported(c7), "reported after the laptop is back")
        run = dv.runs(2)[-1]
        ok(abs((run[2] - run[1]) - 25) < 0.01, f"pump 2 still ran exactly {run[2] - run[1]:.3f} s")
        failed_posts = [p for p in dv.posts if p["code"] == -1 and p["t"] > run[1]]
        ok(len(failed_posts) == 3, "3 uploads failed meanwhile")
        ok(any(p["t"] - run[2] < 3 for p in failed_posts), "a finished run is reported at once, even between retries")

        # 8b. the laptop away for longer, nothing running: retries spread out (10 s, 20 s, 40 s, then 60 s)
        print("8b. Laptop away for a while, nothing running")
        dv.until(lambda r: r["code"] == 200, "a normal upload")
        dv.fail_next = 4
        tries = [dv.handle_one() for _ in range(5)]
        gaps = [b["t"] - a["t"] for a, b in zip(tries, tries[1:])]
        want = [10, 20, 40, 60]
        ok(all(w <= g < w + 5 for g, w in zip(gaps, want)) and tries[-1]["code"] == 200,
           "retries after " + ", ".join(f"{g:.1f} s" for g in gaps) + " (10, 20, 40, 60 s + about 2.6 s of reading)")
        ok(event(c7)["result"] == "completed", "backend event: completed")

        # 9. pump noise: the sensors drop out when a pump switches off; the ESP32 recovers them first
        print("9. Pump noise knocks the sensors out at switch-off")
        dv.set(noise=1)
        dv.until(lambda r: True, "noise on")
        c8 = irrigate(1, 15)
        rep = dv.until(reported(c8), "result reported")
        b = rep["body"]
        ok(any("switching their power off and on" in s for s in dv.serial), "the ESP32 switched the sensor power off and on")
        ok(b["temperature_c"] is not None and all(s["raw"] < 4090 for s in b["soil"]), "the upload after the run has good values")
        dv.set(noise=0)
        dv.until(lambda r: True, "noise off")

        # 10. every upload is numbered; the backend counts the ones that never arrived
        print("10. Numbered uploads (data-transfer reliability)")
        dv.until(lambda r: r["code"] == 200, "a normal upload")
        seqs = [p["body"]["seq"] for p in dv.posts]
        ok(seqs == list(range(1, len(seqs) + 1)), f"uploads numbered 1 to {len(seqs)}, one after another")
        code, d = api.call("GET", f"devices/{dev['id']}/")
        got = sum(1 for p in dv.posts if p["code"] == 200)
        lost = sum(1 for p in dv.posts if p["code"] == -1)
        u = d["uploads"]
        ok(u["received"] == got and u["missed"] == lost and u["repeats"] == 0,
           f"backend counted {u['received']} received and {u['missed']} missed (driver: {got} and {lost}); "
           f"{u['delivered_pct']} % delivered")
    finally:
        dv.stop()

    # 11. millis() wraps round after 49.7 days: a run across the wrap still lasts its time, no false restart
    print("11. A run across the 49-day wrap of the clock (and a fresh power-on)")
    dw = Device(binary, {"FW_START_MS": str(WRAP_START_MS)})
    try:
        dw.until(lambda r: r["code"] == 200, "first upload")
        c10 = irrigate(3, 60)
        dw.until(delivered(c10), "start delivered")
        rep = dw.until(reported(c10), "result reported")
        run = dw.runs(3)[-1]
        wrap_s = 2**32 / 1000.0
        ok(run[1] < wrap_s < run[2], f"the run crossed the wrap ({run[1]:.0f} s -> {run[2]:.0f} s)")
        ok(abs((run[2] - run[1]) - 60) < 0.01, f"pump 3 ran {run[2] - run[1]:.3f} s")
        res = [r for r in rep["body"]["results"] if r["command_id"] == c10][0]
        ok(res["status"] == "done" and res["run_s"] == 60, "result: done, 60 s")
        nxt = dw.until(lambda r: True, "upload after the wrap")
        nxt2 = dw.until(lambda r: True, "next upload")
        ok(59 <= nxt2["t"] - nxt["t"] <= 63, "uploads keep their 60 s rhythm after the wrap")
        code, d = api.call("GET", f"devices/{dev['id']}/")
        ok(dw.posts[0]["body"]["seq"] == 1 and d["uploads"]["restarts"] == 1,
           "after a power-on the numbers start at 1 again; the backend counts it as a restart, not as lost uploads")
    finally:
        dw.stop()

    print(f"\n{ok.n} checks, {len(ok.failed)} failed")
    if ok.failed:
        print("Failed:\n  " + "\n  ".join(ok.failed))
    sys.exit(1 if ok.failed else 0)


if __name__ == "__main__":
    main()
