# FYP_Firmware - the final ESP32 program

The ESP32 program of the Intelligent Crop Irrigation and Fertilizer Management System.
It reads the sensors, sends them to the backend (Django on the laptop) over Wi-Fi, and runs the pumps the
backend asks for. The backend makes every watering decision; the ESP32 carries them out safely.

## Files

| File | What it is |
|---|---|
| `FYP_Firmware.ino` | The program: sensors, Wi-Fi, talking to the backend, pumps, the blue light, the Serial Monitor |
| `config.h` | Pins (same as the breadboard and the test programs) and timings |
| `secrets.h` | Your Wi-Fi name and password, the laptop's address and the device key. **Fill in before uploading. Keep it private.** The GitHub copy has `secrets.example.h` instead: copy it to `secrets.h` first. |
| `src/fyp_core.h` | The pump rules, the upload it sends and the reply it reads (no hardware code, so it is also tested on a PC) |
| `src/rtc_state.h` | What it remembers through an unexpected restart |
| `extras/host_tests/` | Tests that run on a PC (not needed on the ESP32) |

Libraries: only the **DHT sensor library** (already installed). Board: **ESP32 Dev Module** (esp32 by Espressif 4.0.0).

## Upload

1. Open `FYP_Firmware.ino` in the Arduino IDE (the other files open as tabs).
2. In the `secrets.h` tab, type your Wi-Fi name and password, the laptop's address and the device key.
3. Board **ESP32 Dev Module**, port **COM3**, then **Upload**.
4. Open the Serial Monitor at **115200** baud.

## How it behaves

| When | What the ESP32 does |
|---|---|
| Every 60 s (the backend sets this) | Powers the soil probes and the DHT22 for 2 s, reads every sensor and sends the readings to `POST /api/device/sync/` |
| The reply has a `start` | Switches that pump on for `duration_s` (at most `max_run_s`, 300 s) |
| The reply has a `stop` | Switches that pump off and reports the run as `stopped` |
| A pump finishes | Re-reads the sensors and reports at once (about 2 s later), so the next queued field starts within seconds |
| While a pump runs | Sends readings about every 10 s (so a Stop arrives quickly) and checks the tank level every 2 s |
| The laptop cannot be reached | Keeps the results and sends them when it can; tries again after 10 s, 20 s, 40 s, then every minute |
| Every upload | Carries a number (1, 2, 3 ...), so the backend can count uploads that never arrived (Settings > Device shows the delivery rate) |
| The backend sends a stop | Switches the pump off at once: the Stop button, or an automatic run whose soil has reached the stage's target moisture |

## Safety rules (from the build record)

- All relays are OFF at power-up and after a reset.
- Only one pump runs at a time; a second start while one runs is refused.
- No pump runs longer than `max_run_s` (300 s). A hardware timer switches it off on time even if the program is busy with Wi-Fi.
- No start when the tank level cannot be read (no echo) or is at or below the critical level.
  A running pump is stopped after 3 critical readings in a row, even when Wi-Fi is down.
- The resistive soil probes and the DHT22 are powered only while being read (about 2 s a minute), which slows the probes' corrosion.
- If the soil sensors and the DHT22 all stop answering together (the pump-noise problem), their power is switched off and on before readings are sent.
- If the program ever stops running for 60 s, the ESP32 switches the relays off and restarts.
- If it restarts in the middle of a pump run, it reports that run as `failed` with the seconds it ran, so the water is still counted.

## The blue light

| Light | Meaning |
|---|---|
| Steady on | A pump is running |
| Fast blink | No Wi-Fi yet, or `secrets.h` not filled in |
| Slow blink | Wi-Fi is fine but the laptop is not answering, or it refused the device key |
| Short flash every 3 s | Everything is working |

## Serial Monitor

A status line with every reading (each upload, and every 5 s while nothing is being uploaded), for example:

    [125 s] Soil raw 1/2/3: 2875 / 3001 / 2950 | Tank: 12.3 cm (71%) | 21.5 C 55% | 38 lux | server OK 4 s ago

The raw soil values and the tank distance are the numbers used for calibration
(the dashboard also has "Use latest reading" buttons for them).

## Tests on a PC

`extras/host_tests` builds this same program for a PC with a simulated board and runs it against the real backend.
See `extras/host_tests/README.md`. Last run (8 Dec 2026): 84 unit checks and 51 end-to-end checks passed (output in `extras/host_tests/last_run.txt`).
