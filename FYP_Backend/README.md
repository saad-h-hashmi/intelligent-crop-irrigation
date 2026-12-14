# Backend - Intelligent Crop Irrigation and Fertilizer Management System

Django 5.2 + Django REST Framework + MySQL 8. It serves the React dashboard and the ESP32.

What it does (proposal sections 5.3-5.6):

- farmer accounts (register, login with a token, profile with location)
- fields with crop, area, planting date, soil type and fertility, linked to an ESP32 channel (1-3)
- automatic growth stage from the planting date
- rule-based irrigation engine in the order of proposal Figure 3: sensor check, soil moisture and schedule,
  rain forecast (with re-check after postponement), reservoir level; every decision saved with its reason;
  an automatic run stops at the stage's target moisture, and a field waits 30 min after a run before it is
  checked again (the soil sensor needs time to show the new water)
- pump command queue for the ESP32 (one pump at a time), manual start/stop override
- irrigation history and water use per field, per day and per week (from pump run time x pump flow)
- fertilizer plan, reminders when a dose is due, "applied" / "skipped" history, and fertilizer applied
  outside the plan
- light intensity (BH1750, lux) shown with temperature and humidity; not used in irrigation decisions
- weather: current conditions and 48-hour forecast from Open-Meteo (free, no API key)
- alerts: reservoir low/critical, fertilizer due, irrigation postponed, irrigation events, sensor faults,
  a field that needs water while its automatic watering is off, no rain forecast, a stage without a rule
- numbered ESP32 uploads: lost and repeated uploads are counted (data-transfer reliability)
- Django admin to edit crops, stages, rules and settings
- farm assistant: answers the farmer's questions in English or Urdu with Google Gemini, using the farm's own
  data (the key stays on the server)

## 1. First-time setup (Windows)

Needs Python 3.10-3.14 and MySQL 8 (with MySQL Workbench).

Shortcut: after step 1 below, double-click **`1_setup_backend.bat`** once (it does step 2), and from then on
double-click **`2_start_backend.bat`** (it applies any database changes from an update, does steps 3 and 4 and shows
the laptop's address for the ESP32).
`C:\Users\Public\Start_FYP.bat` starts the backend and the website together.
**`3_check_gemini.bat`** checks the farm assistant's Gemini key (section 5).

1. Run `crop_irrigation.sql` in MySQL Workbench (File > Open SQL Script, then the lightning button).
   It creates the database, all tables, the crop data and the login `fyp_user` / `FypIrrigation#2026`.
2. Open a terminal (Command Prompt) in this folder (the one with `manage.py`) and run:

       python -m venv venv
       venv\Scripts\activate
       pip install -r requirements.txt
       python manage.py migrate
       python manage.py createsuperuser

   `migrate` should say "No migrations to apply" (the SQL file already contains them).
   `createsuperuser` makes your admin login.

3. Start the server:

       python manage.py runserver 0.0.0.0:8000

   - API: http://127.0.0.1:8000/api/ (you can click through it in the browser; log in at /api/api-auth/login/)
   - Admin: http://127.0.0.1:8000/admin/
   - `0.0.0.0` lets the ESP32 reach the laptop over Wi-Fi at `http://<laptop IP>:8000`
     (find the IP with `ipconfig`; allow Python through Windows Firewall when asked).

4. In a second terminal (also `venv\Scripts\activate` first) start the scheduler:

       python manage.py run_scheduler

   Every 60 s it refreshes the weather, raises fertilizer reminders, runs the decision engine
   for every field and times out pump commands the device never confirmed.
   The engine also runs on every ESP32 upload, so irrigation works even without it,
   but the weather forecast and reminders need it (or a dashboard page load).

Each next time: `venv\Scripts\activate`, then `python manage.py migrate` (only needed after an update) and
`python manage.py runserver 0.0.0.0:8000` (and `run_scheduler` in a second window).

Database login: `backend/settings.py` reads `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`
from environment variables and falls back to `crop_irrigation`, `fyp_user`, `FypIrrigation#2026`,
`127.0.0.1`, `3306`. If you change the MySQL password, change it there too.

## 2. Try it without the hardware

1. Log in to the admin or use the API to create a device (POST `/api/devices/`) - copy its `api_key`.
2. Create 1-3 fields on channels 1, 2, 3 of that device, with `pump_flow_ml_s` set (e.g. 20).
3. With the server running:

       python manage.py simulate_device --key <api_key> --every 5

   The simulator pretends to be the ESP32 (values are simulated, not measurements):
   the soil dries, the engine sends pump commands, the simulator "runs" them and reports back.
   Watch the decisions at `/api/decisions/` and the dashboard data at `/api/dashboard/`.

With the real hardware, the ESP32 runs `C:\Users\Public\Arduino\FYP_Firmware` (see its README): put the
laptop's address and the device key in its `secrets.h`, upload it, and it talks to the same `device/sync/` API.

## 3. Tests

    python manage.py test irrigation

84 tests: growth stages and formulas, the five scenarios of proposal section 5.7
(dry soil + no rain, dry soil + significant rain, postponed irrigation after which no rain came,
critically low reservoir, faulty sensor), the other engine rules, the API, the ESP32 exchange,
the farm assistant and its key check (with Gemini replaced by a stand-in, so no key or internet is
needed), the private `.env` file, the `params` saved with decisions and alerts, and the Figure 3 additions
(rain before tank, stop at the target moisture, the settling wait), a tank stop made by the ESP32 itself, the three extra alerts, fertilizer
outside the plan, the numbered uploads and the simulated forecast tool.

For the rain scenarios on the real prototype (proposal section 5.7), a simulated forecast can be stored:

    python manage.py simulate_forecast --rain 1          (1 mm an hour for 24 h: watering waits)
    python manage.py simulate_forecast --rain 0 --recheck-now   (the rain did not come: re-check now)
    python manage.py simulate_forecast --clear           (remove it; real weather returns at the next refresh)
The test run needs rights on the database `test_crop_irrigation`; `crop_irrigation.sql` grants them to `fyp_user`.

## 4. Calibration values to fill in (from the hardware calibration step)

| Where | Value | How |
|---|---|---|
| Field | `soil_raw_dry`, `soil_raw_wet` | Raw value with the probe in the pot's dry soil / after soaking it until water drains out (until set, 3960 and 1500 from the bench test are used) |
| Field | `pump_flow_ml_s` | Run the pump 10 s into a measuring jug: mL / 10. Automatic irrigation waits for this value. |
| Field | `area_m2` | Pot or tray area in m2 (e.g. 20 cm x 25 cm = 0.05) |
| Device | `reservoir_empty_cm`, `reservoir_full_cm` | Ultrasonic distance with the tank empty / full |
| Device | `reservoir_capacity_l` | Tank volume in litres |

## 5. Farm assistant (Google Gemini)

The chat button on the dashboard asks Gemini, with the farm's fields, readings and rules as context.
The key is read on the server only; the browser never sees it, and it travels to Google in a request
header, never in a web address.

1. Get a free key at https://aistudio.google.com/apikey (sign in with a Google account, "Create API key").
   New keys start with `AQ.` ("Auth keys", made by AI Studio since May 2026); older ones start with `AIza`.
   Both work.
2. Put it in the private file **`.env`** in this folder (next to `manage.py`). If there is no `.env`, copy
   `.env.example`, rename the copy to `.env`, open it in Notepad and paste the key after `GEMINI_API_KEY=`
   (no spaces, no quotes), then save. The backend reads this file every time it starts.
3. Double-click **`3_check_gemini.bat`** (or run `python manage.py check_gemini`). In plain words it shows:
   whether a key was found and what kind it is (never the key itself), whether Google accepts it, whether the
   model is open to it, and Gemini's answer to a test question. `RESULT: READY` means the chat will work.
   The same report is saved in `gemini_check_result.txt` (without the key).
4. Start the backend as usual (`2_start_backend.bat`); `assistant/status/` then says `"enabled": true`.

Keep the key private: `.gitignore` keeps `.env` off GitHub; never put the key in the frontend or in a file
you send. A key set in Windows itself (System Properties or `setx GEMINI_API_KEY`) is used instead of the
one in `.env`; the check says which one it found. To change the key, make a new one in AI Studio, put it in
`.env`, run the check, then delete the old key in AI Studio.

Optional settings (in `.env` or in Windows):

| Name | Default | What it does |
|---|---|---|
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | The Gemini model (one Google recommends for new projects). Google retires old models; if the check or the chat says the model is not available, the check suggests a current one, or pick a code from https://ai.google.dev/gemini-api/docs/models and set it here. |
| `ASSISTANT_RATE` | `30/hour` | Questions each user may ask (protects the key from heavy use). |
| `GEMINI_TIMEOUT_S` | `30` | Seconds to wait for an answer. |

Without a key the rest of the system works normally; the chat explains that the assistant is not switched on.

## 6. The React dashboard

The website is in the separate frontend folder (see its README): `npm install`, then `npm run dev`
and open http://localhost:5173. It talks to this server at http://127.0.0.1:8000/api/
(set `VITE_API_URL` in the frontend's `.env` to change that).

## 7. Before putting it on the internet (production checklist)

| Step | How |
|---|---|
| Turn debug off | `DJANGO_DEBUG=0`. The server then refuses to start until the next step is done. |
| Secret key | `DJANGO_SECRET_KEY` = a long random value: `python -c "import secrets; print(secrets.token_urlsafe(50))"` |
| Host names | `DJANGO_ALLOWED_HOSTS=api.your-domain.com` (comma-separated) instead of `*` |
| HTTPS | Put the server behind an HTTPS proxy (Nginx, Caddy or the hosting platform) that redirects plain HTTP to HTTPS. Cookies are HTTPS-only once debug is off. |
| Website address | `CORS_ALLOWED_ORIGINS=https://your-domain.com` and `CSRF_TRUSTED_ORIGINS=https://api.your-domain.com` |
| Database | A strong MySQL password for `fyp_user` (`DB_PASSWORD`), and MySQL not reachable from outside |
| Web server | Run Django with a production server (e.g. `waitress` on Windows, `gunicorn` on Linux), not `runserver`; run `python manage.py collectstatic` for the admin pages |
| Keys | Keep `GEMINI_API_KEY` (in `.env`, never committed) and each device key private; on a server, set them as the host's secret environment variables. Make a new Gemini key in AI Studio or a new device key in Settings if one leaks |
| ESP32 | Point the firmware at the HTTPS address (it needs a secure client for HTTPS) |
| Demo button | Build the frontend with `VITE_ENABLE_DEMO=0` if the public site should not offer the sample-data demo |

## 8. Folder map

    backend/settings.py            database, REST framework, CORS (React on localhost:5173), time zone Asia/Karachi
    backend/envfile.py             reads the private .env file (Gemini key); .env.example shows its lines
    irrigation/models.py           the 17 tables
    irrigation/migrations/         0001 tables, 0002 Pakistan-first crop data, 0003 views, 0004 settings, 0005 light_lux,
                                   0006 params (the numbers behind each decision and alert, for English/Urdu text)
                                   0007 stop reasons, settling wait, fertilizer outside the plan, upload numbers
    irrigation/services/engine.py  decision engine, pump queue, manual override
    irrigation/services/ingest.py  stores ESP32 uploads, moisture %, reservoir %, alerts
    irrigation/services/weather.py Open-Meteo weather
    irrigation/services/fertilizer.py  fertilizer plan and reminders
    irrigation/services/status.py  dashboard summaries, water use
    irrigation/services/assistant.py  farm assistant (Gemini), with the farm's data as context
    irrigation/views.py, urls.py   the REST API (see API.md)
    irrigation/management/commands/run_scheduler.py, simulate_device.py,
                                   check_gemini.py (the Gemini key check behind 3_check_gemini.bat),
                                   simulate_forecast.py (a simulated rain forecast for the rain scenario tests)
    irrigation/tests/              automated tests
    tools/build_seed.py            how the crop data in migration 0002 was produced (with sources)
