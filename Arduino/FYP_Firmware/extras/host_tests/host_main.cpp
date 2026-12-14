// host_main.cpp - runs the real FYP_Firmware.ino on a PC against the simulated board (sim.cpp).
// The Arduino IDE adds #include <Arduino.h> to the top of a sketch; this does the same.
#include <stdio.h>

#include "Arduino.h"
#include "FYP_Firmware.ino"

void simInit();

int main() {
  setvbuf(stdout, nullptr, _IOLBF, 0);
  simInit();
  setup();
  for (;;) loop();
}
