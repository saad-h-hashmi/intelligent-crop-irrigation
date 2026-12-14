// rtc_state.h - what the program remembers across an unexpected restart (crash, watchdog, brownout).
// It is kept in the ESP32's RTC memory, which keeps its contents through a restart but not through a
// power cut. If the ESP32 restarts in the middle of a pump run, the next start-up reports how long
// that pump ran, so the water used is still counted.
// Plain data only (no constructor), so a restart does not wipe it.
#pragma once

#include <stdint.h>
#include <string.h>

#include "fyp_core.h"

namespace fyp {

const uint32_t RTC_MAGIC = 0x46595032UL;  // "FYP2"

struct RtcState {
  uint32_t magic;
  int32_t runningId;        // command of the pump run in progress, 0 = none
  int32_t runningElapsedS;  // how long that pump has run so far
  int32_t resultCount;      // finished runs not yet reported
  int32_t resultId[MAX_RESULTS];
  int32_t resultStatus[MAX_RESULTS];
  int32_t resultRunS[MAX_RESULTS];
  uint32_t uploadSeq;       // number of the last upload, so the numbering carries on after a restart
  uint32_t check;           // checksum of everything above
};

inline uint32_t rtcChecksum(const RtcState& s) {
  const uint8_t* p = reinterpret_cast<const uint8_t*>(&s);
  size_t n = offsetof(RtcState, check);
  uint32_t h = 2166136261UL;               // FNV-1a
  for (size_t i = 0; i < n; i++) { h ^= p[i]; h *= 16777619UL; }
  return h;
}

inline bool rtcValid(const RtcState& s) {
  return s.magic == RTC_MAGIC && s.check == rtcChecksum(s) && s.resultCount >= 0 && s.resultCount <= MAX_RESULTS;
}

// Copy the controller's state into s.
inline void rtcCapture(RtcState& s, const PumpController& pumps, uint32_t nowMs, uint32_t uploadSeq) {
  RtcState t;
  memset(&t, 0, sizeof t);
  t.magic = RTC_MAGIC;
  t.runningId = (int32_t)pumps.commandId();
  t.runningElapsedS = (int32_t)(pumps.elapsedMs(nowMs) / 1000UL);
  t.resultCount = pumps.resultCount();
  for (int i = 0; i < t.resultCount; i++) {
    t.resultId[i] = (int32_t)pumps.results()[i].commandId;
    t.resultStatus[i] = (int32_t)pumps.results()[i].status;
    t.resultRunS[i] = (int32_t)pumps.results()[i].runS;
  }
  t.uploadSeq = uploadSeq;
  t.check = rtcChecksum(t);
  s = t;
}

// After a restart: the number of the last upload (0 if the memory is not valid, e.g. after a power cut).
inline uint32_t rtcUploadSeq(const RtcState& s) {
  return rtcValid(s) ? s.uploadSeq : 0;
}

// After a restart: hand the remembered runs back to the controller. Returns true if a pump run was cut short.
inline bool rtcRestore(const RtcState& s, PumpController& pumps) {
  if (!rtcValid(s)) return false;
  for (int i = 0; i < s.resultCount; i++) {
    int st = s.resultStatus[i];
    RunStatus status = st == (int)RunStatus::Done ? RunStatus::Done
                       : st == (int)RunStatus::Stopped ? RunStatus::Stopped : RunStatus::Failed;
    pumps.restore(s.resultId[i], status, s.resultRunS[i]);
  }
  if (s.runningId > 0) {
    pumps.restore(s.runningId, RunStatus::Failed, s.runningElapsedS);   // the run was cut short by the restart
    return true;
  }
  return false;
}

}  // namespace fyp
