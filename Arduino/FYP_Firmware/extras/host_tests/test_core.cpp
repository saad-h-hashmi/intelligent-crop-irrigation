// test_core.cpp - unit tests for src/fyp_core.h and src/rtc_state.h, run on a PC:
//   g++ -std=gnu++17 -Wall -Wextra -I.. test_core.cpp -o test_core && ./test_core
#include <stdio.h>
#include <string.h>

#include <string>

#include "../../src/fyp_core.h"
#include "../../src/rtc_state.h"

using namespace fyp;

static int failures = 0, checks = 0;
#define CHECK(cond)                                                     \
  do {                                                                  \
    checks++;                                                           \
    if (!(cond)) {                                                      \
      failures++;                                                       \
      printf("FAIL %s:%d  %s\n", __FILE__, __LINE__, #cond);            \
    }                                                                   \
  } while (0)

// a relay board that remembers which relays are on
static bool relayOn[4];
static int maxOnTogether = 0;
static void relay(int ch, bool on) {
  relayOn[ch] = on;
  int n = relayOn[1] + relayOn[2] + relayOn[3];
  if (n > maxOnTogether) maxOnTogether = n;
}

static Command start(long id, int ch, long s) { return Command{id, ch, Action::Start, s}; }
static TankLimits tank30to5() { return TankLimits{true, 30.0f, 5.0f, 10.0f}; }

static void testUpload() {
  char buf[600];
  Readings r;
  clearReadings(r);
  r.hasTemp = true; r.temperatureC = 21.46f;
  r.hasHum = true; r.humidityPct = 55.0f;
  r.hasDistance = true; r.distanceCm = 12.34f;
  r.hasLux = true; r.lux = 38.0f;
  for (int i = 0; i < 3; i++) { r.hasSoil[i] = true; r.soilRaw[i] = 2875 + i; }
  RunResult res[2] = {{12, RunStatus::Done, 45}, {13, RunStatus::Stopped, 7}};
  size_t n = buildSyncBody(buf, sizeof buf, 7, r, res, 2);
  CHECK(n == strlen(buf));
  CHECK(!strcmp(buf,
      "{\"seq\":7,\"temperature_c\":21.5,\"humidity_pct\":55.0,\"distance_cm\":12.3,\"light_lux\":38.0,"
      "\"soil\":[{\"channel\":1,\"raw\":2875},{\"channel\":2,\"raw\":2876},{\"channel\":3,\"raw\":2877}],"
      "\"results\":[{\"command_id\":12,\"status\":\"done\",\"run_s\":45},{\"command_id\":13,\"status\":\"stopped\",\"run_s\":7}]}"));

  // failed sensors are sent as null, a missing soil channel is left out, no results key when none
  clearReadings(r);
  r.hasSoil[1] = true; r.soilRaw[1] = 4095;
  n = buildSyncBody(buf, sizeof buf, 4294967295UL, r, nullptr, 0);
  CHECK(!strcmp(buf, "{\"seq\":4294967295,\"temperature_c\":null,\"humidity_pct\":null,\"distance_cm\":null,\"light_lux\":null,"
                     "\"soil\":[{\"channel\":2,\"raw\":4095}]}"));
  // NaN never reaches the JSON
  r.hasTemp = true; r.temperatureC = NAN;
  buildSyncBody(buf, sizeof buf, 1, r, nullptr, 0);
  CHECK(strstr(buf, "\"temperature_c\":null") != nullptr);
  // too small a buffer: refused, not cut short
  CHECK(buildSyncBody(buf, 40, 1, r, nullptr, 0) == 0);
}

static void testReply() {
  SyncReply rep;
  const char* full =
      "{\"server_time\":\"2026-12-07T05:23:13+05:00\",\"interval_s\":60,\"max_run_s\":300,"
      "\"tank\":{\"empty_cm\":30.0,\"full_cm\":5.0,\"critical_pct\":10},"
      "\"commands\":[{\"id\":13,\"channel\":1,\"action\":\"start\",\"duration_s\":213},"
      "{\"id\":14,\"channel\":2,\"action\":\"stop\",\"duration_s\":0}]}";
  CHECK(parseSyncReply(full, strlen(full), rep));
  CHECK(rep.intervalS == 60 && rep.maxRunS == 300);
  CHECK(rep.tankGiven && rep.tank.known && rep.tank.emptyCm == 30.0f && rep.tank.fullCm == 5.0f &&
        rep.tank.criticalPct == 10.0f);
  CHECK(rep.commandCount == 2);
  CHECK(rep.commands[0].id == 13 && rep.commands[0].channel == 1 && rep.commands[0].action == Action::Start &&
        rep.commands[0].durationS == 213);
  CHECK(rep.commands[1].action == Action::Stop && rep.commands[1].channel == 2);

  // tank null, no commands, extra keys (nested), spaces and new lines, escapes
  const char* other =
      "{ \"errors\": [\"Unknown command 5 for this device.\", {\"a\": [1, 2, {\"b\": null}]}],\n"
      "  \"server_time\": \"x\\\"y\\u00e9\", \"interval_s\": 30, \"tank\": null, \"commands\": [], \"ok\": true }\n";
  CHECK(parseSyncReply(other, strlen(other), rep));
  CHECK(rep.intervalS == 30 && rep.maxRunS == -1 && rep.tankGiven && !rep.tank.known && rep.commandCount == 0);

  // an older backend without the new keys
  const char* old = "{\"server_time\":\"x\",\"interval_s\":60,\"commands\":[]}";
  CHECK(parseSyncReply(old, strlen(old), rep));
  CHECK(!rep.tankGiven && rep.maxRunS == -1);

  // broken replies are refused
  const char* bad[] = {"", "{", "{\"interval_s\":}", "{\"commands\":[{\"id\":1,]}", "[1,2]", "{\"a\":1}x",
                       "{\"a\":\"unterminated}", "{\"a\":tru}", "{\"a\" 1}"};
  for (const char* b : bad) CHECK(!parseSyncReply(b, strlen(b), rep));

  // more commands than kept: the rest are skipped, the reply is still read
  std::string many = "{\"commands\":[";
  for (int i = 0; i < 9; i++) many += std::string(i ? "," : "") + "{\"id\":" + std::to_string(100 + i) +
                                      ",\"channel\":1,\"action\":\"stop\",\"duration_s\":0}";
  many += "]}";
  CHECK(parseSyncReply(many.c_str(), many.size(), rep));
  CHECK(rep.commandCount == MAX_COMMANDS && rep.commands[MAX_COMMANDS - 1].id == 100 + MAX_COMMANDS - 1);
}

static void testLevel() {
  float pct = -1;
  CHECK(levelPct(tank30to5(), 10.0f, pct) && pct == 80.0f);
  CHECK(levelPct(tank30to5(), 40.0f, pct) && pct == 0.0f);    // below empty -> 0
  CHECK(levelPct(tank30to5(), 2.0f, pct) && pct == 100.0f);   // above full -> 100
  TankLimits unknown = {};
  CHECK(!levelPct(unknown, 10.0f, pct));
  CHECK(!levelPct(tank30to5(), 0.0f, pct));
}

static void testPumpRules() {
  PumpController p;
  memset(relayOn, 0, sizeof relayOn);
  maxOnTogether = 0;
  p.begin(relay);
  p.setTank(tank30to5());

  // a normal run: on for exactly its time, then done
  CHECK(p.start(start(1, 1, 30), true, 10.0f, 1000) == Refusal::None);
  CHECK(relayOn[1] && p.running() && p.channel() == 1 && p.durationMs() == 30000);
  CHECK(!p.tick(30999));
  CHECK(p.tick(31000) && !relayOn[1] && !p.running());
  CHECK(p.resultCount() == 1 && p.results()[0].commandId == 1 && p.results()[0].status == RunStatus::Done &&
        p.results()[0].runS == 30);

  // the same command again is ignored (no second run, no second result)
  CHECK(p.start(start(1, 1, 30), true, 10.0f, 40000) == Refusal::Duplicate && !p.running());
  p.dropReported(1);
  CHECK(p.resultCount() == 0);

  // one pump at a time: a second start while one runs is refused and reported as failed
  CHECK(p.start(start(2, 2, 60), true, 10.0f, 50000) == Refusal::None);
  CHECK(p.start(start(3, 3, 60), true, 10.0f, 51000) == Refusal::Busy);
  CHECK(maxOnTogether == 1 && relayOn[2] && !relayOn[3]);
  CHECK(p.resultCount() == 1 && p.results()[0].commandId == 3 && p.results()[0].status == RunStatus::Failed &&
        p.results()[0].runS == 0);

  // a stop for another channel does nothing; a stop for the running one ends it early
  CHECK(!p.stop(1, 52000) && p.running());
  CHECK(p.stop(2, 62400) && !relayOn[2]);
  CHECK(p.results()[1].commandId == 2 && p.results()[1].status == RunStatus::Stopped && p.results()[1].runS == 12);
  p.dropReported(2);

  // the time limit: the backend's max_run_s, and never above the hard limit
  CHECK(p.start(start(4, 1, 2000), true, 10.0f, 100000) == Refusal::None && p.durationMs() == 300000);
  CHECK(p.timeUp(400000) && p.results()[0].runS == 300);
  p.dropReported(1);
  p.setMaxRunS(5000);
  CHECK(p.maxRunS() == HARD_MAX_RUN_S);
  p.setMaxRunS(0);                                   // nonsense is ignored
  CHECK(p.maxRunS() == HARD_MAX_RUN_S);
  p.setMaxRunS(300);

  // no start without a level reading, or with the tank critically low (27.5 cm = 10 %)
  CHECK(p.start(start(5, 1, 30), false, 0.0f, 500000) == Refusal::NoLevel && !p.running());
  CHECK(p.start(start(6, 1, 30), true, 27.6f, 500000) == Refusal::TankCritical && !p.running());
  CHECK(p.start(start(7, 0, 30), true, 10.0f, 500000) == Refusal::BadChannel);
  CHECK(p.start(start(8, 1, 0), true, 10.0f, 500000) == Refusal::BadDuration);
  CHECK(p.resultCount() == 4 && relayOn[1] == false);
  p.dropReported(4);

  // with the tank not calibrated yet, a valid reading is enough
  p.setTank(TankLimits{});
  CHECK(p.start(start(9, 1, 10), true, 134.0f, 600000) == Refusal::None);
  CHECK(!p.levelUpdate(true, 200.0f, 601000));      // no limits -> no stop
  CHECK(p.tick(610000));
  p.dropReported(1);
  p.setTank(tank30to5());

  // dry-run protection: stopped after 3 critical readings in a row; a good or missing reading resets/waits
  CHECK(p.start(start(10, 3, 200), true, 26.0f, 700000) == Refusal::None);
  CHECK(!p.levelUpdate(true, 27.8f, 702000));
  CHECK(!p.levelUpdate(true, 27.9f, 704000));
  CHECK(!p.levelUpdate(true, 20.0f, 706000));       // back above: count starts again
  CHECK(!p.levelUpdate(true, 27.8f, 708000));
  CHECK(!p.levelUpdate(false, 0.0f, 710000));       // no echo during the run: ignored
  CHECK(!p.levelUpdate(true, 27.9f, 712000));
  CHECK(p.levelUpdate(true, 28.0f, 714000) && !relayOn[3]);
  CHECK(p.lastEnd() == EndReason::TankLow && p.results()[0].status == RunStatus::Stopped &&
        p.results()[0].runS == 14);
  p.dropReported(1);

  // results queue: the newest 8 are kept
  for (long id = 20; id < 30; id++) p.start(start(id, 9, 10), true, 10.0f, 800000);   // all refused (channel 9)
  CHECK(p.resultCount() == MAX_RESULTS && p.results()[0].commandId == 22 && p.results()[7].commandId == 29);
  p.dropReported(100);
  CHECK(p.resultCount() == 0);

  // millis() wraps after 49 days: a run across the wrap still lasts its time
  uint32_t nearWrap = 0xFFFFFFFFUL - 5000;
  CHECK(p.start(start(40, 2, 20), true, 10.0f, nearWrap) == Refusal::None);
  CHECK(!p.tick(nearWrap + 19999));
  CHECK(p.tick(nearWrap + 20000) && p.results()[0].runS == 20);
  p.dropReported(1);
  CHECK(maxOnTogether == 1);
}

static void testRestartMemory() {
  PumpController p;
  p.begin(relay);
  p.setTank(tank30to5());
  // one result waiting and a run in progress for 42 s
  p.start(start(50, 1, 10), true, 10.0f, 0);
  p.tick(10000);
  p.start(start(51, 2, 120), true, 10.0f, 20000);
  RtcState s;
  rtcCapture(s, p, 62000, 1234);
  CHECK(rtcValid(s) && s.runningId == 51 && s.runningElapsedS == 42 && s.resultCount == 1);
  CHECK(rtcUploadSeq(s) == 1234);   // the upload numbering carries on after the restart

  // after the restart: the waiting result and the cut-short run (as failed, 42 s) are reported
  PumpController q;
  q.begin(relay);
  CHECK(rtcRestore(s, q));
  CHECK(q.resultCount() == 2);
  CHECK(q.results()[0].commandId == 50 && q.results()[0].status == RunStatus::Done && q.results()[0].runS == 10);
  CHECK(q.results()[1].commandId == 51 && q.results()[1].status == RunStatus::Failed && q.results()[1].runS == 42);
  CHECK(!q.running());
  // the backend may still send command 51 in a late reply: it is not run again
  CHECK(q.start(start(51, 2, 120), true, 10.0f, 1000) == Refusal::Duplicate);

  // a damaged memory (power cut, random contents) is ignored
  s.runningElapsedS = 999;
  CHECK(!rtcValid(s));
  PumpController r;
  r.begin(relay);
  CHECK(!rtcRestore(s, r) && r.resultCount() == 0);
  CHECK(rtcUploadSeq(s) == 0);      // and the numbering starts again from 1
  RtcState junk;
  memset(&junk, 0xA5, sizeof junk);
  CHECK(!rtcValid(junk));
}

int main() {
  testUpload();
  testReply();
  testLevel();
  testPumpRules();
  testRestartMemory();
  printf("%d checks, %d failed\n", checks, failures);
  return failures ? 1 : 0;
}
