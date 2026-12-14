// config.h - pins and timings. The pin numbers match the breadboard (build record, "Pin assignment")
// and the test programs FYP_Full_Test_v3 and FYP_WiFi_Test. Do not change them unless the wiring changes.
#pragma once

// ---------------------------------------------------------------- pins
const int SENSOR_POWER_PIN = 12;           // D12 -> 3.3 V for the DHT22 + 3 soil boards (HIGH = on, only while reading)
const int DHT_PIN          = 13;           // D13  DHT22 data
const int SOIL_PINS[3]     = {34, 35, 36}; // D34, D35, VP  soil sensors 1, 2, 3 (AO)
const int TRIG_PIN         = 14;           // D14  HC-SR04 Trig
const int ECHO_PIN         = 39;           // VN   HC-SR04 Echo (through the resistor divider)
const int RELAY_PINS[3]    = {25, 26, 27}; // D25, D26, D27  relay IN1, IN2, IN3 -> pumps 1, 2, 3
const int I2C_SDA_PIN      = 33;           // D33  BH1750 SDA
const int I2C_SCL_PIN      = 32;           // D32  BH1750 SCL
const int LED_PIN          = 2;            // the blue light on the ESP32 board
const uint8_t BH1750_ADDR  = 0x23;         // BH1750 ADDR pin left empty

const int RELAY_ON  = LOW;                 // this relay board switches ON with LOW
const int RELAY_OFF = HIGH;

// ---------------------------------------------------------------- talking to the backend
const unsigned long SYNC_EVERY_S_DEFAULT = 60;   // until the backend says otherwise (interval_s)
const unsigned long SYNC_DURING_RUN_S    = 8;    // while a pump runs (about every 10 s with the sensor warm-up), so a Stop arrives quickly
const unsigned long SYNC_RETRY_S         = 10;   // first retry after a failed upload (then 20 s, 40 s, 60 s)
const unsigned long AFTER_RUN_WAIT_MS    = 300;  // pause after a pump stops (the sensors then warm up for 2 s)
const unsigned long HTTP_CONNECT_TIMEOUT_MS = 3000;
const unsigned long HTTP_TIMEOUT_MS         = 5000;
const unsigned long WIFI_RETRY_MS           = 30000;  // start Wi-Fi again if still not connected

// ---------------------------------------------------------------- safety
const unsigned long LEVEL_CHECK_DURING_RUN_MS = 2000;  // tank level checked this often while a pump runs
const unsigned long STUCK_RESTART_MS          = 60000; // restart if the program stops running for 60 s

// ---------------------------------------------------------------- sensors
const int SOIL_SAMPLES          = 8;     // readings averaged per soil sensor
const int SOIL_DEAD_RAW         = 4090;  // 4095 = no signal (sensor power missing)
const int ULTRASONIC_PINGS      = 5;     // median of 5 removes the odd stray echo (e.g. 239 cm)
const int ULTRASONIC_PINGS_RUN  = 3;     // quicker check while a pump runs
const float ULTRASONIC_MIN_CM   = 2.0;
const float ULTRASONIC_MAX_CM   = 400.0;
const unsigned long SENSOR_WARMUP_MS = 2000; // soil boards + DHT22 switched on this long before each reading
const unsigned long STATUS_EVERY_MS = 5000;  // readings on the Serial Monitor while nothing is uploaded (calibration)
