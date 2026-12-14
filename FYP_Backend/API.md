# REST API reference

Base URL: `http://127.0.0.1:8000/api/` (from the ESP32: `http://<laptop IP>:8000/api/`).
All bodies are JSON. Times are ISO 8601 in Pakistan time (`+05:00`).

## Authentication

**Dashboard (React):** log in, keep the token, send it on every request:

    Authorization: Token 9f2c...e1

**ESP32:** send the device key (shown when the device is created):

    X-Device-Key: 4dd698020e7d563b673bc0c32ad15bb6

| Method | URL | Body | Returns |
|---|---|---|---|
| POST | `auth/register/` | `username, password, email?, first_name?, last_name?, phone?, location_name?, latitude?, longitude?` | `{token, user}` (201) |
| POST | `auth/login/` | `username, password` | `{token, user}`; 400 if wrong |
| POST | `auth/logout/` | - | 204 (token deleted) |
| GET / PATCH | `auth/me/` | any user/profile fields | the user with profile |
| GET | `health/` | - | `{status: "ok"}` (no login) |

Latitude and longitude are needed for the weather (Lahore: 31.5204, 74.3587).

## Dashboard

`GET dashboard/` returns everything the home page needs:

```json
{
  "user": {...},
  "server_time": "2026-12-07T05:23:24+05:00",
  "devices": [{"id": 1, "name": "ESP32 prototype", "online": true, "last_seen_at": "...",
               "latest": {"temperature_c": 21.4, "humidity_pct": 55.0, "light_lux": 38.0, "reservoir_level_pct": 48.8,
                          "reservoir_litres": 4.88, "reservoir_distance_cm": 17.8, "recorded_at": "..."},
               "reservoir_state": "ok", "reservoir_calibrated": true, "low_level_pct": 25, "critical_level_pct": 10}],
  "fields": [ <field status, see below> ],
  "weather": {"current": {...}, "forecast": [...], "rain_next_mm": 0.0, "rain_next_hours": 24,
              "significant_rain_mm": 10.0, "last_fetched_at": "..."},
  "fertilizer_due": [ <fertilizer application> ],
  "notifications_unread": 6,
  "latest_notifications": [ <notification> x5 ],
  "water_last_7_days": {"total_l": 12.76, "per_field": [{"field": 1, "field_name": "Field 1 - Wheat", "water_l": 4.26}]}
}
```

Field status (also `GET fields/{id}/status/`):

```json
{
  "id": 1, "name": "Field 1 - Wheat", "crop": {"id": 1, "name": "Wheat", "total_days": 150},
  "planting_date": "2026-11-07", "area_m2": 0.05, "days_since_planting": 30,
  "phase": "growing",                      // or "not_planted", "cycle_finished"
  "stage": {"id": 3, "name": "Tillering", "order": 3, "start_day": 25, "end_day": 59, "days_left_in_stage": 29},
  "irrigation_rule": {"irrigation_allowed": true, "moisture_trigger_pct": 45.0, "moisture_min_pct": 35.0,
                      "moisture_target_pct": 85.0, "interval_days": 35, "water_mm": 85.0,
                      "water_per_irrigation_l": 4.25, "pump_seconds": 213},
  "moisture": {"moisture_pct": 82.4, "raw": 1932, "is_valid": true, "recorded_at": "...", "stale": false},
  "calibrated": {"soil": false, "pump": true},
  "schedule": {"next_due_at": "2027-01-11T05:23:10+05:00", "postponed_until": null,
               "settling_until": null},    // after a run: no automatic watering until then (settle_after_watering_min)
  "active_command": null,                  // or {id, status: pending|sent, source, duration_s, ...}
  "last_irrigation": {"started_at": "...", "ended_at": "...", "water_l": 4.26, "duration_s": 213,
                      "result": "completed", "source": "auto",
                      "stop_reason": ""},  // when result is "stopped": target_reached, farmer or tank_critical (also when the ESP32 stopped the pump by itself)
  "last_decision": {"id": 1, "decided_at": "...", "trigger_type": "schedule", "outcome": "irrigate",
                    "reason": "Irrigate: the schedule is due (every 35 days) and moisture 53.6% is below the 85% target; ..."}
}
```

## Crops and settings (read only)

| Method | URL | Notes |
|---|---|---|
| GET | `crops/` | id, name, total_days, notes (`?detail=1` adds stages and rules) |
| GET | `crops/{id}/` | stages, each with `irrigation_rule` and `fertilizer_rules`, all with `source` |
| GET | `settings/` | system settings (edit them in the admin) |

## Devices

| Method | URL | Body / notes |
|---|---|---|
| GET / POST | `devices/` | `name, reservoir_empty_cm?, reservoir_full_cm?, reservoir_capacity_l?, low_level_pct?, critical_level_pct?`; the `api_key` is generated |
| GET / PATCH / DELETE | `devices/{id}/` | includes `uploads`: `{received, missed, repeats, restarts, last_seq, since, delivered_pct}`, where `delivered_pct` = received / (received + missed) |
| POST | `devices/{id}/regenerate-key/` | new `api_key` (update the firmware) |
| GET | `devices/{id}/status/` | same as one entry of `dashboard.devices` |
| POST | `devices/{id}/reset-counts/` | start counting the numbered uploads again (e.g. before a reliability test) |
| GET | `devices/{id}/readings/?hours=24` | `[{time, temperature_c, humidity_pct, light_lux, reservoir_distance_cm, reservoir_level_pct, soil: {"1": raw, ...}}]` (max 500 points) |

## Fields

| Method | URL | Body / notes |
|---|---|---|
| GET / POST | `fields/` | `name, crop, planting_date, area_m2, soil_type?, soil_fertility?, device?, channel?, soil_raw_dry?, soil_raw_wet?, pump_flow_ml_s?, is_active?` |
| GET / PATCH / DELETE | `fields/{id}/` | changing crop, date, area or fertility recalculates reminders |
| GET | `fields/{id}/status/` | see above |
| GET | `fields/{id}/readings/?hours=24` | `[{time, moisture_pct, raw, is_valid}]` for the moisture graph |
| GET | `fields/{id}/fertilizer-plan/` | every dose of the season: `due_date, fertilizer_name, recommended_kg, recommended_g, instructions, source, status` (`upcoming`, `due`, `applied`, `skipped`) |
| POST | `fields/{id}/irrigate/` | manual start: `{"duration_s": 30}` or `{"water_l": 2.5}` or `{}` (stage amount). 201 = queued; 409 with `detail` if refused (reservoir critical, already running, not connected) |
| POST | `fields/{id}/stop/` | cancels a queued start or sends a stop to the running pump |
| POST | `fields/{id}/evaluate/` | runs the decision engine for this field now |

`soil_type`: `sandy, sandy_loam, loam, clay_loam, clay`. `soil_fertility`: `low, medium, high`.
For rice, `planting_date` is the transplanting date.

## History

| Method | URL | Filters |
|---|---|---|
| GET | `decisions/` | `?field=1&outcome=postpone&limit=100` - each with `trigger_type, outcome, reason`, inputs (`moisture_pct, reservoir_level_pct, forecast_rain_mm`) and `water_planned_l` |
| GET | `commands/` | `?field=1` - pump commands and their status |
| GET | `irrigation-events/` | `?field=1` - `started_at, ended_at, duration_s, water_l` (estimated: run time x pump flow), `result (completed/stopped/failed), source (auto/manual), stop_reason (target_reached/farmer/tank_critical, when stopped)` |
| GET | `water-usage/?days=7&field=1` | `{daily: [{date, field, field_name, water_l}], weekly: [...], totals: [...], total_l}` |

Decision outcomes: `irrigate`, `postpone`, `not_needed`, `blocked` (reservoir critical), `farmer_check` (sensor problem or pump not calibrated).
Triggers: `low_moisture`, `schedule`, `recheck`, `manual`.

Every decision (and every notification) also has `params`: the facts behind the English `reason`/`message`,
so the dashboard can write the same sentence in Urdu. `params.kind` says which sentence, e.g.

```json
{"kind": "rain_expected", "field": "Field 1 - Wheat", "rain_mm": 12.4, "hours": 24, "significant_mm": 10.0,
 "wait_hours": 24, "moisture_pct": 41.2, "min_pct": 35.0}
```

Kinds in decisions: `below_trigger`, `schedule_due`, `recheck`, `below_min_while_waiting` (watering),
`moist_enough`, `rain_came`, `rain_expected`, `reservoir_critical`, `sensor_problem`, `pump_not_calibrated`,
`manual`, `manual_refused`.
Kinds in notifications: `rain_expected`, `blocked`, `sensor`, `pump_not_calibrated`, `completed`, `stopped`,
`failed`, `no_confirmation`, `tank`, `device_silent`, plus fertilizer reminders.
Rows made before `params` existed have `{}`; show `reason`/`message` for those.

## Fertilizer

| Method | URL | Body / notes |
|---|---|---|
| GET | `fertilizer-applications/?status=due&field=1` | reminders and history (`due`, `applied`, `skipped`) |
| POST | `fertilizer-applications/{id}/apply/` | `{applied_date?, applied_kg?, notes?}` (defaults: today, recommended amount) |
| POST | `fertilizer-applications/{id}/skip/` | `{notes?}` |
| POST | `fertilizer-applications/extra/` | fertilizer applied outside the plan: `{field, fertilizer_name, applied_kg, applied_date?, notes?}` (date not in the future); saved as `applied` with `is_extra: true` and no rule |

## Notifications

| Method | URL | Notes |
|---|---|---|
| GET | `notifications/?unread=1&limit=100` | `type` (`reservoir_low, reservoir_critical, fertilizer_due, irrigation_postponed, irrigation_event, sensor_fault, needs_water` (automatic watering off and the soil is below the trigger), `weather_unavailable` (no rain forecast), `rule_missing` (a growth stage without an irrigation rule)), `severity` (`info, warning, critical`), `message`, `field_name` |
| GET | `notifications/unread-count/` | `{unread: 3}` |
| POST | `notifications/{id}/read/`, `notifications/read-all/` | |

## Weather

| Method | URL | Notes |
|---|---|---|
| GET | `weather/?hours=24` | current + hourly forecast; fetched from Open-Meteo if older than 60 min |
| POST | `weather/` | force a refresh now |

## Farm assistant (Google Gemini)

| Method | URL | Body / notes |
|---|---|---|
| GET | `assistant/status/` | `{enabled, model}`: `enabled` is false until `GEMINI_API_KEY` is set on the server (in its `.env` file) |
| POST | `assistant/chat/` | `{message, language: "en"|"ur", history?: [{role: "user"|"model", text}]}` (last 10 turns kept) -> `{reply, model, language}` |

The server adds the farmer's fields, latest readings, stages, rules and forecast as context; the key never
reaches the browser. Limited to `ASSISTANT_RATE` per user (default 30 an hour; 429 when exceeded).
Errors come back as `{detail, code}`:

| Status | `code` | Meaning |
|---|---|---|
| 503 | `assistant_not_configured` | no Gemini key on the server |
| 503 | `key_refused` / `model_not_found` | Google refused the key (with the newer `AQ.` keys, also when the model is not open to the key's project), or `GEMINI_MODEL` retired. `python manage.py check_gemini` shows which |
| 503 | `busy` / `unreachable` | Gemini's rate limit, or no internet on the server |
| 422 | `blocked` | Gemini declined the question |
| 502 | `upstream_error` / `empty` | Gemini failed or gave no answer |

## ESP32

### `POST device/sync/` (every `interval_s`, 60 s by default)

Request (header `X-Device-Key`):

```json
{
  "seq": 1437,
  "temperature_c": 21.5,
  "humidity_pct": 55.0,
  "distance_cm": 12.3,
  "light_lux": 38,
  "soil": [{"channel": 1, "raw": 2875}, {"channel": 2, "raw": 3001}, {"channel": 3, "raw": 2950}],
  "results": [{"command_id": 12, "status": "done", "run_s": 45}]
}
```

`seq` numbers every upload (1, 2, 3 ...). The server counts gaps as lost uploads, ignores the readings of an
upload it already received (the same `seq` twice) and treats a smaller number as a restart of the ESP32
(see `uploads` under Devices). Uploads without `seq` are accepted and not counted.
`results` is optional: put there each pump run finished since the last sync.
`status` is `done` (ran the full time), `stopped` (stopped early by a stop command) or `failed`.
Leave out `temperature_c` / `humidity_pct` / `distance_cm` / `light_lux` (or send `null`) if a sensor read fails;
a negative `light_lux` (e.g. -1 from a failed BH1750 read) is also stored as empty.

Response:

```json
{
  "server_time": "2026-12-07T05:23:13+05:00",
  "interval_s": 60,
  "max_run_s": 300,
  "tank": {"empty_cm": 30.0, "full_cm": 5.0, "critical_pct": 10},
  "commands": [{"id": 13, "channel": 1, "action": "start", "duration_s": 213}]
}
```

- `max_run_s`: the longest a pump may run (setting `max_pump_run_s`); the ESP32 never runs a pump longer.
- `tank`: the tank calibration, so the ESP32 can protect the pumps by itself, even without Wi-Fi:
  it starts no pump, and stops a running one, while the level is at or below `critical_pct`.
  `null` until the device's empty and full distances are set.
- `start`: switch on the relay of `channel` for `duration_s` seconds, then report the result.
- `stop`: switch off the relay of `channel` now, and report the running start command as `stopped`.
  Sent when the farmer presses Stop, when the tank becomes critical, or when an automatic run's soil reaches
  the stage's target moisture (Figure 3's upper limit; readings taken after the pump started, valid ones only).
- Only one pump runs at a time: the server sends the next start after the previous one is reported.
- A start not reported within `duration_s + 120 s` is marked failed.

### `POST device/command-result/`

Optional: report a finished run straight away instead of waiting for the next sync.
Body: `{"command_id": 13, "status": "done", "run_s": 213}`.
