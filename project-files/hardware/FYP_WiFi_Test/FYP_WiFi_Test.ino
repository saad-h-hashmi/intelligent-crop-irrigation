// FYP Wi-Fi test - the pump-noise test WITHOUT the USB Serial Monitor.
// The ESP32 joins your Wi-Fi and shows a web page (open it on the laptop or your phone) with:
//   live readings, pump buttons, an automatic 10-run pump test, and counters for
//   unexpected restarts, sensor drops and Wi-Fi drops.
// Flow test buttons run a pump for 10 s into a measuring jug: flow (mL/s) = mL collected / 10.
// Pin map is the same as FYP_Full_Test_v3. Do not change the pin numbers.
// Needs only the DHT library you already installed; everything else comes with the ESP32 board package.
//
// BEFORE UPLOADING: type your Wi-Fi name and password in the two lines below.
// The ESP32 only works with 2.4 GHz Wi-Fi (most home routers and phone hotspots have it).
#include <WiFi.h>
#include <WebServer.h>
#include <Preferences.h>
#include <Wire.h>
#include <DHT.h>
#include <esp_system.h>

const char* WIFI_NAME     = "PUT_YOUR_WIFI_NAME_HERE";
const char* WIFI_PASSWORD = "PUT_YOUR_WIFI_PASSWORD_HERE";

const int SENSOR_POWER_PIN = 12;           // D12 -> 3.3 V for DHT22 + 3 soil boards
const int DHT_PIN          = 13;           // D13  DHT22 data
const int SOIL1_PIN        = 34;           // D34  soil 1 AO
const int SOIL2_PIN        = 35;           // D35  soil 2 AO
const int SOIL3_PIN        = 36;           // VP   soil 3 AO
const int TRIG_PIN         = 14;           // D14  HC-SR04 Trig
const int ECHO_PIN         = 39;           // VN   HC-SR04 Echo (through the resistors)
const int RELAY_PINS[3]    = {25, 26, 27}; // IN1, IN2, IN3 -> pumps 1, 2, 3
const int I2C_SDA_PIN      = 33;           // D33  BH1750 SDA
const int I2C_SCL_PIN      = 32;           // D32  BH1750 SCL
const uint8_t BH1750_ADDR  = 0x23;         // ADDR pin left empty

const int RELAY_ON  = LOW;                 // this relay board switches ON with LOW
const int RELAY_OFF = HIGH;

const unsigned long PUMP_RUN_MS   = 3000;  // each pump run lasts 3 seconds
const unsigned long FLOW_RUN_MS   = 10000; // flow test: 10 seconds into a measuring jug
const unsigned long AUTO_GAP_MS   = 10000; // wait between automatic runs
const int           AUTO_RUNS     = 10;    // runs in the automatic test
const unsigned long READ_EVERY_MS = 2500;  // sensor readings every 2.5 seconds

DHT dht(DHT_PIN, DHT22);
WebServer server(80);
Preferences prefs;                         // keeps two values in flash across restarts

// ---- latest readings ----
float tNow = NAN, hNow = NAN, dNow = -1, luxNow = -1;
int s1Now = 0, s2Now = 0, s3Now = 0;
bool lightFound = false;
unsigned long lastRead = 0;

// ---- counters ----
const char* startReason = "";
bool startWasUnexpected = false;
unsigned int unexpectedRestarts = 0;       // kept in flash until "Reset counters"
bool lastTestInterrupted = false;          // an automatic test was cut off by a restart
int pumpRuns = 0, sensorDrops = 0, wifiDrops = 0;

// ---- pump and automatic test ----
int pumpOn = -1;                           // number of the running pump (0-2), -1 = none
unsigned long pumpStartedAt = 0;
unsigned long pumpRunMs = PUMP_RUN_MS;     // length of the current run
bool autoActive = false;
int autoLeft = 0, autoDone = 0;
unsigned long autoWaitFrom = 0;
int autoDropsAtStart = 0, autoWifiDropsAtStart = 0;
String autoResult = "";

// ---- Wi-Fi ----
bool wifiWasUp = false;
unsigned long lastWifiTry = 0;

// ---- event list shown on the page (newest first) ----
const int LOG_SIZE = 15;
String logLines[LOG_SIZE];
int logCount = 0;

void addLog(const String& msg) {
  String line = String("[") + String(millis() / 1000) + " s] " + msg;
  Serial.println(line);
  for (int i = LOG_SIZE - 1; i > 0; i--) logLines[i] = logLines[i - 1];
  logLines[0] = line;
  if (logCount < LOG_SIZE) logCount++;
}

const char* resetReasonText(esp_reset_reason_t r) {
  switch (r) {
    case ESP_RST_POWERON:  return "power on (USB plugged in, upload or EN button)";
    case ESP_RST_EXT:      return "external reset pin";
    case ESP_RST_SW:       return "software restart";
    case ESP_RST_PANIC:    return "CRASH (program error or electrical glitch)";
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT:      return "WATCHDOG (program got stuck)";
    case ESP_RST_BROWNOUT: return "BROWNOUT (supply voltage dropped too low)";
    default:               return "other / unknown";
  }
}

bool isUnexpected(esp_reset_reason_t r) {
  return r == ESP_RST_PANIC || r == ESP_RST_INT_WDT || r == ESP_RST_TASK_WDT ||
         r == ESP_RST_WDT || r == ESP_RST_BROWNOUT;
}

// ---------------------------------------------------------------- hardware
void allRelaysOff() {
  for (int i = 0; i < 3; i++) digitalWrite(RELAY_PINS[i], RELAY_OFF);
}

void sensorPowerCycle() {
  digitalWrite(SENSOR_POWER_PIN, LOW);     // sensors off
  delay(1000);
  digitalWrite(SENSOR_POWER_PIN, HIGH);    // sensors on again
  delay(2000);                             // DHT22 needs time after power-up
  dht.begin();
}

float readDistanceCm() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(4);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  unsigned long us = pulseIn(ECHO_PIN, HIGH, 30000UL);  // give up after 30 ms
  if (us == 0) return -1;
  return us * 0.0343 / 2.0;
}

bool bh1750Command(uint8_t cmd) {
  Wire.beginTransmission(BH1750_ADDR);
  Wire.write(cmd);
  return Wire.endTransmission() == 0;
}

bool bh1750Start() {
  return bh1750Command(0x01) && bh1750Command(0x10);  // power on, measure continuously
}

float readLux() {
  if (Wire.requestFrom((int)BH1750_ADDR, 2) != 2) return -1;
  uint8_t high = Wire.read();
  uint8_t low  = Wire.read();
  uint16_t raw = ((uint16_t)high << 8) | low;
  return raw / 1.2;
}

void readSensors() {
  tNow = dht.readTemperature();
  hNow = dht.readHumidity();
  s1Now = analogRead(SOIL1_PIN);
  s2Now = analogRead(SOIL2_PIN);
  s3Now = analogRead(SOIL3_PIN);
  dNow = readDistanceCm();
  if (!lightFound) lightFound = bh1750Start();
  luxNow = lightFound ? readLux() : -1;

  Serial.print("["); Serial.print(millis() / 1000); Serial.print(" s] Temp: ");
  if (isnan(tNow)) Serial.print("FAIL"); else Serial.print(tNow, 1);
  Serial.print(" | Soil: "); Serial.print(s1Now); Serial.print(" "); Serial.print(s2Now);
  Serial.print(" "); Serial.print(s3Now);
  Serial.print(" | Web page: http://");
  Serial.println(WiFi.status() == WL_CONNECTED ? WiFi.localIP().toString() : String("(no Wi-Fi yet)"));

  // soil + DHT22 all dead at once = their power group stopped working
  if (isnan(tNow) && s1Now >= 4090 && s2Now >= 4090 && s3Now >= 4090) {
    sensorDrops++;
    addLog("!!! Soil sensors + DHT22 not responding - power switched off and on");
    sensorPowerCycle();
  }
}

// ---------------------------------------------------------------- pumps
void startPump(int n, unsigned long runMs) {
  allRelaysOff();                          // never more than one at a time
  digitalWrite(RELAY_PINS[n], RELAY_ON);
  pumpOn = n;
  pumpRunMs = runMs;
  pumpStartedAt = millis();
  addLog(String("Pump ") + (n + 1) + " ON for " + (runMs / 1000) + " s");
}

void stopPump(const String& why) {
  if (pumpOn < 0) return;
  digitalWrite(RELAY_PINS[pumpOn], RELAY_OFF);
  pumpRuns++;
  addLog(String("Pump ") + (pumpOn + 1) + " OFF " + why + " (runs since start-up: " + pumpRuns + ")");
  pumpOn = -1;
  if (autoActive) autoWaitFrom = millis();
}

void startAutoTest() {
  if (autoActive || pumpOn >= 0) return;
  autoActive = true;
  autoLeft = AUTO_RUNS;
  autoDone = 0;
  autoDropsAtStart = sensorDrops;
  autoWifiDropsAtStart = wifiDrops;
  autoResult = "";
  autoWaitFrom = millis() - AUTO_GAP_MS;   // first run starts straight away
  prefs.putBool("autorun", true);          // if the ESP32 restarts, we will know
  addLog(String("Automatic test started: pump 1, ") + AUTO_RUNS + " runs, 10 s apart");
}

void finishAutoTest(bool stoppedByUser) {
  autoActive = false;
  autoLeft = 0;
  prefs.putBool("autorun", false);
  if (stoppedByUser) {
    autoResult = String("Stopped by you after ") + autoDone + " runs";
  } else {
    int drops = sensorDrops - autoDropsAtStart;
    int wdrops = wifiDrops - autoWifiDropsAtStart;
    bool pass = (drops == 0 && wdrops == 0);
    autoResult = String(pass ? "PASS" : "FAIL") + ": " + autoDone + " runs, " + drops +
                 " sensor drops, " + wdrops + " Wi-Fi drops, no restart";
  }
  addLog(String("Automatic test: ") + autoResult);
}

void handlePumpsAndAutoTest() {
  if (pumpOn >= 0 && millis() - pumpStartedAt >= pumpRunMs)
    stopPump(String("after ") + (pumpRunMs / 1000) + " s");

  if (autoActive && pumpOn < 0 && millis() - autoWaitFrom >= AUTO_GAP_MS) {
    if (autoLeft > 0) {
      autoLeft--;
      autoDone++;
      startPump(0, PUMP_RUN_MS);
    } else {
      finishAutoTest(false);               // 10 s after the last run, so late sensor drops count
    }
  }
}

// ---------------------------------------------------------------- Wi-Fi
void handleWifi() {
  bool up = (WiFi.status() == WL_CONNECTED);
  if (up && !wifiWasUp) {
    addLog(String("Wi-Fi connected - open http://") + WiFi.localIP().toString());
  }
  if (!up && wifiWasUp) {
    wifiDrops++;
    addLog("!!! Wi-Fi connection lost - trying again");
    lastWifiTry = millis();
  }
  if (!up && millis() - lastWifiTry >= 15000) {
    WiFi.reconnect();
    lastWifiTry = millis();
  }
  wifiWasUp = up;
}

// ---------------------------------------------------------------- web page
String countCell(int n) {
  return String("<span class='") + (n == 0 ? "good" : "bad") + "'>" + n + "</span>";
}

String row(const String& name, const String& value) {
  return String("<tr><td>") + name + "</td><td>" + value + "</td></tr>";
}

String uptimeText() {
  unsigned long s = millis() / 1000;
  return String(s / 60) + " min " + String(s % 60) + " s";
}

void goHome() {
  server.sendHeader("Location", "/");
  server.send(303);
}

void pageMain() {
  String h;
  h.reserve(5000);
  h += ("<!DOCTYPE html><html><head><meta charset='utf-8'>"
         "<meta name='viewport' content='width=device-width,initial-scale=1'>"
         "<meta http-equiv='refresh' content='3'><title>FYP Wi-Fi test</title><style>"
         "body{font-family:Arial,sans-serif;margin:12px}table{border-collapse:collapse;margin-bottom:12px}"
         "td{border:1px solid #bbb;padding:5px 10px}.good{color:#1b7f1b;font-weight:bold}"
         ".bad{color:#c00;font-weight:bold}a.b{display:inline-block;padding:10px 14px;margin:4px;"
         "background:#1565c0;color:#fff;text-decoration:none;border-radius:6px}a.r{background:#c62828}"
         "a.g{background:#555}pre{background:#f3f3f3;padding:8px;white-space:pre-wrap}</style></head><body>"
         "<h2>FYP Wi-Fi test</h2><p>This page refreshes every 3 seconds.</p>");

  h += ("<h3>Health</h3><table>");
  h += row("Running for", uptimeText());
  h += row("This start", startWasUnexpected ? String(String("<span class='bad'>") + startReason + "</span>")
                                            : String(startReason));
  h += row("Unexpected restarts", countCell(unexpectedRestarts));
  h += row("Sensor drops", countCell(sensorDrops));
  h += row("Wi-Fi drops", countCell(wifiDrops));
  h += row("Pump runs", String(pumpRuns));
  h += row("Wi-Fi signal", String((int)WiFi.RSSI()) + " dBm");
  String pumpText = "All off";
  if (pumpOn >= 0) {
    unsigned long ran = millis() - pumpStartedAt;
    unsigned long left = ran >= pumpRunMs ? 0 : (pumpRunMs - ran + 999) / 1000;
    pumpText = String("<b>Pump ") + (pumpOn + 1) + " running (" + left + " s left)</b>";
  }
  h += row("Pumps", pumpText);
  String autoText;
  if (autoActive) autoText = String("Running: run ") + autoDone + " of " + AUTO_RUNS;
  else if (autoResult.length() > 0) autoText = String("<b>") + autoResult + "</b>";
  else if (lastTestInterrupted) autoText = "<span class='bad'>The last test was cut off by a restart</span>";
  else autoText = "Not started";
  h += row("Automatic test", autoText);
  h += ("</table>");

  h += ("<h3>Readings</h3><table>");
  h += row("Temperature", isnan(tNow) ? String("<span class='bad'>FAIL</span>") : String(String(tNow, 1) + " &deg;C"));
  h += row("Humidity", isnan(hNow) ? String("<span class='bad'>FAIL</span>") : String(String(hNow, 1) + " %"));
  h += row("Soil 1 / 2 / 3 (raw)", String(s1Now) + " / " + String(s2Now) + " / " + String(s3Now));
  h += row("Distance", dNow < 0 ? String("NO ECHO") : String(String(dNow, 1) + " cm"));
  h += row("Light", luxNow < 0 ? String("FAIL") : String(String(luxNow, 0) + " lux"));
  h += ("</table>");

  h += ("<h3>Buttons</h3>"
         "<a class='b' href='/run?p=1'>Pump 1 for 3 s</a>"
         "<a class='b' href='/run?p=2'>Pump 2 for 3 s</a>"
         "<a class='b' href='/run?p=3'>Pump 3 for 3 s</a><br>"
         "<a class='b' href='/run?p=1&amp;flow=1'>Flow test: pump 1 for 10 s</a>"
         "<a class='b' href='/run?p=2&amp;flow=1'>Flow test: pump 2 for 10 s</a>"
         "<a class='b' href='/run?p=3&amp;flow=1'>Flow test: pump 3 for 10 s</a><br>"
         "<a class='b' href='/auto'>Automatic test: pump 1 x 10</a>"
         "<a class='b r' href='/stop'>Stop</a>"
         "<a class='b g' href='/reset'>Reset counters</a>");

  h += ("<h3>Events (newest first)</h3><pre>");
  for (int i = 0; i < logCount; i++) { h += logLines[i]; h += "\n"; }
  h += ("</pre></body></html>");
  server.send(200, "text/html", h);
}

void pageRun() {
  int p = server.hasArg("p") ? server.arg("p").toInt() : 0;
  bool flow = server.hasArg("flow");       // flow test = 10 s instead of 3 s
  if (p >= 1 && p <= 3 && pumpOn < 0 && !autoActive) startPump(p - 1, flow ? FLOW_RUN_MS : PUMP_RUN_MS);
  goHome();
}

void pageAuto() {
  startAutoTest();
  goHome();
}

void pageStop() {
  stopPump("(Stop pressed)");
  if (autoActive) finishAutoTest(true);
  goHome();
}

void pageReset() {
  unexpectedRestarts = 0;
  prefs.putUInt("unexp", 0);
  lastTestInterrupted = false;
  pumpRuns = 0;
  sensorDrops = 0;
  wifiDrops = 0;
  autoResult = "";
  logCount = 0;
  addLog("Counters reset");
  goHome();
}

// ---------------------------------------------------------------- setup and loop
void setup() {
  for (int i = 0; i < 3; i++) {            // relays OFF first, as early as possible
    pinMode(RELAY_PINS[i], OUTPUT);
    digitalWrite(RELAY_PINS[i], RELAY_OFF);
  }

  Serial.begin(115200);
  delay(500);

  pinMode(SENSOR_POWER_PIN, OUTPUT);
  digitalWrite(SENSOR_POWER_PIN, HIGH);    // power the DHT22 and soil boards
  pinMode(TRIG_PIN, OUTPUT);
  digitalWrite(TRIG_PIN, LOW);
  pinMode(ECHO_PIN, INPUT);
  Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN);

  // why did we start, and was a test cut off?
  prefs.begin("fyptest", false);
  unexpectedRestarts = prefs.getUInt("unexp", 0);
  esp_reset_reason_t r = esp_reset_reason();
  startReason = resetReasonText(r);
  startWasUnexpected = isUnexpected(r);
  if (startWasUnexpected) {
    unexpectedRestarts++;
    prefs.putUInt("unexp", unexpectedRestarts);
  }
  if (prefs.getBool("autorun", false)) {
    lastTestInterrupted = true;
    prefs.putBool("autorun", false);
  }

  Serial.println();
  Serial.println("===== FYP WI-FI TEST =====");
  addLog(String("Started. Reason: ") + startReason);
  if (lastTestInterrupted) addLog("!!! The automatic test was cut off by a restart");

  delay(2000);                             // DHT22 needs time after power-up
  dht.begin();
  lightFound = bh1750Start();

  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);                    // quicker web page
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_NAME, WIFI_PASSWORD);
  Serial.print("Connecting to Wi-Fi ");
  unsigned long t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 20000) {
    delay(250);
    Serial.print(".");
  }
  Serial.println();
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("Wi-Fi NOT connected yet - check the name and password. It keeps trying.");
  }
  lastWifiTry = millis();

  server.on("/", pageMain);
  server.on("/run", pageRun);
  server.on("/auto", pageAuto);
  server.on("/stop", pageStop);
  server.on("/reset", pageReset);
  server.onNotFound(goHome);
  server.begin();
}

void loop() {
  server.handleClient();
  handleWifi();
  handlePumpsAndAutoTest();

  // no readings while a pump runs, so a sensor power cycle can never make a pump run longer
  if (pumpOn < 0 && millis() - lastRead >= READ_EVERY_MS) {
    lastRead = millis();
    readSensors();
  }
}
