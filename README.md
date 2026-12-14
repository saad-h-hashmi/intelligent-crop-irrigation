# Intelligent Crop Irrigation and Fertilizer Management System

Final Year Project, BS Information Engineering Technology, Department of Technology, The University of Lahore.

| | |
|---|---|
| Group members | Saad Hussain Hashmi, Nafeesa Naveed, Muneeb ur Rehman |
| Supervisor | Sir Tahir Ilyas |

A web platform that manages irrigation and fertilizer for several fields of wheat, rice, maize and sugarcane,
with a rule-based decision engine that knows each crop's growth stage, the soil moisture, the irrigation
schedule and history, the rain forecast and the water left in the tank. It is demonstrated on an ESP32
prototype of three pots fed from one water tank. The software is written for real fields: areas are in m²,
water in mm and fertilizer in kg per hectare, so the pots are simply a very small field.

## What is in this repository

| Folder | What it is |
|---|---|
| `FYP_Backend/` | Django 5.2 + Django REST Framework + MySQL: the decision engine, fertilizer plans, weather, alerts, the REST API for the website and the ESP32 (see its `README.md` and `API.md`) |
| `FYP_Frontend/` | React 18 + Vite website for the farmer, in English and Urdu (see its `README.md`) |
| `FYP_Database/` | `crop_irrigation.sql`: the whole MySQL database with the crop, growth-stage, irrigation and fertilizer data (Pakistani sources first, each row with its source); `crop_irrigation_demo_data.sql`: optional sample fields |
| `Arduino/FYP_Firmware/` | The ESP32 program (Arduino IDE), with PC tests in `extras/host_tests` |
| `docs/` | Setup and run guide, testing and evaluation |
| `project-files/` | Design documents, proposal and presentation, hardware lists and photos, test screenshots and the demo videos (see below) |
| `Start_FYP.bat` | Starts the backend and the website together on Windows (after the first-time setup) |

## How it decides (proposal Figure 3)

1. The growth stage comes from the crop and the planting date; the stage has its own watering rule.
2. Is the soil reading valid and recent? If not, the farmer is alerted and decides.
3. Is water needed? Soil moisture below the stage's trigger, or the schedule due and moisture below the target.
   A field is not checked again for 30 minutes after it was watered, so the sensor can show the new water.
4. Is significant rain forecast while the soil is still above the stage minimum? Then watering waits and the
   field is checked again later.
5. Is the tank at its critical level? Then watering is blocked and the farmer is alerted.
6. Otherwise the pump runs: water = the stage's depth (mm) × the field area, run time = litres ÷ pump flow.
   An automatic run stops at the time limit, or earlier when the soil reaches the stage's target moisture.
   One pump runs at a time.

Every decision is saved with its inputs and its reason, and the website shows it in English or Urdu.

## Run it (Windows)

Full steps: `docs/Setup_and_Run_Guide.docx`. In short:

1. Install MySQL 8 with MySQL Workbench, Python 3.12 and Node.js LTS.
2. In MySQL Workbench, run `FYP_Database/crop_irrigation.sql`.
3. Double-click `FYP_Backend/1_setup_backend.bat` (once).
4. Optional, for the farm assistant: put a Google Gemini key in `FYP_Backend/.env` (copy `.env.example`),
   then run `FYP_Backend/3_check_gemini.bat`.
5. Double-click `Start_FYP.bat` and sign up on the website that opens.
6. For the hardware: copy `Arduino/FYP_Firmware/secrets.example.h` to `secrets.h`, fill it in, and upload
   the program from the Arduino IDE (see the firmware's `README.md`).

## Tests

| What | How | Result |
|---|---|---|
| Backend: growth stages, formulas, the five proposal scenarios, the API, the ESP32 exchange, alerts, fertilizer | `cd FYP_Backend` then `python manage.py test irrigation` | 84 tests pass |
| ESP32 program: unit checks | `Arduino/FYP_Firmware/extras/host_tests`, see its README | 84 checks pass |
| ESP32 program with the real backend (simulated board) | `python3 run_e2e.py` | 51 checks pass |

The values in these tests are simulated. Results on the real prototype are recorded in
`docs/Testing_and_Evaluation.docx`.

## Project files

| Folder | What it is |
|---|---|
| `project-files/documents/` | Database design, backend design (with its corrections), hardware build record, demo script and viva answers |
| `project-files/proposal-and-presentation/` | The approved project proposal (PDF) and the presentation (PowerPoint) |
| `project-files/hardware/` | Lists of the parts used and not used, the Wi-Fi test sketch for the ESP32, and photos of the finished prototype (13 Dec 2026) |
| `project-files/test-evidence/` | Screenshots and the Serial Monitor log from the prototype tests on 14 Dec 2026 (the eight scenarios, timings and upload reliability) |
| `project-files/demo-videos/` | Animated demo video, with music only (2 min) and with English narration (2 min 38 s) |

## Private files

`.env` (the Gemini key and passwords) and `secrets.h` (Wi-Fi password and device key) are never committed;
`.gitignore` keeps them out. Copy the `.example` files and fill in your own values.
