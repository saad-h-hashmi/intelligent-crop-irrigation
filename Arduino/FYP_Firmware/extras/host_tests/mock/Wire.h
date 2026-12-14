// PC stand-in (tests only). Overloads from esp32 core 4.0.0 Wire.h, so an ambiguous call fails here too.
#pragma once
#include "Arduino.h"

class TwoWire {
 public:
  bool begin();
  bool begin(uint8_t address);
  bool begin(int sda, int scl, uint32_t frequency = 0);
  bool begin(uint8_t slaveAddr, int sda, int scl, uint32_t frequency);
  void beginTransmission(uint8_t address);
  uint8_t endTransmission(bool stopBit);
  uint8_t endTransmission();
  size_t requestFrom(uint8_t address, size_t len, bool stopBit);
  size_t requestFrom(uint8_t address, size_t len);
  size_t write(uint8_t);
  size_t write(const uint8_t*, size_t);
  int read();
};

extern TwoWire Wire;
