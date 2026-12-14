// PC stand-in (tests only). Signatures from esp32 core 4.0.0 HTTPClient.h.
// POST hands the request to the test driver (run_e2e.py), which sends it to the real backend.
#pragma once
#include "Arduino.h"

class HTTPClient {
 public:
  bool begin(String url);
  void end(void);
  void setConnectTimeout(int32_t connectTimeout);
  void setTimeout(uint16_t timeout);
  void addHeader(const String& name, const String& value, bool first = false, bool replace = true);
  int POST(uint8_t* payload, size_t size);
  int POST(String payload);
  String getString(void);
  static String errorToString(int error);

 private:
  String url_, key_, reply_;
};
