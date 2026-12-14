// sim.cpp - a simulated ESP32 board for the PC tests (extras/host_tests). Not used on the ESP32.
//
// A clock that runs as fast as the program allows (delay() just moves it on), the pins, three pots whose
// soil dries slowly and gets wetter while their pump runs, a tank that empties at the pump flow, the
// DHT22, BH1750 and HC-SR04 (with the odd stray echo, as on the bench), Wi-Fi, and HTTP requests,
// which are handed to the test driver (run_e2e.py) on stdout; it sends them to the real backend and
// writes the reply back on stdin.
//
// Lines the driver reads:   @@POST <time s> <url> <device key> <body>
//                           @@RELAY <pump> on|off <time s>     @@VIOLATION ...     @@RESTART <time s>
// Lines the driver writes:  @@SET <name>=<value>   (change the simulated world before the reply)
//                           @@REPLY <http code> <body>          @@QUIT
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include <vector>

#include "Arduino.h"
#include "DHT.h"
#include "HTTPClient.h"
#include "WiFi.h"
#include "Wire.h"
#include "esp_system.h"
#include "esp_timer.h"

HardwareSerial Serial;
WiFiClass WiFi;
TwoWire Wire;

namespace {

uint64_t nowUs = 0;

struct Hw {
  int level[64] = {0};
  int mode[64] = {0};
  double soil[3] = {1600, 1600, 1600};   // raw ADC values (wet soil ~1500, dry ~3960): 96 % moist
  double dryPerS = 0.05;                 // drying, raw per second
  double wetPerS = 8.0;                  // wetting while the pot's pump runs
  double tankCm = 8.0;                   // ultrasonic distance down to the water
  double drainCmPerS = 0.02175;          // 17.4 mL/s from a 20 L tank 25 cm deep
  bool echo = true;
  int strayEvery = 7;                    // every 7th ping a stray 239 cm echo (seen in the bench test)
  long pings = 0;
  double tempC = 22.0, hum = 60.0, lux = 350.0;
  bool groupFail = false;                // soil boards + DHT22 broken (until set back)
  bool noiseOnPumpOff = false;           // a pump switching off spoils the next reading (the bench problem)
  int failReads = 0;                     // this many power-on windows give failed readings (4095, no DHT)
  bool windowFailing = false;            // the current power-on window is one of them
  uint64_t powerOnUs = 0;
  bool wifiUp = true;
  bool relayOn[3] = {false, false, false};
  esp_reset_reason_t resetReason = ESP_RST_POWERON;
} hw;

const int RELAY[3] = {25, 26, 27};
const int SOIL[3] = {34, 35, 36};
const int POWER = 12, ECHO = 39;

bool powered() { return hw.mode[POWER] == OUTPUT && hw.level[POWER] == HIGH; }
bool sensorsFailing() { return hw.groupFail || hw.windowFailing; }
bool dhtReady() { return powered() && !sensorsFailing() && nowUs - hw.powerOnUs >= 1000000ULL; }   // 1 s warm-up
double fakeS() { return nowUs / 1e6; }

void physics(double dtS) {
  bool any = false;
  for (int i = 0; i < 3; i++) {
    if (hw.relayOn[i]) {
      hw.soil[i] -= hw.wetPerS * dtS;
      any = true;
    } else {
      hw.soil[i] += hw.dryPerS * dtS;
    }
    if (hw.soil[i] < 1500) hw.soil[i] = 1500;
    if (hw.soil[i] > 3990) hw.soil[i] = 3990;
  }
  if (any) hw.tankCm += hw.drainCmPerS * dtS;
}

struct Timer {
  esp_timer_cb_t cb;
  void* arg;
  bool active, periodic;
  uint64_t period, deadline;
};
std::vector<Timer*> timers;

// move the clock on, running every timer that falls due on the way (as the ESP32's timer task would)
void advance(uint64_t us) {
  uint64_t target = nowUs + us;
  for (;;) {
    Timer* next = nullptr;
    for (Timer* t : timers)
      if (t->active && t->deadline <= target && (!next || t->deadline < next->deadline)) next = t;
    if (!next) break;
    if (next->deadline > nowUs) {
      physics((next->deadline - nowUs) / 1e6);
      nowUs = next->deadline;
    }
    if (next->periodic) next->deadline += next->period;
    else next->active = false;
    next->cb(next->arg);
  }
  physics((target - nowUs) / 1e6);
  nowUs = target;
}

unsigned rng = 12345;
int jitter(int span) {
  rng = rng * 1103515245u + 12345u;
  return (int)((rng >> 16) % (unsigned)(2 * span + 1)) - span;
}

void applySet(const char* kv) {
  char name[32];
  double v;
  if (sscanf(kv, "%31[^=]=%lf", name, &v) != 2) return;
  if (!strcmp(name, "soil1")) hw.soil[0] = v;
  else if (!strcmp(name, "soil2")) hw.soil[1] = v;
  else if (!strcmp(name, "soil3")) hw.soil[2] = v;
  else if (!strcmp(name, "tank")) hw.tankCm = v;
  else if (!strcmp(name, "drain")) hw.drainCmPerS = v;
  else if (!strcmp(name, "echo")) hw.echo = v != 0;
  else if (!strcmp(name, "stray")) hw.strayEvery = (int)v;
  else if (!strcmp(name, "noise")) hw.noiseOnPumpOff = v != 0;
  else if (!strcmp(name, "groupfail")) hw.groupFail = v != 0;
  else if (!strcmp(name, "wifi")) hw.wifiUp = v != 0;
  else if (!strcmp(name, "dry")) hw.dryPerS = v;
  else if (!strcmp(name, "wet")) hw.wetPerS = v;
}

}  // namespace

// ---------------------------------------------------------------- start-up from the driver's settings
void simInit() {
  const char* start = getenv("FW_START_MS");          // e.g. just before the 49-day wrap of millis()
  if (start) nowUs = strtoull(start, nullptr, 10) * 1000ULL;
  const char* reason = getenv("FW_RESET_REASON");
  if (reason) hw.resetReason = (esp_reset_reason_t)atoi(reason);
}

// ---------------------------------------------------------------- time and pins
unsigned long millis() { return (unsigned long)(uint32_t)(nowUs / 1000ULL); }   // 32 bits, as on the ESP32
unsigned long micros() { return (unsigned long)(uint32_t)nowUs; }
void delay(uint32_t ms) { advance((uint64_t)ms * 1000ULL); }
void delayMicroseconds(uint32_t us) { advance(us); }
int64_t esp_timer_get_time(void) { return (int64_t)nowUs; }

void pinMode(uint8_t pin, uint8_t mode) {
  hw.mode[pin] = mode;
  digitalWrite(pin, (uint8_t)hw.level[pin]);   // an output starts at its register level (LOW after reset)
}

void digitalWrite(uint8_t pin, uint8_t val) {
  int before = hw.level[pin];
  hw.level[pin] = val;
  if (pin == POWER && before != val && hw.mode[POWER] == OUTPUT) {
    if (val == HIGH) {
      hw.powerOnUs = nowUs;
      hw.windowFailing = hw.failReads > 0;
      if (hw.windowFailing) hw.failReads--;
    } else {
      hw.windowFailing = false;
    }
    printf("@@POWER %s %.3f\n", val == HIGH ? "on" : "off", fakeS());
  }
  for (int i = 0; i < 3; i++) {
    if (pin != RELAY[i]) continue;
    bool on = hw.mode[pin] == OUTPUT && val == LOW;
    if (on == hw.relayOn[i]) continue;
    hw.relayOn[i] = on;
    printf("@@RELAY %d %s %.3f\n", i + 1, on ? "on" : "off", fakeS());
    if (!on && hw.noiseOnPumpOff) hw.failReads = 1;
    if ((int)hw.relayOn[0] + hw.relayOn[1] + hw.relayOn[2] > 1) printf("@@VIOLATION two relays on at %.3f\n", fakeS());
  }
}

int digitalRead(uint8_t pin) { return hw.level[pin]; }

uint16_t analogRead(uint8_t pin) {
  advance(10);
  for (int i = 0; i < 3; i++) {
    if (pin != SOIL[i]) continue;
    if (!powered()) return 0;              // board unpowered: its output is at 0 V
    if (sensorsFailing()) return 4095;     // the drop-out seen on the bench
    int v = (int)lround(hw.soil[i]) + jitter(4);
    return (uint16_t)(v < 0 ? 0 : v > 4095 ? 4095 : v);
  }
  return 0;
}

unsigned long pulseIn(uint8_t pin, uint8_t state, unsigned long timeout) {
  (void)state;
  if (pin != ECHO || !hw.echo) {
    advance(timeout);
    return 0;
  }
  hw.pings++;
  double cm = (hw.strayEvery > 0 && hw.pings % hw.strayEvery == 0) ? 239.0 : hw.tankCm;
  double sound = (331.3 + 0.606 * hw.tempC) / 10000.0;   // cm per microsecond
  unsigned long us = (unsigned long)lround(cm * 2.0 / sound);
  if (us > timeout) {
    advance(timeout);
    return 0;
  }
  advance(us);
  return us;
}

// ---------------------------------------------------------------- Serial
size_t HardwareSerial::out(const char* s) {
  fputs(s, stdout);
  return strlen(s);
}

size_t HardwareSerial::printf(const char* format, ...) {
  char buf[600];
  va_list ap;
  va_start(ap, format);
  int n = vsnprintf(buf, sizeof buf, format, ap);
  va_end(ap);
  out(buf);
  return n > 0 ? (size_t)n : 0;
}

// ---------------------------------------------------------------- DHT22
DHT::DHT(uint8_t pin, uint8_t type, uint8_t count) { (void)pin; (void)type; (void)count; }
void DHT::begin(uint8_t usec) { (void)usec; }
float DHT::readTemperature(bool S, bool force) {
  (void)S; (void)force;
  advance(5000);
  return dhtReady() ? (float)hw.tempC : NAN;
}
float DHT::readHumidity(bool force) {
  (void)force;
  advance(5000);
  return dhtReady() ? (float)hw.hum : NAN;
}

// ---------------------------------------------------------------- BH1750 on Wire
static int wireIndex = 0;
bool TwoWire::begin() { return true; }
bool TwoWire::begin(uint8_t) { return true; }
bool TwoWire::begin(int, int, uint32_t) { return true; }
bool TwoWire::begin(uint8_t, int, int, uint32_t) { return true; }
void TwoWire::beginTransmission(uint8_t) {}
uint8_t TwoWire::endTransmission(bool) { return 0; }
uint8_t TwoWire::endTransmission() { return 0; }
size_t TwoWire::requestFrom(uint8_t, size_t len, bool) {
  wireIndex = 0;
  return len == 2 ? 2 : 0;
}
size_t TwoWire::requestFrom(uint8_t address, size_t len) { return requestFrom(address, len, true); }
size_t TwoWire::write(uint8_t) { return 1; }
size_t TwoWire::write(const uint8_t*, size_t n) { return n; }
int TwoWire::read() {
  uint16_t raw = (uint16_t)lround(hw.lux * 1.2);
  return wireIndex++ == 0 ? raw >> 8 : raw & 0xFF;
}

// ---------------------------------------------------------------- Wi-Fi
bool WiFiClass::setHostname(const char*) { return true; }
bool WiFiClass::mode(wifi_mode_t) { return true; }
bool WiFiClass::setSleep(bool) { return true; }
bool WiFiClass::setAutoReconnect(bool) { return true; }
wl_status_t WiFiClass::begin(const char*, const char*, int32_t, const uint8_t*, bool) {
  advance(1000);
  return status();
}
bool WiFiClass::disconnect(bool, bool, unsigned long) { return true; }
wl_status_t WiFiClass::status() { return hw.wifiUp ? WL_CONNECTED : WL_DISCONNECTED; }
IPAddress WiFiClass::localIP() { return IPAddress(192, 168, 1, 50); }
int8_t WiFiClass::RSSI() { return -61; }

// ---------------------------------------------------------------- HTTP (handed to the driver)
bool HTTPClient::begin(String url) {
  url_ = url;
  key_ = String();
  reply_ = String();
  return true;
}
void HTTPClient::end(void) {}
void HTTPClient::setConnectTimeout(int32_t) {}
void HTTPClient::setTimeout(uint16_t) {}
void HTTPClient::addHeader(const String& name, const String& value, bool, bool) {
  if (!strcmp(name.c_str(), "X-Device-Key")) key_ = value;
}
int HTTPClient::POST(uint8_t* payload, size_t size) {
  advance(60000);                                      // the request takes a little time
  if (!hw.wifiUp) return -1;
  printf("@@POST %.3f %s %s %.*s\n", fakeS(), url_.c_str(), key_.c_str(), (int)size, (const char*)payload);
  fflush(stdout);
  static char line[16384];
  for (;;) {
    if (!fgets(line, sizeof line, stdin)) exit(0);
    line[strcspn(line, "\r\n")] = 0;
    if (!strncmp(line, "@@SET ", 6)) { applySet(line + 6); continue; }
    if (!strncmp(line, "@@QUIT", 6)) { fflush(stdout); exit(0); }
    if (!strncmp(line, "@@REPLY ", 8)) {
      char* rest = line + 8;
      int code = atoi(rest);
      char* space = strchr(rest, ' ');
      reply_ = space ? String(space + 1) : String();
      advance(40000);
      return code;
    }
  }
}
int HTTPClient::POST(String payload) { return POST((uint8_t*)payload.c_str(), payload.length()); }
String HTTPClient::getString(void) { return reply_; }
String HTTPClient::errorToString(int error) { return error == -1 ? String("connection refused") : String("error"); }

// ---------------------------------------------------------------- ESP-IDF bits
esp_reset_reason_t esp_reset_reason(void) { return hw.resetReason; }
void esp_restart(void) {
  printf("@@RESTART %.3f\n", fakeS());
  fflush(stdout);
  exit(3);
}

esp_err_t esp_timer_create(const esp_timer_create_args_t* a, esp_timer_handle_t* out) {
  Timer* t = new Timer{a->callback, a->arg, false, false, 0, 0};
  timers.push_back(t);
  *out = (esp_timer_handle_t)t;
  return ESP_OK;
}
esp_err_t esp_timer_start_once(esp_timer_handle_t h, uint64_t us) {
  Timer* t = (Timer*)h;
  if (t->active) return 0x103;   // ESP_ERR_INVALID_STATE, as on the ESP32
  t->active = true;
  t->periodic = false;
  t->deadline = nowUs + us;
  return ESP_OK;
}
esp_err_t esp_timer_start_periodic(esp_timer_handle_t h, uint64_t period) {
  Timer* t = (Timer*)h;
  if (t->active) return 0x103;
  t->active = true;
  t->periodic = true;
  t->period = period;
  t->deadline = nowUs + period;
  return ESP_OK;
}
esp_err_t esp_timer_stop(esp_timer_handle_t h) {
  Timer* t = (Timer*)h;
  if (!t->active) return 0x103;
  t->active = false;
  return ESP_OK;
}
