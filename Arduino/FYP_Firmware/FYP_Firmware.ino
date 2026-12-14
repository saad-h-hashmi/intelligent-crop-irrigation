// FYP_Firmware - the final ESP32 program of the
// Intelligent Crop Irrigation and Fertilizer Management System (FYP).
//
// What it does
//   - Reads the sensors and sends them to the backend (Django on the laptop) over Wi-Fi,
//     every 60 s (the backend can change this), and about every 10 s while a pump runs.
//   - Powers the resistive soil probes and the DHT22 only while reading them (about 2 s a minute),
//     which slows the corrosion of the probes.
//   - Runs the pump the backend asks for, for the time it asks, then reports back straight away,
//     so the next field in the queue can start within seconds.
//   - Protects the pumps by itself, even when Wi-Fi drops:
//       one pump at a time; never longer than max_run_s (5 min);
//       no start when the tank is critically low or its level cannot be read, and a running pump
//       is stopped if the tank becomes critically low;
//       all relays OFF at start-up; a hardware timer switches a pump off on time even if the
//       program is busy; the ESP32 restarts by itself if the program ever gets stuck.
//   - After a pump run it re-reads the sensors (switching their power off and on if they all
//     dropped out from pump noise) before it sends them.
//   - If it restarts in the middle of a pump run, it tells the backend how long that pump ran.
//   - Numbers every upload (seq 1, 2, 3 ...), so the backend can count uploads that never arrived.
//   - Stops a run early when the backend says so: the Stop button, or an automatic run whose soil has
//     reached the stage's target moisture (the backend sees the readings sent about every 10 s).
//
// Before uploading: fill in secrets.h (Wi-Fi name and password, laptop address, device key).
// Pins and timings: config.h. Needs the "DHT sensor library" (already installed); everything else
// comes with the ESP32 board package. Serial Monitor at 115200 baud: a status line with every reading
// (each upload, or every 5 s while nothing is uploaded) with the raw soil values and tank distance
// (used for calibration).
//
// The blue light on the board:
//   steady on          a pump is running
//   fast blink         no Wi-Fi yet (or secrets.h not filled in)
//   slow blink         Wi-Fi is fine but the laptop is not answering (or refused the device key)
//   short flash / 3 s  everything is working

#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <DHT.h>
#include <esp_system.h>
#include <esp_timer.h>
#include <esp_attr.h>

#include "config.h"
#include "secrets.h"
#include "src/fyp_core.h"
#include "src/rtc_state.h"

// ---------------------------------------------------------------- state
DHT dht(DHT_PIN, DHT22);
fyp::PumpController pumps;
RTC_NOINIT_ATTR fyp::RtcState rtcState;   // kept through a crash or watchdog restart (not a power cut)

esp_timer_handle_t pumpTimer = nullptr;   // switches a pump off on time, even if the loop is busy
esp_timer_handle_t stuckTimer = nullptr;  // restarts the ESP32 if loop() stops running
volatile bool pumpTimerFired = false;
volatile uint32_t loopAliveMs = 0;

String serverBase;                         // SERVER_URL, ending with '/'
bool configured = false;                   // secrets.h filled in
bool lightFound = false;
unsigned long syncEveryS = SYNC_EVERY_S_DEFAULT;
uint32_t nextSyncMs = 0;                   // when the next upload is due
uint32_t lastSyncOkMs = 0;
bool lastSyncOk = false;
int lastHttpCode = 0;
unsigned failedSyncs = 0;                  // uploads in a row that did not get through
bool wifiWasUp = false;
uint32_t lastWifiTryMs = 0;
uint32_t lastLevelCheckMs = 0;
uint32_t lastRtcSaveMs = 0;
uint32_t lastReadMs = 0;                   // when the sensors were last read
uint32_t uploadSeq = 0;                    // number of the last upload (1, 2, 3 ...; kept through a restart)
bool sensorPowerOn = false;
unsigned long sensorPowerCycles = 0;
fyp::Readings latest;                      // newest readings, for the status line

// milliseconds since start-up as 32 bits; it wraps round after 49 days and every time difference
// below is written so that the wrap does not matter
uint32_t nowMs() {
  return (uint32_t)millis();
}

// ---------------------------------------------------------------- relays
void setRelay(int channel, bool on) {
  if (channel < 1 || channel > 3) return;
  digitalWrite(RELAY_PINS[channel - 1], on ? RELAY_ON : RELAY_OFF);
}

void allRelaysOff() {
  for (int i = 0; i < 3; i++) digitalWrite(RELAY_PINS[i], RELAY_OFF);
}

// hardware timer: the run time is over
void onPumpTimer(void* arg) {
  allRelaysOff();
  pumpTimerFired = true;
}

// every second: restart if loop() has not run for STUCK_RESTART_MS (relays off first)
void onStuckCheck(void* arg) {
  if ((uint32_t)(nowMs() - loopAliveMs) > STUCK_RESTART_MS) {
    allRelaysOff();
    esp_restart();
  }
}

void startTimers() {
  esp_timer_create_args_t a;
  memset(&a, 0, sizeof a);
  a.callback = &onPumpTimer;
  a.name = "pump";
  if (esp_timer_create(&a, &pumpTimer) != ESP_OK) pumpTimer = nullptr;

  esp_timer_create_args_t b;
  memset(&b, 0, sizeof b);
  b.callback = &onStuckCheck;
  b.name = "stuck";
  if (esp_timer_create(&b, &stuckTimer) == ESP_OK) esp_timer_start_periodic(stuckTimer, 1000000ULL);
}

void armPumpTimer(uint32_t ms) {
  pumpTimerFired = false;
  if (!pumpTimer) return;
  esp_timer_stop(pumpTimer);
  esp_timer_start_once(pumpTimer, (uint64_t)ms * 1000ULL);
}

void disarmPumpTimer() {
  if (pumpTimer) esp_timer_stop(pumpTimer);
  pumpTimerFired = false;
}

// ---------------------------------------------------------------- sensors
// The soil probes are the resistive kind: kept powered all the time they corrode within weeks and their
// readings drift. So the soil boards and the DHT22 (on the same D12 line) are on only while being read.
void sensorsOn() {
  if (sensorPowerOn) return;
  digitalWrite(SENSOR_POWER_PIN, HIGH);
  delay(SENSOR_WARMUP_MS);                 // the DHT22 needs this long after power-up
  dht.begin();
  sensorPowerOn = true;
}

void sensorsOff() {
  digitalWrite(SENSOR_POWER_PIN, LOW);
  sensorPowerOn = false;
}

// after a drop-out (pump noise): leave them off for a second; the next reading powers them up again
void sensorPowerCycle() {
  sensorsOff();
  delay(1000);
  sensorPowerCycles++;
}

int readSoilRaw(int pin) {
  long sum = 0;
  for (int i = 0; i < SOIL_SAMPLES; i++) {
    sum += analogRead(pin);
    delay(2);
  }
  return (int)(sum / SOIL_SAMPLES);
}

// one ultrasonic ping, in cm (-1 = no echo)
float pingCm(float soundCmPerUs) {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(4);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  unsigned long us = pulseIn(ECHO_PIN, HIGH, 30000UL);   // give up after 30 ms
  if (us == 0) return -1;
  return us * soundCmPerUs / 2.0f;
}

// the middle value of several pings; false if fewer than half of them echoed
bool readDistance(int pings, bool hasTemp, float tempC, float& out) {
  float sound = (331.3f + 0.606f * (hasTemp ? tempC : 20.0f)) / 10000.0f;   // speed of sound, cm per microsecond
  float v[ULTRASONIC_PINGS];
  int n = 0;
  for (int i = 0; i < pings && i < ULTRASONIC_PINGS; i++) {
    float d = pingCm(sound);
    if (d >= ULTRASONIC_MIN_CM && d <= ULTRASONIC_MAX_CM) v[n++] = d;
    delay(60);                             // let the last echo die away
  }
  if (n == 0 || n < (pings + 1) / 2) return false;
  for (int i = 1; i < n; i++) {            // sort
    float x = v[i];
    int j = i - 1;
    while (j >= 0 && v[j] > x) {
      v[j + 1] = v[j];
      j--;
    }
    v[j + 1] = x;
  }
  out = v[n / 2];
  return true;
}

bool bh1750Command(uint8_t cmd) {
  Wire.beginTransmission(BH1750_ADDR);
  Wire.write(cmd);
  return Wire.endTransmission() == 0;
}

bool bh1750Start() {
  return bh1750Command(0x01) && bh1750Command(0x10);   // power on, measure continuously (1 lux)
}

float readLux() {
  if (Wire.requestFrom((int)BH1750_ADDR, 2) != 2) return -1;
  uint8_t high = Wire.read();
  uint8_t low = Wire.read();
  return (((uint16_t)high << 8) | low) / 1.2f;
}

void readSensorsOnce(fyp::Readings& r, int pings) {
  fyp::clearReadings(r);
  sensorsOn();
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  r.hasTemp = !isnan(t);
  r.temperatureC = r.hasTemp ? t : 0;
  r.hasHum = !isnan(h);
  r.humidityPct = r.hasHum ? h : 0;
  for (int i = 0; i < 3; i++) {
    r.soilRaw[i] = readSoilRaw(SOIL_PINS[i]);
    r.hasSoil[i] = true;
  }
  sensorsOff();
  lastReadMs = nowMs();
  r.hasDistance = readDistance(pings, r.hasTemp, r.temperatureC, r.distanceCm);
  if (!lightFound) lightFound = bh1750Start();
  float lux = lightFound ? readLux() : -1;
  r.hasLux = lux >= 0;
  r.lux = r.hasLux ? lux : 0;
  if (!r.hasLux) lightFound = false;       // wake it up again next time
}

// The soil boards and the DHT22 share the D12 power line: all of them failing together means that
// line dropped out (pump noise), not that every sensor broke at once.
bool sensorGroupDown(const fyp::Readings& r) {
  if (r.hasTemp || r.hasHum) return false;
  for (int i = 0; i < 3; i++)
    if (r.soilRaw[i] < SOIL_DEAD_RAW) return false;
  return true;
}

void readSensorsForUpload(fyp::Readings& r) {
  readSensorsOnce(r, ULTRASONIC_PINGS);
  if (sensorGroupDown(r)) {
    Serial.println("Soil sensors + DHT22 not answering: switching their power off and on");
    sensorPowerCycle();
    readSensorsOnce(r, ULTRASONIC_PINGS);
    if (sensorGroupDown(r) && pumps.running()) {
      // still down while a pump runs: most likely pump noise, so these values are not sent
      for (int i = 0; i < 3; i++) r.hasSoil[i] = false;
    }
  }
  latest = r;
}

// ---------------------------------------------------------------- Wi-Fi and the backend
bool secretsFilledIn() {
  return strlen(WIFI_NAME) > 0 && strcmp(WIFI_NAME, "YOUR_WIFI_NAME") != 0 &&
         strcmp(WIFI_PASSWORD, "YOUR_WIFI_PASSWORD") != 0 &&
         strncmp(SERVER_URL, "http://", 7) == 0 && strstr(SERVER_URL, "X.X") == nullptr &&
         strcmp(DEVICE_KEY, "PASTE_DEVICE_KEY_HERE") != 0 && strlen(DEVICE_KEY) >= 16;
}

void startWifi() {
  WiFi.setHostname("fyp-irrigation");
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
  lastWifiTryMs = nowMs();
}

void scheduleSync(uint32_t inMs) {
  nextSyncMs = nowMs() + inMs;
}

void keepWifi() {
  bool up = WiFi.status() == WL_CONNECTED;
  if (up && !wifiWasUp) {
    Serial.print("Wi-Fi connected. ESP32 address: ");
    Serial.print(WiFi.localIP());
    Serial.printf(", signal %d dBm\n", WiFi.RSSI());
    scheduleSync(0);
  }
  if (!up && wifiWasUp) Serial.println("Wi-Fi lost - reconnecting");
  wifiWasUp = up;
  if (!up && nowMs() - lastWifiTryMs > WIFI_RETRY_MS) {
    WiFi.disconnect();
    WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
    lastWifiTryMs = nowMs();
  }
}

int postJson(const char* path, const char* body, size_t len, String& reply) {
  HTTPClient http;
  http.setConnectTimeout(HTTP_CONNECT_TIMEOUT_MS);
  http.setTimeout(HTTP_TIMEOUT_MS);
  if (!http.begin(serverBase + path)) return -1000;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_KEY);
  int code = http.POST((uint8_t*)body, len);
  if (code > 0) reply = http.getString();
  http.end();
  return code;
}

void explainHttpError(int code, const String& reply) {
  if (code == 401 || code == 403)
    Serial.println("The backend refused the device key. Copy it again from Settings > Device into secrets.h and upload.");
  else if (code == 400)
    Serial.println("The backend did not accept the upload: " + reply.substring(0, 160));
  else if (code > 0)
    Serial.printf("The backend answered with error %d\n", code);
  else
    Serial.println("Cannot reach the backend at " + serverBase + " (" + HTTPClient::errorToString(code) +
                   ") - is the laptop on the same Wi-Fi, is 'runserver 0.0.0.0:8000' running, and is Python allowed through the firewall?");
}

// one line per reading: at every upload, and every 5 s while nothing is being uploaded
void printStatus(uint32_t now) {
  const fyp::Readings& r = latest;
  Serial.printf("[%lu s] Soil raw 1/2/3: %d / %d / %d | ", (unsigned long)(now / 1000UL),
                r.soilRaw[0], r.soilRaw[1], r.soilRaw[2]);
  if (r.hasDistance) {
    Serial.printf("Tank: %.1f cm", r.distanceCm);
    float pct;
    if (fyp::levelPct(pumps.tank(), r.distanceCm, pct)) Serial.printf(" (%.0f%%)", pct);
  } else {
    Serial.print("Tank: no echo");
  }
  if (r.hasTemp) Serial.printf(" | %.1f C", r.temperatureC); else Serial.print(" | temp FAIL");
  if (r.hasHum) Serial.printf(" %.0f%%", r.humidityPct); else Serial.print(" hum FAIL");
  if (r.hasLux) Serial.printf(" | %.0f lux", r.lux); else Serial.print(" | light FAIL");
  if (!configured) Serial.print(" | secrets.h not filled in");
  else if (WiFi.status() != WL_CONNECTED) Serial.print(" | Wi-Fi: connecting");
  else if (lastSyncOk) Serial.printf(" | server OK %lu s ago", (unsigned long)((now - lastSyncOkMs) / 1000UL));
  else Serial.printf(" | server NOT reached (%d)", lastHttpCode);
  if (pumps.running())
    Serial.printf(" | pump %d ON %lu/%lu s", pumps.channel(), (unsigned long)(pumps.elapsedMs(now) / 1000UL),
                  (unsigned long)(pumps.durationMs() / 1000UL));
  Serial.println();
}

void saveRtc() {
  fyp::rtcCapture(rtcState, pumps, nowMs(), uploadSeq);
}

void afterRunEnded() {
  disarmPumpTimer();
  saveRtc();
  scheduleSync(AFTER_RUN_WAIT_MS);         // report straight away, once the sensors have settled
}

// The run time is over (the hardware timer has already switched the relay off on time): record the result.
void serviceRunEnd() {
  uint32_t now = nowMs();
  int ch = pumps.channel();
  bool ended;
  if (pumpTimerFired) {
    pumpTimerFired = false;
    ended = pumps.timeUp(now);
  } else {
    ended = pumps.tick(now);
  }
  if (ended) {
    Serial.printf("Pump %d done\n", ch);
    afterRunEnded();
  }
}

void carryOut(const fyp::Command& c, const fyp::Readings& r) {
  uint32_t now = nowMs();
  if (c.action == fyp::Action::Stop) {
    if (pumps.stop(c.channel, now)) {
      Serial.printf("Pump %d stopped from the dashboard\n", c.channel);
      afterRunEnded();
    }
    return;
  }
  if (c.action != fyp::Action::Start) return;
  fyp::Refusal why = pumps.start(c, r.hasDistance, r.distanceCm, now);
  if (why == fyp::Refusal::None) {
    armPumpTimer(pumps.durationMs());
    lastLevelCheckMs = now;
    saveRtc();
    Serial.printf("Pump %d ON for %lu s\n", c.channel, (unsigned long)(pumps.durationMs() / 1000UL));
  } else if (why != fyp::Refusal::Duplicate) {
    Serial.printf("Pump %d NOT started: %s\n", c.channel, fyp::refusalText(why));
  }
}

// After a failed upload: try again after 10 s, 20 s, 40 s, then once a minute, so the sensors are not
// woken every 10 s while the laptop is away.
uint32_t retryDelayMs() {
  unsigned shift = failedSyncs < 4 ? failedSyncs - 1 : 3;
  unsigned long s = SYNC_RETRY_S << shift;
  if (s > syncEveryS) s = syncEveryS;
  return (uint32_t)(s * 1000UL);
}

void syncNow() {
  fyp::Readings r;
  readSensorsForUpload(r);
  serviceRunEnd();                         // a run that ended while the sensors were read goes in this upload

  static char body[900];
  int sending = pumps.resultCount();
  uploadSeq++;                             // every upload gets the next number, so the backend can count lost ones
  if (uploadSeq == 0) uploadSeq = 1;
  size_t len = fyp::buildSyncBody(body, sizeof body, uploadSeq, r, pumps.results(), sending);
  if (len == 0) {
    Serial.println("Upload too long - not sent");
    scheduleSync(SYNC_RETRY_S * 1000UL);
    return;
  }

  String reply;
  int code = postJson("device/sync/", body, len, reply);
  lastHttpCode = code;
  if (code != 200) {
    lastSyncOk = false;
    failedSyncs++;
    explainHttpError(code, reply);
    printStatus(nowMs());
    scheduleSync(retryDelayMs());
    return;
  }
  fyp::SyncReply rep;
  if (!fyp::parseSyncReply(reply.c_str(), reply.length(), rep)) {
    lastSyncOk = false;
    failedSyncs++;
    Serial.println("Upload sent, but the reply could not be read: " + reply.substring(0, 120));
    scheduleSync(retryDelayMs());
    return;
  }

  pumps.dropReported(sending);             // the backend has these results now
  failedSyncs = 0;
  lastSyncOk = true;
  lastSyncOkMs = nowMs();
  if (rep.intervalS >= 5 && rep.intervalS <= 3600) syncEveryS = rep.intervalS;
  if (rep.maxRunS > 0) pumps.setMaxRunS(rep.maxRunS);
  if (rep.tankGiven) pumps.setTank(rep.tank);
  if (sending > 0) Serial.printf("Reported %d finished pump run%s\n", sending, sending == 1 ? "" : "s");
  printStatus(nowMs());

  for (int i = 0; i < rep.commandCount; i++) carryOut(rep.commands[i], r);

  saveRtc();
  if (pumps.resultCount() > 0) scheduleSync(AFTER_RUN_WAIT_MS);   // e.g. a refused start: report it now
  else scheduleSync((pumps.running() ? SYNC_DURING_RUN_S : syncEveryS) * 1000UL);
}

// ---------------------------------------------------------------- light and Serial Monitor
void updateLed(uint32_t now) {
  bool on;
  if (pumps.running()) on = true;
  else if (!configured || WiFi.status() != WL_CONNECTED) on = (now / 100) % 2;
  else if (!lastSyncOk) on = (now / 500) % 2;
  else on = (now % 3000) < 60;
  digitalWrite(LED_PIN, on ? HIGH : LOW);
}

const char* resetReasonText(esp_reset_reason_t r) {
  switch (r) {
    case ESP_RST_POWERON:  return "power on (USB plugged in, upload or EN button)";
    case ESP_RST_SW:       return "software restart";
    case ESP_RST_PANIC:    return "CRASH (program error or electrical glitch)";
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT:      return "WATCHDOG (program got stuck)";
    case ESP_RST_BROWNOUT: return "BROWNOUT (supply voltage dropped too low)";
    default:               return "other";
  }
}


// ---------------------------------------------------------------- setup and loop
void setup() {
  for (int i = 0; i < 3; i++) {            // relays OFF first, as early as possible
    pinMode(RELAY_PINS[i], OUTPUT);
    digitalWrite(RELAY_PINS[i], RELAY_OFF);
  }
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(115200);
  delay(300);

  pinMode(SENSOR_POWER_PIN, OUTPUT);
  digitalWrite(SENSOR_POWER_PIN, LOW);     // soil boards + DHT22 off until the first reading
  pinMode(TRIG_PIN, OUTPUT);
  digitalWrite(TRIG_PIN, LOW);
  pinMode(ECHO_PIN, INPUT);
  Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN);
  dht.begin();
  lightFound = bh1750Start();

  pumps.begin(setRelay);
  loopAliveMs = nowMs();
  startTimers();

  esp_reset_reason_t why = esp_reset_reason();
  Serial.println();
  Serial.println("===== FYP irrigation - ESP32 program =====");
  Serial.print("Restart reason: ");
  Serial.println(resetReasonText(why));
  if (why != ESP_RST_POWERON) uploadSeq = fyp::rtcUploadSeq(rtcState);   // carry on numbering after a crash
  if (why != ESP_RST_POWERON && fyp::rtcRestore(rtcState, pumps))
    Serial.println("The ESP32 restarted during a pump run: that run is reported as failed, with the time it ran.");
  saveRtc();
  Serial.println(lightFound ? "Light sensor (BH1750) found" : "Light sensor (BH1750) NOT found - check its 4 wires");

  serverBase = SERVER_URL;
  if (!serverBase.endsWith("/")) serverBase += "/";
  configured = secretsFilledIn();
  if (configured) {
    Serial.println("Backend: " + serverBase);
    startWifi();
  } else {
    Serial.println("secrets.h is not filled in yet: Wi-Fi name, password, laptop address and device key.");
    Serial.println("Until then the program only shows the sensor values here (pumps stay off).");
  }
  scheduleSync(0);
}

void loop() {
  uint32_t now = nowMs();
  loopAliveMs = now;

  // 1. pump run time (the hardware timer has already switched the relay off on time)
  serviceRunEnd();

  // 2. while a pump runs: watch the tank, and remember how long it has run (in case of a restart)
  if (pumps.running()) {
    if (now - lastLevelCheckMs >= LEVEL_CHECK_DURING_RUN_MS) {
      lastLevelCheckMs = now;
      float d = 0;
      bool ok = readDistance(ULTRASONIC_PINGS_RUN, latest.hasTemp, latest.temperatureC, d);
      if (ok) {
        latest.hasDistance = true;
        latest.distanceCm = d;
      }
      int ch = pumps.channel();
      if (pumps.levelUpdate(ok, d, nowMs())) {
        Serial.printf("Pump %d stopped: the tank is critically low\n", ch);
        afterRunEnded();
      }
    }
    if (now - lastRtcSaveMs >= 1000) {
      lastRtcSaveMs = now;
      saveRtc();
    }
  }

  // 3. Wi-Fi and uploads
  if (configured) {
    keepWifi();
    if (WiFi.status() == WL_CONNECTED && (int32_t)(nowMs() - nextSyncMs) >= 0) syncNow();
  }

  // 4. the blue light, and readings on the Serial Monitor while nothing is being uploaded (for calibration)
  updateLed(nowMs());
  bool uploading = configured && WiFi.status() == WL_CONNECTED;
  if (!uploading && !pumps.running() && nowMs() - lastReadMs >= STATUS_EVERY_MS) {
    readSensorsOnce(latest, ULTRASONIC_PINGS_RUN);
    printStatus(nowMs());
  }
  delay(10);
}
