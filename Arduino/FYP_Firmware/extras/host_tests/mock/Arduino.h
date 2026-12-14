// PC stand-in for the ESP32 Arduino core, ONLY for the tests in extras/host_tests.
// Function signatures copied from esp32 core 4.0.0 (esp32-hal.h, esp32-hal-gpio.h, esp32-hal-adc.h,
// Arduino.h, Print.h); the behaviour is a simulated board (sim.cpp).
#pragma once

#include <math.h>
#include <stdarg.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include <string>

#define HIGH 0x1
#define LOW 0x0
#define INPUT 0x01
#define OUTPUT 0x03

unsigned long millis();
unsigned long micros();
void delay(uint32_t);
void delayMicroseconds(uint32_t us);
void pinMode(uint8_t pin, uint8_t mode);
void digitalWrite(uint8_t pin, uint8_t val);
int digitalRead(uint8_t pin);
uint16_t analogRead(uint8_t pin);
unsigned long pulseIn(uint8_t pin, uint8_t state, unsigned long timeout = 1000000L);

class String {
 public:
  String() {}
  String(const char* s) : s_(s ? s : "") {}
  String(const std::string& s) : s_(s) {}
  const char* c_str() const { return s_.c_str(); }
  unsigned int length() const { return (unsigned int)s_.size(); }
  bool endsWith(const String& suffix) const {
    return s_.size() >= suffix.s_.size() && s_.compare(s_.size() - suffix.s_.size(), suffix.s_.size(), suffix.s_) == 0;
  }
  String substring(unsigned int from, unsigned int to) const {
    if (from >= s_.size() || to <= from) return String();
    return String(s_.substr(from, to - from));
  }
  String& operator+=(const String& o) { s_ += o.s_; return *this; }
  String& operator+=(const char* o) { s_ += o; return *this; }
  friend String operator+(const String& a, const String& b) { return String(a.s_ + b.s_); }
  friend String operator+(const String& a, const char* b) { return String(a.s_ + b); }
  friend String operator+(const char* a, const String& b) { return String(std::string(a) + b.s_); }

 private:
  std::string s_;
};

class IPAddress {
 public:
  IPAddress(uint8_t a = 0, uint8_t b = 0, uint8_t c = 0, uint8_t d = 0) : a_{a, b, c, d} {}
  String toString() const {
    char t[20];
    snprintf(t, sizeof t, "%u.%u.%u.%u", a_[0], a_[1], a_[2], a_[3]);
    return String(t);
  }

 private:
  uint8_t a_[4];
};

class HardwareSerial {
 public:
  void begin(unsigned long baud) { (void)baud; }
  size_t print(const char* s) { return out(s); }
  size_t print(const String& s) { return out(s.c_str()); }
  size_t print(const IPAddress& ip) { return out(ip.toString().c_str()); }
  size_t println(const char* s) { size_t n = out(s); return n + out("\n"); }
  size_t println(const String& s) { return println(s.c_str()); }
  size_t println() { return out("\n"); }
  size_t printf(const char* format, ...) __attribute__((format(printf, 2, 3)));

 private:
  size_t out(const char* s);
};

extern HardwareSerial Serial;
