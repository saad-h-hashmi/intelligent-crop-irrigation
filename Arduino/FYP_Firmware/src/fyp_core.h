// fyp_core.h - the parts of the ESP32 program that do not touch the hardware:
//   - the pump rules (one pump at a time, a time limit, tank checks, results to report)
//   - writing the upload sent to the backend (JSON)
//   - reading the backend's reply (a small JSON reader, so no extra library is needed)
// It has no Arduino code, so the same file is also compiled and tested on a PC (extras/host_tests).
#pragma once

#include <math.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

namespace fyp {

const int CHANNELS = 3;                 // pumps / fields 1-3
const int MAX_COMMANDS = 6;             // commands kept from one reply
const int MAX_RESULTS = 8;              // finished runs waiting to be reported
const long DEFAULT_MAX_RUN_S = 300;     // same as the backend's max_pump_run_s
const long HARD_MAX_RUN_S = 900;        // never longer than this, whatever the backend says
const int LOW_LEVEL_CHECKS_TO_STOP = 3; // critical tank level seen this many times in a row -> stop

// ------------------------------------------------------------------ data
struct Readings {
  bool hasTemp, hasHum, hasDistance, hasLux;
  float temperatureC, humidityPct, distanceCm, lux;
  bool hasSoil[CHANNELS];   // send this channel's value
  int soilRaw[CHANNELS];    // 0-4095 from the ADC
};

inline void clearReadings(Readings& r) { memset(&r, 0, sizeof r); }

enum class Action { Start, Stop, Unknown };

struct Command {
  long id;
  int channel;
  Action action;
  long durationS;
};

enum class RunStatus { Done, Stopped, Failed };

inline const char* statusText(RunStatus s) {
  return s == RunStatus::Done ? "done" : s == RunStatus::Stopped ? "stopped" : "failed";
}

struct RunResult {
  long commandId;
  RunStatus status;
  long runS;
};

struct TankLimits {
  bool known;          // false until the tank is calibrated in the dashboard
  float emptyCm;       // ultrasonic distance with the tank empty
  float fullCm;        // ... and full
  float criticalPct;   // no pumping at or below this level
};

struct SyncReply {
  long intervalS;      // -1 = not in the reply
  long maxRunS;        // -1 = not in the reply
  bool tankGiven;      // the reply had a "tank" key (null or an object)
  TankLimits tank;
  Command commands[MAX_COMMANDS];
  int commandCount;
};

// Tank level in % from the ultrasonic distance (same formula as the backend), false if unknown.
inline bool levelPct(const TankLimits& t, float distanceCm, float& pct) {
  if (!t.known || t.emptyCm == t.fullCm || !(distanceCm > 0)) return false;
  float p = (t.emptyCm - distanceCm) / (t.emptyCm - t.fullCm) * 100.0f;
  pct = p < 0 ? 0 : (p > 100 ? 100 : p);
  return true;
}

// ------------------------------------------------------------------ upload (JSON writer)
class Writer {
 public:
  Writer(char* buf, size_t cap) : buf_(buf), cap_(cap), len_(0), ok_(cap > 0) {
    if (cap) buf[0] = 0;
  }
  void raw(const char* s) { put(s, strlen(s)); }
  void number(double v, int decimals) {
    if (!isfinite(v)) { raw("null"); return; }
    char t[32];
    snprintf(t, sizeof t, "%.*f", decimals, v);
    raw(t);
  }
  void integer(long v) {
    char t[24];
    snprintf(t, sizeof t, "%ld", v);
    raw(t);
  }
  void unsignedInt(uint32_t v) {
    char t[16];
    snprintf(t, sizeof t, "%lu", (unsigned long)v);
    raw(t);
  }
  bool ok() const { return ok_; }
  size_t length() const { return len_; }

 private:
  void put(const char* s, size_t n) {
    if (!ok_) return;
    if (len_ + n + 1 > cap_) { ok_ = false; return; }
    memcpy(buf_ + len_, s, n);
    len_ += n;
    buf_[len_] = 0;
  }
  char* buf_;
  size_t cap_, len_;
  bool ok_;
};

// The body of POST device/sync/. Missing readings are sent as null. Returns its length (0 = too long).
// seq numbers every upload (1, 2, 3 ...), so the backend can count uploads that never arrived.
inline size_t buildSyncBody(char* out, size_t cap, uint32_t seq, const Readings& r, const RunResult* results,
                            int count) {
  Writer w(out, cap);
  w.raw("{\"seq\":");
  w.unsignedInt(seq);
  w.raw(",\"temperature_c\":");
  if (r.hasTemp) w.number(r.temperatureC, 1); else w.raw("null");
  w.raw(",\"humidity_pct\":");
  if (r.hasHum) w.number(r.humidityPct, 1); else w.raw("null");
  w.raw(",\"distance_cm\":");
  if (r.hasDistance) w.number(r.distanceCm, 1); else w.raw("null");
  w.raw(",\"light_lux\":");
  if (r.hasLux) w.number(r.lux, 1); else w.raw("null");
  w.raw(",\"soil\":[");
  bool first = true;
  for (int i = 0; i < CHANNELS; i++) {
    if (!r.hasSoil[i]) continue;
    if (!first) w.raw(",");
    first = false;
    w.raw("{\"channel\":");
    w.integer(i + 1);
    w.raw(",\"raw\":");
    w.integer(r.soilRaw[i]);
    w.raw("}");
  }
  w.raw("]");
  if (count > 0) {
    w.raw(",\"results\":[");
    for (int i = 0; i < count; i++) {
      if (i) w.raw(",");
      w.raw("{\"command_id\":");
      w.integer(results[i].commandId);
      w.raw(",\"status\":\"");
      w.raw(statusText(results[i].status));
      w.raw("\",\"run_s\":");
      w.integer(results[i].runS);
      w.raw("}");
    }
    w.raw("]");
  }
  w.raw("}");
  return w.ok() ? w.length() : 0;
}

// ------------------------------------------------------------------ reply (small JSON reader)
// Reads the reply of device/sync/:
//   {"server_time": "...", "interval_s": 60, "max_run_s": 300,
//    "tank": {"empty_cm": 30.0, "full_cm": 5.0, "critical_pct": 10} or null,
//    "commands": [{"id": 13, "channel": 1, "action": "start", "duration_s": 213}]}
// Unknown keys are skipped, so the backend can add more later.
class Reader {
 public:
  Reader(const char* s, size_t n) : p_(s), end_(s + n), depth_(0) {}

  bool reply(SyncReply& out) {
    memset(&out, 0, sizeof out);
    out.intervalS = -1;
    out.maxRunS = -1;
    ws();
    if (!take('{')) return false;
    ws();
    if (take('}')) return true;
    for (;;) {
      char key[24];
      ws();
      if (!str(key, sizeof key)) return false;
      ws();
      if (!take(':')) return false;
      ws();
      bool ok;
      if (!strcmp(key, "interval_s")) ok = optionalLong(out.intervalS);
      else if (!strcmp(key, "max_run_s")) ok = optionalLong(out.maxRunS);
      else if (!strcmp(key, "tank")) { out.tankGiven = true; ok = tank(out.tank); }
      else if (!strcmp(key, "commands")) ok = commands(out);
      else ok = skip();
      if (!ok) return false;
      ws();
      if (take(',')) continue;
      if (take('}')) break;
      return false;
    }
    ws();
    return p_ == end_;
  }

 private:
  void ws() {
    while (p_ < end_ && (*p_ == ' ' || *p_ == '\t' || *p_ == '\n' || *p_ == '\r')) p_++;
  }
  bool take(char c) {
    if (p_ < end_ && *p_ == c) { p_++; return true; }
    return false;
  }
  bool word(const char* w) {
    size_t n = strlen(w);
    if ((size_t)(end_ - p_) < n || strncmp(p_, w, n) != 0) return false;
    p_ += n;
    return true;
  }
  // A string; its text is copied into out (cut short if longer). out may be null.
  bool str(char* out, size_t cap) {
    if (!take('"')) return false;
    size_t n = 0;
    while (p_ < end_) {
      char c = *p_++;
      if (c == '"') {
        if (out && cap) out[n < cap ? n : cap - 1] = 0;
        return true;
      }
      if (c == '\\') {
        if (p_ >= end_) return false;
        char e = *p_++;
        if (e == 'u') {
          for (int i = 0; i < 4; i++) {
            if (p_ >= end_ || !isHex(*p_)) return false;
            p_++;
          }
          c = '?';
        } else if (e == 'n') c = '\n';
        else if (e == 't') c = '\t';
        else if (e == 'r') c = '\r';
        else if (e == 'b') c = '\b';
        else if (e == 'f') c = '\f';
        else if (e == '"' || e == '\\' || e == '/') c = e;
        else return false;
      }
      if (out && n + 1 < cap) out[n] = c;
      n++;
    }
    return false;
  }
  static bool isHex(char c) {
    return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
  }
  bool number(double& v) {
    char t[32];
    size_t n = 0;
    while (p_ < end_ && n < sizeof t - 1 && strchr("+-0123456789.eE", *p_)) t[n++] = *p_++;
    t[n] = 0;
    if (!n) return false;
    char* e = nullptr;
    v = strtod(t, &e);
    return e && *e == 0 && isfinite(v);
  }
  // a number, or null (leaves v as it was)
  bool optionalLong(long& v) {
    if (word("null")) return true;
    double d;
    if (!number(d)) return false;
    v = (long)d;
    return true;
  }
  bool optionalFloat(float& v, bool& got) {
    if (word("null")) return true;
    double d;
    if (!number(d)) return false;
    v = (float)d;
    got = true;
    return true;
  }
  bool tank(TankLimits& t) {
    memset(&t, 0, sizeof t);
    if (word("null")) return true;
    if (!take('{')) return false;
    bool gotEmpty = false, gotFull = false, gotCritical = false;
    ws();
    if (!take('}')) {
      for (;;) {
        char key[24];
        ws();
        if (!str(key, sizeof key)) return false;
        ws();
        if (!take(':')) return false;
        ws();
        bool ok;
        if (!strcmp(key, "empty_cm")) ok = optionalFloat(t.emptyCm, gotEmpty);
        else if (!strcmp(key, "full_cm")) ok = optionalFloat(t.fullCm, gotFull);
        else if (!strcmp(key, "critical_pct")) ok = optionalFloat(t.criticalPct, gotCritical);
        else ok = skip();
        if (!ok) return false;
        ws();
        if (take(',')) continue;
        if (take('}')) break;
        return false;
      }
    }
    t.known = gotEmpty && gotFull && t.emptyCm != t.fullCm;
    if (!gotCritical) t.criticalPct = 10;
    return true;
  }
  bool commands(SyncReply& out) {
    if (word("null")) return true;
    if (!take('[')) return false;
    ws();
    if (take(']')) return true;
    for (;;) {
      ws();
      Command c;
      if (!command(c)) return false;
      if (out.commandCount < MAX_COMMANDS) out.commands[out.commandCount++] = c;
      ws();
      if (take(',')) continue;
      if (take(']')) return true;
      return false;
    }
  }
  bool command(Command& c) {
    memset(&c, 0, sizeof c);
    c.action = Action::Unknown;
    if (!take('{')) return false;
    ws();
    if (take('}')) return true;
    for (;;) {
      char key[24];
      ws();
      if (!str(key, sizeof key)) return false;
      ws();
      if (!take(':')) return false;
      ws();
      bool ok = true;
      double d = 0;
      if (!strcmp(key, "id")) { ok = number(d); c.id = (long)d; }
      else if (!strcmp(key, "channel")) { ok = number(d); c.channel = (int)d; }
      else if (!strcmp(key, "duration_s")) { ok = word("null") || number(d); c.durationS = (long)d; }
      else if (!strcmp(key, "action")) {
        char a[12];
        ok = str(a, sizeof a);
        c.action = !strcmp(a, "start") ? Action::Start : !strcmp(a, "stop") ? Action::Stop : Action::Unknown;
      } else ok = skip();
      if (!ok) return false;
      ws();
      if (take(',')) continue;
      if (take('}')) return true;
      return false;
    }
  }
  // any value (object, array, string, number, true/false/null)
  bool skip() {
    ws();
    if (p_ >= end_) return false;
    char c = *p_;
    if (c == '"') return str(nullptr, 0);
    if (c == '{' || c == '[') {
      if (++depth_ > 16) return false;
      char close = c == '{' ? '}' : ']';
      p_++;
      ws();
      if (take(close)) { depth_--; return true; }
      for (;;) {
        ws();
        if (c == '{') {
          if (!str(nullptr, 0)) return false;
          ws();
          if (!take(':')) return false;
        }
        if (!skip()) return false;
        ws();
        if (take(',')) continue;
        if (take(close)) { depth_--; return true; }
        return false;
      }
    }
    if (word("true") || word("false") || word("null")) return true;
    double d;
    return number(d);
  }

  const char* p_;
  const char* end_;
  int depth_;
};

inline bool parseSyncReply(const char* json, size_t len, SyncReply& out) {
  Reader r(json, len);
  return r.reply(out);
}

// ------------------------------------------------------------------ pump rules
// relay(channel 1-3, on) switches one relay; the controller never switches two on together.
typedef void (*RelayFn)(int channel, bool on);

enum class Refusal { None, Duplicate, BadChannel, BadDuration, Busy, NoLevel, TankCritical };

inline const char* refusalText(Refusal r) {
  switch (r) {
    case Refusal::None: return "ok";
    case Refusal::Duplicate: return "already handled";
    case Refusal::BadChannel: return "channel is not 1-3";
    case Refusal::BadDuration: return "run time is 0";
    case Refusal::Busy: return "another pump is running (one at a time)";
    case Refusal::NoLevel: return "tank level cannot be read (no echo)";
    case Refusal::TankCritical: return "tank level is critically low";
  }
  return "?";
}

enum class EndReason { None, TimeUp, StopCommand, TankLow };

class PumpController {
 public:
  void begin(RelayFn relay) {
    relay_ = relay;
    running_ = false;
    channel_ = 0;
    commandId_ = 0;
    startMs_ = durationMs_ = 0;
    lowChecks_ = 0;
    maxRunS_ = DEFAULT_MAX_RUN_S;
    memset(&tank_, 0, sizeof tank_);
    resultCount_ = 0;
    seenCount_ = seenNext_ = 0;
    lastEnd_ = EndReason::None;
    if (relay_) for (int c = 1; c <= CHANNELS; c++) relay_(c, false);
  }

  void setMaxRunS(long s) {
    if (s >= 1) maxRunS_ = s < HARD_MAX_RUN_S ? s : HARD_MAX_RUN_S;
  }
  long maxRunS() const { return maxRunS_; }
  void setTank(const TankLimits& t) { tank_ = t; }
  const TankLimits& tank() const { return tank_; }

  // A start command. distance = a fresh ultrasonic reading. A refused start is reported as failed (0 s).
  Refusal start(const Command& c, bool hasDistance, float distanceCm, uint32_t nowMs) {
    if (seen(c.id)) return Refusal::Duplicate;
    remember(c.id);
    Refusal why = Refusal::None;
    float pct = 0;
    if (c.channel < 1 || c.channel > CHANNELS) why = Refusal::BadChannel;
    else if (c.durationS <= 0) why = Refusal::BadDuration;
    else if (running_) why = Refusal::Busy;
    else if (!hasDistance) why = Refusal::NoLevel;
    else if (levelPct(tank_, distanceCm, pct) && pct <= tank_.criticalPct) why = Refusal::TankCritical;
    if (why != Refusal::None) {
      addResult(c.id, RunStatus::Failed, 0);
      return why;
    }
    long s = c.durationS < maxRunS_ ? c.durationS : maxRunS_;
    running_ = true;
    channel_ = c.channel;
    commandId_ = c.id;
    startMs_ = nowMs;
    durationMs_ = (uint32_t)s * 1000UL;
    lowChecks_ = 0;
    lastEnd_ = EndReason::None;
    if (relay_) relay_(channel_, true);
    return Refusal::None;
  }

  // A stop command for a channel: true if it stopped the running pump.
  bool stop(int channel, uint32_t nowMs) {
    if (!running_ || channel != channel_) return false;
    finish(RunStatus::Stopped, nowMs, EndReason::StopCommand);
    return true;
  }

  // Call often: true when the run time is up and the pump was switched off now.
  bool tick(uint32_t nowMs) {
    if (running_ && nowMs - startMs_ >= durationMs_) {
      finish(RunStatus::Done, nowMs, EndReason::TimeUp);
      return true;
    }
    return false;
  }

  // The hardware timer already switched the relay off at the end of the run.
  bool timeUp(uint32_t nowMs) {
    if (!running_) return false;
    finish(RunStatus::Done, nowMs, EndReason::TimeUp);
    return true;
  }

  // A new ultrasonic reading during a run: true if the pump was stopped because the tank is critically low.
  bool levelUpdate(bool hasDistance, float distanceCm, uint32_t nowMs) {
    float pct;
    if (!running_ || !hasDistance || !levelPct(tank_, distanceCm, pct)) return false;
    if (pct > tank_.criticalPct) { lowChecks_ = 0; return false; }
    if (++lowChecks_ < LOW_LEVEL_CHECKS_TO_STOP) return false;
    finish(RunStatus::Stopped, nowMs, EndReason::TankLow);
    return true;
  }

  // After an unexpected restart: a run the program was in the middle of, or results not yet reported.
  void restore(long commandId, RunStatus status, long runS) {
    if (commandId <= 0 || seen(commandId)) return;
    remember(commandId);
    addResult(commandId, status, runS);
  }

  bool running() const { return running_; }
  int channel() const { return running_ ? channel_ : 0; }
  long commandId() const { return running_ ? commandId_ : 0; }
  uint32_t durationMs() const { return running_ ? durationMs_ : 0; }
  uint32_t elapsedMs(uint32_t nowMs) const { return running_ ? nowMs - startMs_ : 0; }
  EndReason lastEnd() const { return lastEnd_; }

  const RunResult* results() const { return results_; }
  int resultCount() const { return resultCount_; }
  // The first n results were reported (the backend replied): forget them.
  void dropReported(int n) {
    if (n <= 0) return;
    if (n > resultCount_) n = resultCount_;
    memmove(results_, results_ + n, (resultCount_ - n) * sizeof(RunResult));
    resultCount_ -= n;
  }

 private:
  void finish(RunStatus st, uint32_t nowMs, EndReason why) {
    if (relay_) relay_(channel_, false);
    uint32_t elapsed = nowMs - startMs_;
    if (elapsed > durationMs_) elapsed = durationMs_;
    long runS = st == RunStatus::Done ? (long)(durationMs_ / 1000UL) : (long)((elapsed + 500UL) / 1000UL);
    addResult(commandId_, st, runS);
    running_ = false;
    lastEnd_ = why;
  }
  void addResult(long id, RunStatus st, long runS) {
    if (resultCount_ == MAX_RESULTS) dropReported(1);   // keep the newest; the backend times out the oldest
    results_[resultCount_++] = RunResult{id, st, runS};
  }
  bool seen(long id) const {
    for (int i = 0; i < seenCount_; i++) if (seen_[i] == id) return true;
    return false;
  }
  void remember(long id) {
    seen_[seenNext_] = id;
    seenNext_ = (seenNext_ + 1) % 16;
    if (seenCount_ < 16) seenCount_++;
  }

  RelayFn relay_ = nullptr;
  bool running_ = false;
  int channel_ = 0;
  long commandId_ = 0;
  uint32_t startMs_ = 0, durationMs_ = 0;
  int lowChecks_ = 0;
  long maxRunS_ = DEFAULT_MAX_RUN_S;
  TankLimits tank_ = {};
  RunResult results_[MAX_RESULTS] = {};
  int resultCount_ = 0;
  long seen_[16] = {};
  int seenCount_ = 0, seenNext_ = 0;
  EndReason lastEnd_ = EndReason::None;
};

}  // namespace fyp
