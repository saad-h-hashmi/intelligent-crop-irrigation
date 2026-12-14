# PC tests for FYP_Firmware

These run on a PC (Linux, or Windows with WSL), not on the ESP32. The Arduino IDE ignores this folder.

## 1. Unit tests of the pump rules, the upload and the reply reader

    g++ -std=gnu++17 -Wall -Wextra test_core.cpp -o test_core
    ./test_core

84 checks: the JSON written and read (with the upload number), the tank level, one pump at a time, the time limit, refusals
(no echo, critical tank, wrong channel), dry-run stop, the results queue, the 49-day wrap of `millis()`,
and the memory kept through a restart (including the upload number).

## 2. End-to-end test with the real backend

The real `FYP_Firmware.ino` is compiled for the PC against stand-ins for the ESP32 libraries
(`mock/`, with the function signatures of esp32 core 4.0.0) and a simulated board (`sim.cpp`):
three pots, a tank, the sensors and the pumps, with a clock that runs as fast as the program allows.
Its uploads go to the real Django backend.

1. Start the backend: `python manage.py runserver 127.0.0.1:8031`
2. Run: `python3 run_e2e.py --backend http://127.0.0.1:8031`

It creates a test account, a device and three fields, then checks these scenarios (51 checks; last output in `last_run.txt`):

| # | Scenario | Checked |
|---|---|---|
| 1 | Start-up | readings sent every 60 s with the device key; tank limits received; soil probes powered only while read |
| 2 | Pot dries out | the backend starts watering by itself and stops it when the soil reaches the stage's target moisture (Figure 3's upper limit); recorded as stopped at the target |
| 3 | Manual watering, 30 s | pump on exactly 30 s; reported within about 2 s; 0.52 L recorded |
| 4 | Three pots queued | one pump at a time, in order, back to back |
| 5 | Stop from the dashboard | pump off within one 10 s upload cycle; recorded as stopped by the farmer |
| 6 | Tank runs dry, laptop away | the ESP32 stops the pump by itself; recorded as a tank stop; backend then refuses watering |
| 7 | No echo from the tank sensor | start refused, reported as failed |
| 8 | Laptop away during a run | run still ends on time; result sent when the laptop is back |
| 8b | Laptop away for longer | retries after 10, 20, 40, then every 60 s |
| 9 | Pump noise at switch-off | sensor power cycled; good values sent |
| 10 | Numbered uploads | numbers go up by one; the backend's received and missed counts match what was sent |
| 11 | 49-day clock wrap and a fresh power-on | a run across the wrap still lasts its time; numbering starts again at 1 and counts as a restart |

All values in these tests are simulated, not measurements.
