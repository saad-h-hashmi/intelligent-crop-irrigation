// Demo backend: answers the same API calls as Django, in the browser, with SAMPLE data.
// It follows the same rules as the real decision engine closely enough to show every feature
// (rain postponement, watering, low tank, fertilizer reminders), but nothing here is a measurement.
import CROPS from './crops.json'
import { demoAnswer } from './assistant.js'

const MIN = 60e3
const H = 60 * MIN
const D = 24 * H
const SETTINGS = {
  significant_rain_mm: 10,
  rain_forecast_hours: 24,
  postpone_hours: 24,
  max_pump_run_s: 300,
  reading_interval_s: 60,
  sensor_stale_after_s: 180,
  device_offline_after_s: 300,
  command_timeout_s: 120,
  default_soil_raw_dry: 3960,
  default_soil_raw_wet: 1500,
  sensor_margin_raw: 200,
  fertilizer_reminder_days_before: 2,
  notification_repeat_hours: 6,
  decision_repeat_min: 60,
  weather_refresh_min: 60,
  settle_after_watering_min: 30,
}
const DRY_PER_HOUR = { 1: 0.42, 2: 0.9, 3: 0.45 } // how fast each demo pot dries (moisture % per hour)

let S = null

// ------------------------------------------------------------------ helpers
const pad = (n) => String(n).padStart(2, '0')
const iso = (t) => (t === null || t === undefined ? null : new Date(t).toISOString())
const dateOnly = (t) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
const parseDate = (s) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d).getTime()
}
const daysBetween = (fromDateStr, t) => {
  const a = parseDate(fromDateStr)
  const b = new Date(t)
  const bDay = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime()
  return Math.round((bDay - a) / D)
}
const round = (v, n = 1) => (v === null || v === undefined ? null : Math.round(v * 10 ** n) / 10 ** n)
const clone = (v) => JSON.parse(JSON.stringify(v))
const noise = (seed, amp) => Math.sin(seed * 12.9898) * 43758.5453 % 1 * amp
const nextId = () => ++S.seq

class DemoError extends Error {
  constructor(status, data) {
    super(data?.detail || `HTTP ${status}`)
    this.status = status
    this.data = data
  }
}

function cropOf(field) {
  return CROPS.find((c) => c.id === field.crop)
}
function stageOf(field, t) {
  const day = daysBetween(field.planting_date, t)
  return cropOf(field).stages.find((s) => s.start_day <= day && day <= s.end_day) || null
}
function ruleOf(field, t) {
  return stageOf(field, t)?.irrigation_rule || null
}
function litresFor(field, t) {
  const rule = ruleOf(field, t)
  return rule ? round(rule.water_mm * field.area_m2, 2) : null
}
function pumpSeconds(litres, flow) {
  if (!litres || !flow) return null
  return Math.ceil((litres * 1000) / flow)
}

// weather shape: Lahore in December (dry, cool), with one rain spell tomorrow
function airTemp(t) {
  const h = new Date(t).getHours() + new Date(t).getMinutes() / 60
  return 14.5 + 6.5 * Math.cos((2 * Math.PI * (h - 14)) / 24)
}
function airHumidity(t) {
  const h = new Date(t).getHours()
  return 62 - 18 * Math.cos((2 * Math.PI * (h - 14)) / 24)
}
function indoorLux(t) {
  const d = new Date(t)
  const h = d.getHours() + d.getMinutes() / 60
  if (h >= 6.8 && h <= 17.6) return Math.sin(((h - 6.8) / 10.8) * Math.PI) * 620 + 20
  if (h > 17.6 && h < 23) return 24 // room light in the evening
  return 0
}

// ------------------------------------------------------------------ initial sample data
function init() {
  const t0 = Date.now()
  S = {
    seq: 5000,
    t0,
    lastTick: t0,
    lastSync: t0,
    user: {
      id: 1, username: 'demo', email: '', first_name: 'Demo', last_name: 'Farmer', is_staff: false,
      phone: '', location_name: 'Lahore, Punjab', latitude: 31.5204, longitude: 74.3587,
    },
    device: {
      id: 1, name: 'ESP32 prototype', api_key: 'demo-key-not-a-real-key', last_seen_at: iso(t0),
      reservoir_empty_cm: 30, reservoir_full_cm: 5, reservoir_capacity_l: 20, low_level_pct: 25, critical_level_pct: 10,
      created_at: iso(t0 - 32 * D),
    },
    fields: [
      { id: 1, name: 'Field 1 - Wheat', crop: 1, planting_date: dateOnly(t0 - 30 * D), area_m2: 0.05, soil_type: 'loam', soil_fertility: 'medium', device: 1, channel: 1, soil_raw_dry: 3960, soil_raw_wet: 1500, pump_flow_ml_s: 17.4, is_active: true, created_at: iso(t0 - 31 * D) },
      { id: 2, name: 'Field 2 - Rice', crop: 2, planting_date: dateOnly(t0 - 40 * D), area_m2: 0.05, soil_type: 'clay_loam', soil_fertility: 'medium', device: 1, channel: 2, soil_raw_dry: 3960, soil_raw_wet: 1500, pump_flow_ml_s: 16.9, is_active: true, created_at: iso(t0 - 31 * D) },
      { id: 3, name: 'Field 3 - Sugarcane', crop: 4, planting_date: dateOnly(t0 - 80 * D), area_m2: 0.05, soil_type: 'loam', soil_fertility: 'high', device: 1, channel: 3, soil_raw_dry: 3960, soil_raw_wet: 1500, pump_flow_ml_s: 17.8, is_active: true, created_at: iso(t0 - 31 * D) },
    ],
    schedule: {},
    moisture: {},
    tankPct: 49,
    commands: [],
    events: [],
    decisions: [],
    notifications: [],
    fertApps: [],
    soilHistory: { 1: [], 2: [], 3: [] },
    deviceHistory: [],
    forecast: [],
    lastFetched: t0 - 25 * MIN,
    uploads: { since: t0 - 24 * H, base: 1434, missed: 6, restarts: 1 },
  }
  buildHistory(t0)
  buildWeather(t0)
  buildFertilizer(t0)
}

function field(id) {
  const f = S.fields.find((x) => x.id === Number(id))
  if (!f) throw new DemoError(404, { detail: 'Not found.' })
  return f
}

function addDecision(f, t, outcome, trigger, params, litres = null, reason = '') {
  const stage = stageOf(f, t)
  const d = {
    id: nextId(), field: f.id, field_name: f.name, decided_at: iso(t), trigger_type: trigger,
    growth_stage: stage?.id ?? null, growth_stage_name: stage?.name ?? null,
    moisture_pct: params.moisture_pct ?? null, reservoir_level_pct: params.reservoir_pct ?? null,
    forecast_rain_mm: params.rain_mm ?? null, outcome, reason, params, water_planned_l: litres,
  }
  S.decisions.unshift(d)
  return d
}

function addNotification(t, type, severity, message, params, fieldObj = null, isRead = false) {
  S.notifications.unshift({
    id: nextId(), type, severity, message, params, field: fieldObj?.id ?? null, field_name: fieldObj?.name ?? null,
    created_at: iso(t), is_read: isRead,
  })
}

function ruleParams(f, t, moisture) {
  const stage = stageOf(f, t)
  const rule = stage?.irrigation_rule
  return {
    stage: stage?.name, day: daysBetween(f.planting_date, t), trigger_pct: rule?.moisture_trigger_pct,
    min_pct: rule?.moisture_min_pct, target_pct: rule?.moisture_target_pct, interval_days: rule?.interval_days,
    moisture_pct: round(moisture, 1), reservoir_pct: null, rain_mm: null,
  }
}

function addPastIrrigation(f, t, { kind, trigger, source = 'auto', litres, moistureBefore, tankBefore, read = true }) {
  const seconds = Math.min(pumpSeconds(litres, f.pump_flow_ml_s), SETTINGS.max_pump_run_s)
  const realLitres = round((seconds * f.pump_flow_ml_s) / 1000, 2)
  const params =
    source === 'manual'
      ? { kind: 'manual', user: 'demo', seconds, litres: realLitres, moisture_pct: round(moistureBefore, 1), reservoir_pct: round(tankBefore, 0) }
      : { ...ruleParams(f, t, moistureBefore), kind, reservoir_pct: round(tankBefore, 0), rain_mm: 0, litres: realLitres, seconds, capped: false, cap_s: 300, water_mm: ruleOf(f, t)?.water_mm, area_m2: f.area_m2 }
  const d = addDecision(f, t, 'irrigate', trigger || (source === 'manual' ? 'manual' : 'low_moisture'), params, realLitres)
  const cmd = {
    id: nextId(), field: f.id, field_name: f.name, decision: d.id, requested_by: source === 'manual' ? 1 : null,
    requested_by_username: source === 'manual' ? 'demo' : null, source, action: 'start', duration_s: seconds,
    status: 'done', created_at: iso(t), sent_at: iso(t + 4000), completed_at: iso(t + 4000 + seconds * 1000),
  }
  S.commands.unshift(cmd)
  S.events.unshift({
    id: nextId(), field: f.id, field_name: f.name, command: cmd.id, source, started_at: cmd.sent_at,
    ended_at: cmd.completed_at, duration_s: seconds, water_l: realLitres, result: 'completed',
  })
  addNotification(t + 4000 + seconds * 1000, 'irrigation_event', 'info',
    `${f.name} irrigated: ${realLitres} L in ${seconds} s (${source === 'manual' ? 'manual' : 'automatic'}).`,
    { kind: 'completed', field: f.name, litres: realLitres, seconds, source }, f, read)
  return realLitres
}

// Moisture and tank history for the last 7 days, built from the past waterings.
function buildHistory(t0) {
  const [f1, f2, f3] = S.fields
  // anchor points (time, moisture %) for each pot; waterings make the jumps
  const anchors = {
    1: [[-7 * D, 69], [-6.4 * D, 64], [-6.4 * D + 6 * MIN, 71], [-5 * D, 54.6], [-5 * D + 6 * MIN, 87], [-2.1 * D, 44.6], [-2.1 * D + 6 * MIN, 85.5], [0, 58.4]],
    2: [[-7 * D, 88], [-6.2 * D, 80.1], [-6.2 * D + 5 * MIN, 95], [-4.4 * D, 79.8], [-4.4 * D + 5 * MIN, 94.5], [-3.5 * D, 86], [-2.6 * D, 79.9], [-2.6 * D + 5 * MIN, 95.2], [-0.9 * D, 79.7], [-0.9 * D + 5 * MIN, 95], [0, 76.2]],
    3: [[-7 * D, 52], [-4.8 * D, 34.4], [-4.8 * D + 7 * MIN, 72], [-6 * H, 26.1], [-70e3, 24.6], [0, 24.6]],
  }
  const STEP = 20 * MIN
  const tankAnchors = [[-7 * D, 80], [-6.4 * D, 80], [-6.2 * D, 76.3], [-5 * D, 63.8], [-4.8 * D, 42.5], [-4.4 * D, 30], [-3 * D, 30], [-3 * D + 10 * MIN, 95], [-2.6 * D, 82.5], [-2.1 * D, 61.3], [-0.9 * D, 48.8], [0, 48.8]]
  const interp = (pts, rel) => {
    for (let i = 1; i < pts.length; i++) {
      if (rel <= pts[i][0]) {
        const [ta, va] = pts[i - 1]
        const [tb, vb] = pts[i]
        return tb === ta ? vb : va + ((vb - va) * (rel - ta)) / (tb - ta)
      }
    }
    return pts[pts.length - 1][1]
  }
  for (let rel = -7 * D; rel <= 0; rel += STEP) {
    const t = t0 + rel
    const soil = {}
    for (const id of [1, 2, 3]) {
      let m = interp(anchors[id], rel) + noise(rel / STEP + id, 0.6) - 0.3
      // a fault on field 2's sensor 3.5 days ago: the reading stuck at 4095 for 40 minutes
      const fault = id === 2 && rel > -3.5 * D && rel < -3.5 * D + 40 * MIN
      const raw = fault ? 4095 : Math.round(3960 - (m / 100) * 2460)
      S.soilHistory[id].push({ time: iso(t), moisture_pct: fault ? null : round(m, 1), raw, is_valid: !fault })
      soil[id] = raw
    }
    const level = interp(tankAnchors, rel)
    S.deviceHistory.push({
      time: iso(t), temperature_c: round(airTemp(t) + noise(rel / STEP, 0.8), 1), humidity_pct: round(airHumidity(t) + noise(rel / STEP + 7, 2), 1),
      light_lux: round(indoorLux(t) + Math.abs(noise(rel / STEP + 3, 6)), 0), reservoir_distance_cm: round(30 - (level / 100) * 25, 1),
      reservoir_level_pct: round(level, 1), soil,
    })
  }
  S.moisture = { 1: 58.4, 2: 76.2, 3: 24.6 }
  S.tankPct = 48.8

  // past waterings (oldest first, so lists end up newest first)
  addPastIrrigation(f1, t0 - 6.4 * D, { source: 'manual', litres: 1.5, moistureBefore: 64, tankBefore: 80 })
  addPastIrrigation(f2, t0 - 6.2 * D, { kind: 'below_trigger', trigger: 'low_moisture', litres: 2.5, moistureBefore: 80.1, tankBefore: 80 })
  addPastIrrigation(f1, t0 - 5 * D, { kind: 'schedule_due', trigger: 'schedule', litres: 4.25, moistureBefore: 54.6, tankBefore: 76 })
  addPastIrrigation(f3, t0 - 4.8 * D, { kind: 'below_trigger', trigger: 'low_moisture', litres: 6.05, moistureBefore: 34.4, tankBefore: 63.8 })
  addPastIrrigation(f2, t0 - 4.4 * D, { kind: 'below_trigger', trigger: 'low_moisture', litres: 2.5, moistureBefore: 79.8, tankBefore: 42.5 })
  addNotification(t0 - 4.4 * D + 6 * MIN, 'reservoir_low', 'warning', 'Reservoir of ESP32 prototype is low (18%).', { device: 'ESP32 prototype', level_pct: 18 }, null, true)
  const faultT = t0 - 3.5 * D
  addDecision(f2, faultT, 'farmer_check', 'low_moisture', { ...ruleParams(f2, faultT, null), kind: 'sensor_problem', problem: { code: 'adc_limit', raw: 4095 } }, null)
  addNotification(faultT, 'sensor_fault', 'warning', 'Field 2 - Rice: soil sensor raw value 4095 is at the ADC limit (sensor disconnected or shorted?).',
    { kind: 'sensor', field: f2.name, paused: true, problem: { code: 'adc_limit', raw: 4095 } }, f2, true)
  addPastIrrigation(f2, t0 - 2.6 * D, { kind: 'below_trigger', trigger: 'low_moisture', litres: 2.5, moistureBefore: 79.9, tankBefore: 95 })
  addPastIrrigation(f1, t0 - 2.1 * D, { kind: 'below_trigger', trigger: 'low_moisture', litres: 4.25, moistureBefore: 44.6, tankBefore: 82.5 })
  addPastIrrigation(f2, t0 - 0.9 * D, { kind: 'below_trigger', trigger: 'low_moisture', litres: 2.5, moistureBefore: 79.7, tankBefore: 61.3, read: false })

  // field 3: on hold for rain 6 h ago, then the soil fell below its minimum, so it is being watered now
  const holdT = t0 - 6 * H
  addDecision(f3, holdT, 'postpone', 'low_moisture', {
    ...ruleParams(f3, holdT, 26.1), kind: 'rain_expected', reservoir_pct: 49, rain_mm: 12.4, significant_mm: 10,
    rain_hours: 24, postpone_hours: 24, recheck_at: iso(holdT + 24 * H),
  })
  addNotification(holdT, 'irrigation_postponed', 'info', 'Irrigation of Field 3 - Sugarcane postponed for 24 h: 12.4 mm of rain forecast.',
    { field: f3.name, hours: 24, rain_mm: 12.4, until: iso(holdT + 24 * H) }, f3, true)
  const nowT = t0 - 70e3
  const secs = SETTINGS.max_pump_run_s
  const litres3 = round((secs * f3.pump_flow_ml_s) / 1000, 2)
  const d3 = addDecision(f3, nowT, 'irrigate', 'low_moisture', {
    ...ruleParams(f3, nowT, 24.6), kind: 'below_min_while_waiting', reservoir_pct: 49, rain_mm: 12.4, litres: litres3,
    seconds: secs, capped: true, cap_s: 300, water_mm: ruleOf(f3, nowT)?.water_mm, area_m2: f3.area_m2,
  }, litres3)
  S.commands.unshift({
    id: nextId(), field: 3, field_name: f3.name, decision: d3.id, requested_by: null, requested_by_username: null,
    source: 'auto', action: 'start', duration_s: secs, status: 'sent', created_at: iso(nowT), sent_at: iso(nowT + 4000), completed_at: null,
    _startMoisture: 24.6,
  })

  // field 2: below its trigger, but 12.4 mm of rain is expected, so it waits
  const hold2 = t0 - 2 * H
  addDecision(f2, hold2, 'postpone', 'low_moisture', {
    ...ruleParams(f2, hold2, 77.9), kind: 'rain_expected', reservoir_pct: 49, rain_mm: 12.4, significant_mm: 10,
    rain_hours: 24, postpone_hours: 24, recheck_at: iso(hold2 + 24 * H),
  })
  addNotification(hold2, 'irrigation_postponed', 'info', 'Irrigation of Field 2 - Rice postponed for 24 h: 12.4 mm of rain forecast.',
    { field: f2.name, hours: 24, rain_mm: 12.4, until: iso(hold2 + 24 * H) }, f2, false)

  S.schedule = {
    1: { next_due_at: iso(t0 - 5 * D + 35 * D), postponed_until: null },
    2: { next_due_at: null, postponed_until: iso(hold2 + 24 * H) },
    3: { next_due_at: iso(t0 + 2 * D), postponed_until: null },
  }
  S.decisions.sort((a, b) => new Date(b.decided_at) - new Date(a.decided_at))
  S.notifications.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  S.events.sort((a, b) => new Date(b.started_at) - new Date(a.started_at))
  S.commands.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
}

function buildWeather(t0) {
  const start = new Date(t0)
  start.setMinutes(0, 0, 0)
  const rain = { 14: 0.6, 15: 1.8, 16: 3.2, 17: 3.4, 18: 2.1, 19: 1.3 }
  S.forecast = []
  for (let h = 0; h < 48; h++) {
    const t = start.getTime() + h * H
    const r = rain[h] ?? 0
    S.forecast.push({
      kind: 'forecast', valid_for: iso(t), temperature_c: round(airTemp(t) - (r ? 2 : 0), 1),
      humidity_pct: round(airHumidity(t) + (r ? 22 : 0), 0), rain_mm: r,
      rain_probability_pct: r ? 55 + Math.round(r * 7) : Math.max(0, Math.round(8 + noise(h, 10))),
      fetched_at: iso(S.lastFetched), source: 'demo (sample data)',
    })
  }
}

function rulesFor(f) {
  const crop = cropOf(f)
  return crop.stages.flatMap((st) =>
    (st.fertilizer_rules || [])
      .filter((r) => r.soil_fertility === 'any' || r.soil_fertility === f.soil_fertility)
      .map((r) => ({ ...r, stage: st.name })),
  )
}

function buildFertilizer(t0) {
  for (const f of S.fields) {
    for (const r of rulesFor(f)) {
      const due = parseDate(f.planting_date) + r.apply_on_day * D
      if (due > t0 + 2 * D) continue
      const kg = (r.rate_kg_per_ha * f.area_m2) / 10000
      const ageDays = (t0 - due) / D
      const status = ageDays > 6 ? 'applied' : 'due'
      S.fertApps.push({
        id: nextId(), field: f.id, field_name: f.name, fertilizer_rule: r.id, fertilizer_name: r.fertilizer_name, stage: r.stage,
        instructions: r.instructions, due_date: dateOnly(due), recommended_kg: round(kg, 4), recommended_g: round(kg * 1000, 1), status,
        applied_date: status === 'applied' ? dateOnly(due + D) : null, applied_kg: status === 'applied' ? round(kg, 4) : null,
        confirmed_by: status === 'applied' ? 1 : null, notes: '',
      })
    }
    const due = S.fertApps.filter((a) => a.field === f.id && a.status === 'due')
    if (due.length) {
      addNotification(t0 - 1.2 * D, 'fertilizer_due', 'info', `Fertilizer due for ${f.name}.`,
        { field: f.name, doses: due.map((a) => ({ name: a.fertilizer_name, grams: a.recommended_g, date: a.due_date })) }, f, false)
    }
  }
  S.notifications.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
}

// ------------------------------------------------------------------ the live simulation
function tankLitres() {
  return round((S.tankPct / 100) * S.device.reservoir_capacity_l, 2)
}

function advance(now) {
  // pump commands: pending -> sent (one at a time) -> done
  for (const c of [...S.commands].reverse()) {
    if (c.action !== 'start') continue
    if (c.status === 'pending' && !S.commands.some((x) => x.status === 'sent' && x.action === 'start')) {
      if (now - new Date(c.created_at).getTime() >= 3000) {
        c.status = 'sent'
        c.sent_at = iso(now)
        c._startMoisture = S.moisture[c.field]
        c._startTank = S.tankPct
      }
    }
    if (c.status === 'sent') {
      const f = field(c.field)
      const started = new Date(c.sent_at).getTime()
      const frac = Math.min(1, (now - started) / (c.duration_s * 1000))
      const litres = (c.duration_s * f.pump_flow_ml_s) / 1000
      S.moisture[c.field] = Math.min(96, (c._startMoisture ?? S.moisture[c.field]) + 58 * frac)
      if (c._startTank === undefined) c._startTank = S.tankPct
      S.tankPct = Math.max(0, c._startTank - ((litres * frac) / S.device.reservoir_capacity_l) * 100)
      const target = ruleOf(f, now)?.moisture_target_pct
      if (frac >= 1) finishCommand(c, now, 'done', c.duration_s)
      else if (c.source === 'auto' && target && S.moisture[c.field] >= target)
        finishCommand(c, now, 'stopped', Math.round((now - started) / 1000), 'target_reached')
    }
  }
  // soil dries between waterings
  const hours = (now - S.lastTick) / H
  for (const f of S.fields) {
    const running = S.commands.some((c) => c.field === f.id && c.status === 'sent')
    if (!running) S.moisture[f.id] = Math.max(3, S.moisture[f.id] - DRY_PER_HOUR[f.id] * hours)
  }
  S.lastTick = now
  // the "ESP32" sends a reading every 60 s
  while (now - S.lastSync >= 60e3) {
    S.lastSync += 60e3
    syncReading(S.lastSync)
  }
  S.device.last_seen_at = iso(S.lastSync)
}

function finishCommand(c, now, status, runS, stopReason = '') {
  const f = field(c.field)
  c.status = status === 'failed' ? 'failed' : 'done'
  c.completed_at = iso(now)
  const litres = round((runS * f.pump_flow_ml_s) / 1000, 2)
  const result = status === 'stopped' ? 'stopped' : status === 'failed' ? 'failed' : 'completed'
  const stop_reason = result === 'stopped' ? stopReason : ''
  S.events.unshift({ id: nextId(), field: f.id, field_name: f.name, command: c.id, source: c.source, started_at: c.sent_at, ended_at: iso(now), duration_s: runS, water_l: litres, result, stop_reason })
  const rule = ruleOf(f, now)
  S.schedule[f.id] = { next_due_at: rule?.interval_days ? iso(now + rule.interval_days * D) : null, postponed_until: null }
  const target = stop_reason === 'target_reached' ? ruleOf(f, now)?.moisture_target_pct ?? null : null
  addNotification(now, 'irrigation_event', 'info', `${f.name} irrigated: about ${litres} L in ${runS} s.`, { kind: result, field: f.name, litres, seconds: runS, source: c.source, stop_reason, target_pct: target, moisture_pct: round(S.moisture[f.id], 1) }, f, false)
}

function syncReading(t) {
  const soil = {}
  for (const f of S.fields) {
    const m = S.moisture[f.id]
    const raw = Math.round(3960 - (m / 100) * 2460)
    soil[f.id] = raw
    S.soilHistory[f.id].push({ time: iso(t), moisture_pct: round(m, 1), raw, is_valid: true })
  }
  const prev = S.deviceHistory[S.deviceHistory.length - 1]?.reservoir_level_pct ?? S.tankPct
  S.deviceHistory.push({
    time: iso(t), temperature_c: round(airTemp(t) + noise(t / 6e4, 0.5), 1), humidity_pct: round(airHumidity(t) + noise(t / 6e4 + 3, 1.5), 1),
    light_lux: round(indoorLux(t), 0), reservoir_distance_cm: round(30 - (S.tankPct / 100) * 25, 1), reservoir_level_pct: round(S.tankPct, 1), soil,
  })
  // tank alerts when the level crosses a limit
  if (prev > S.device.low_level_pct && S.tankPct <= S.device.low_level_pct) {
    addNotification(t, 'reservoir_low', 'warning', `Reservoir of ${S.device.name} is low (${Math.round(S.tankPct)}%).`, { device: S.device.name, level_pct: round(S.tankPct, 1) })
  }
  if (prev > S.device.critical_level_pct && S.tankPct <= S.device.critical_level_pct) {
    addNotification(t, 'reservoir_critical', 'critical', `Reservoir of ${S.device.name} is critically low.`, { kind: 'tank', device: S.device.name, level_pct: round(S.tankPct, 1) })
    for (const c of S.commands) if (c.status === 'sent') finishCommand(c, t, 'stopped', Math.round((t - new Date(c.sent_at).getTime()) / 1000), 'tank_critical')
  }
  for (const f of S.fields) evaluate(f, t, false)
}

function rainNext(t) {
  return round(
    S.forecast.filter((w) => {
      const v = new Date(w.valid_for).getTime()
      return v >= t - H && v < t + SETTINGS.rain_forecast_hours * H
    }).reduce((sum, w) => sum + (w.rain_mm || 0), 0),
    1,
  )
}

/** The decision rules (same order as the real engine). Returns the decision, or null. */
function evaluate(f, t, manualCheck) {
  if (!f.is_active || f.device == null) return null
  const stage = stageOf(f, t)
  const rule = stage?.irrigation_rule
  if (!rule || !rule.irrigation_allowed) return null
  if (S.commands.some((c) => c.field === f.id && (c.status === 'pending' || c.status === 'sent'))) return null
  if (settlingUntil(f, t)) return null
  const m = S.moisture[f.id]
  const sched = S.schedule[f.id] || {}
  const hold = sched.postponed_until && new Date(sched.postponed_until).getTime() > t
  let trigger = null
  if (hold) {
    if (m < rule.moisture_min_pct) trigger = 'low_moisture'
    else return null
  } else if (sched.postponed_until) trigger = 'recheck'
  else if (m < rule.moisture_trigger_pct) trigger = 'low_moisture'
  else if (sched.next_due_at && new Date(sched.next_due_at).getTime() <= t) trigger = 'schedule'
  if (!trigger) return null
  if (!manualCheck && trigger === 'low_moisture' && S.decisions.some((d) => d.field === f.id && t - new Date(d.decided_at).getTime() < 60 * MIN && d.outcome !== 'irrigate')) return null

  const info = { ...ruleParams(f, t, m), reservoir_pct: round(S.tankPct, 1), rain_mm: rainNext(t) }
  const due = trigger === 'schedule'
  if (!(m < rule.moisture_trigger_pct || (due && m < rule.moisture_target_pct))) {
    if (due) S.schedule[f.id] = { ...sched, next_due_at: iso(t + rule.interval_days * D) }
    if (trigger === 'recheck') S.schedule[f.id] = { ...S.schedule[f.id], postponed_until: null }
    return addDecision(f, t, 'not_needed', trigger, { ...info, kind: trigger === 'recheck' ? 'rain_came' : 'moist_enough', schedule_due: due })
  }
  if (trigger !== 'recheck' && info.rain_mm >= SETTINGS.significant_rain_mm && m >= rule.moisture_min_pct) {
    const until = t + SETTINGS.postpone_hours * H
    S.schedule[f.id] = { ...sched, postponed_until: iso(until) }
    addNotification(t, 'irrigation_postponed', 'info', `Irrigation of ${f.name} postponed.`, { field: f.name, hours: 24, rain_mm: info.rain_mm, until: iso(until) }, f)
    return addDecision(f, t, 'postpone', trigger, { ...info, kind: 'rain_expected', significant_mm: 10, rain_hours: 24, postpone_hours: 24, recheck_at: iso(until) })
  }
  if (S.tankPct <= S.device.critical_level_pct) {
    addNotification(t, 'reservoir_critical', 'critical', `Irrigation of ${f.name} is blocked.`, { kind: 'blocked', field: f.name, level_pct: round(S.tankPct, 1) }, f)
    return addDecision(f, t, 'blocked', trigger, { ...info, kind: 'reservoir_critical', critical_pct: S.device.critical_level_pct })
  }
  const litres = litresFor(f, t)
  let seconds = pumpSeconds(litres, f.pump_flow_ml_s)
  const capped = seconds > SETTINGS.max_pump_run_s
  seconds = Math.min(seconds, SETTINGS.max_pump_run_s)
  const kind = { low_moisture: hold ? 'below_min_while_waiting' : 'below_trigger', schedule: 'schedule_due', recheck: 'recheck' }[trigger]
  if (hold) S.schedule[f.id] = { ...sched, postponed_until: null }
  const d = addDecision(f, t, 'irrigate', trigger, { ...info, kind, litres, seconds, capped, cap_s: 300, water_mm: rule.water_mm, area_m2: f.area_m2 }, litres)
  S.commands.unshift({ id: nextId(), field: f.id, field_name: f.name, decision: d.id, requested_by: null, requested_by_username: null, source: 'auto', action: 'start', duration_s: seconds, status: 'pending', created_at: iso(t), sent_at: null, completed_at: null })
  return d
}

/** After a run, automatic watering waits so the soil sensor can show the new water (irrigation history). */
function settlingUntil(f, t) {
  const last = S.events.find((e) => e.field === f.id && (e.result === 'completed' || e.result === 'stopped'))
  if (!last?.ended_at) return null
  const until = new Date(last.ended_at).getTime() + SETTINGS.settle_after_watering_min * MIN
  return until > t ? until : null
}

function uploadsInfo(t) {
  const u = S.uploads
  const received = u.base + Math.max(0, Math.floor((t - u.since) / MIN))
  const sent = received + u.missed
  return {
    received, missed: u.missed, repeats: 0, restarts: u.restarts, last_seq: sent, since: iso(u.since),
    delivered_pct: sent ? round((100 * received) / sent, 2) : null,
  }
}

const deviceOut = (t) => ({ ...clone(S.device), uploads: uploadsInfo(t) })

// ------------------------------------------------------------------ API responses
function publicCommand(c) {
  const { _startMoisture, _startTank, ...rest } = c
  return rest
}

function fieldStatus(f, t) {
  const day = daysBetween(f.planting_date, t)
  const crop = cropOf(f)
  const stage = stageOf(f, t)
  const rule = stage?.irrigation_rule
  const litres = rule ? round(rule.water_mm * f.area_m2, 2) : null
  const hist = S.soilHistory[f.id]
  const last = hist[hist.length - 1]
  const active = S.commands.find((c) => c.field === f.id && c.action === 'start' && (c.status === 'pending' || c.status === 'sent'))
  const lastEvent = S.events.find((e) => e.field === f.id)
  const lastDec = S.decisions.find((d) => d.field === f.id)
  const m = S.moisture[f.id]
  return {
    id: f.id, name: f.name, crop: { id: crop.id, name: crop.name, total_days: crop.total_days }, planting_date: f.planting_date,
    area_m2: f.area_m2, soil_type: f.soil_type, soil_fertility: f.soil_fertility, device: f.device, channel: f.channel, is_active: f.is_active,
    days_since_planting: day, phase: day < 0 ? 'not_planted' : stage ? 'growing' : 'cycle_finished',
    stage: stage ? { id: stage.id, name: stage.name, order: stage.stage_order, start_day: stage.start_day, end_day: stage.end_day, days_left_in_stage: stage.end_day - day } : null,
    irrigation_rule: rule ? {
      irrigation_allowed: rule.irrigation_allowed, moisture_trigger_pct: rule.moisture_trigger_pct, moisture_min_pct: rule.moisture_min_pct,
      moisture_target_pct: rule.moisture_target_pct, interval_days: rule.interval_days, water_mm: rule.water_mm,
      water_per_irrigation_l: litres, pump_seconds: pumpSeconds(litres, f.pump_flow_ml_s),
    } : null,
    moisture: last ? { moisture_pct: round(m, 1), raw: Math.round(3960 - (m / 100) * 2460), is_valid: true, recorded_at: last.time, stale: false } : null,
    calibrated: { soil: !!(f.soil_raw_dry && f.soil_raw_wet), pump: !!f.pump_flow_ml_s },
    schedule: {
      ...clone(S.schedule[f.id] || { next_due_at: null, postponed_until: null }),
      settling_until: f.is_active ? iso(settlingUntil(f, t)) : null,
    },
    active_command: active ? { id: active.id, status: active.status, source: active.source, duration_s: active.duration_s, created_at: active.created_at, sent_at: active.sent_at } : null,
    last_irrigation: lastEvent ? { started_at: lastEvent.started_at, ended_at: lastEvent.ended_at, water_l: lastEvent.water_l, duration_s: lastEvent.duration_s, result: lastEvent.result, source: lastEvent.source, stop_reason: lastEvent.stop_reason || '' } : null,
    last_decision: lastDec ? { id: lastDec.id, decided_at: lastDec.decided_at, trigger_type: lastDec.trigger_type, outcome: lastDec.outcome, reason: lastDec.reason, params: lastDec.params } : null,
  }
}

function deviceStatus(t) {
  const last = S.deviceHistory[S.deviceHistory.length - 1]
  const level = S.tankPct
  return {
    id: S.device.id, name: S.device.name, online: t - new Date(S.device.last_seen_at).getTime() <= SETTINGS.device_offline_after_s * 1000,
    last_seen_at: S.device.last_seen_at,
    latest: last ? {
      recorded_at: last.time, temperature_c: last.temperature_c, humidity_pct: last.humidity_pct, light_lux: last.light_lux,
      reservoir_distance_cm: round(30 - (level / 100) * 25, 1), reservoir_level_pct: round(level, 1), reservoir_litres: tankLitres(),
    } : null,
    reservoir_state: level <= S.device.critical_level_pct ? 'critical' : level <= S.device.low_level_pct ? 'low' : 'ok',
    reservoir_calibrated: true, low_level_pct: S.device.low_level_pct, critical_level_pct: S.device.critical_level_pct,
  }
}

function weatherPayload(t, hours = 24) {
  const current = { kind: 'current', valid_for: iso(t), temperature_c: round(airTemp(t), 1), humidity_pct: round(airHumidity(t), 0), rain_mm: 0, rain_probability_pct: null, fetched_at: iso(S.lastFetched), source: 'demo (sample data)' }
  return {
    location: S.user.location_name, current,
    forecast: S.forecast.filter((w) => new Date(w.valid_for).getTime() >= t - H && new Date(w.valid_for).getTime() < t + hours * H),
    rain_next_hours: SETTINGS.rain_forecast_hours, rain_next_mm: rainNext(t), significant_rain_mm: SETTINGS.significant_rain_mm,
    last_fetched_at: iso(S.lastFetched),
  }
}

function waterUsage(days, fieldId, t) {
  const start = new Date(t)
  start.setHours(0, 0, 0, 0)
  const from = start.getTime() - (days - 1) * D
  const evs = S.events.filter((e) => e.water_l && new Date(e.started_at).getTime() >= from && (!fieldId || e.field === Number(fieldId)))
  const perDay = new Map()
  const perWeek = new Map()
  const totals = new Map()
  const week = (ts) => {
    const d = new Date(ts)
    const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
    const dayNum = date.getUTCDay() || 7
    date.setUTCDate(date.getUTCDate() + 4 - dayNum)
    const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
    const wk = Math.ceil(((date - yearStart) / D + 1) / 7)
    return `${date.getUTCFullYear()}-W${pad(wk)}`
  }
  for (const e of evs) {
    const ts = new Date(e.started_at).getTime()
    const dk = `${dateOnly(ts)}|${e.field}`
    perDay.set(dk, (perDay.get(dk) || 0) + e.water_l)
    const wk = `${week(ts)}|${e.field}`
    perWeek.set(wk, (perWeek.get(wk) || 0) + e.water_l)
    totals.set(e.field, (totals.get(e.field) || 0) + e.water_l)
  }
  const nameOf = (id) => field(id).name
  const rows = (map, key) =>
    [...map.entries()].map(([k, v]) => {
      const [a, f] = k.split('|')
      return { [key]: a, field: Number(f), field_name: nameOf(f), water_l: round(v, 2) }
    }).sort((x, y) => (x[key] < y[key] ? -1 : x[key] > y[key] ? 1 : x.field - y.field))
  const totalRows = [...totals.entries()].map(([f, v]) => ({ field: f, field_name: nameOf(f), water_l: round(v, 2) })).sort((a, b) => a.field - b.field)
  return { from: dateOnly(from), to: dateOnly(t), daily: rows(perDay, 'date'), weekly: rows(perWeek, 'week'), totals: totalRows, total_l: round(totalRows.reduce((s, r) => s + r.water_l, 0), 2) }
}

function thin(rows, max = 500) {
  if (rows.length <= max) return rows
  const step = rows.length / max
  return Array.from({ length: max }, (_, i) => rows[Math.floor(i * step)])
}

function fertPlan(f, t) {
  return rulesFor(f).map((r) => {
    const due = dateOnly(parseDate(f.planting_date) + r.apply_on_day * D)
    const kg = (r.rate_kg_per_ha * f.area_m2) / 10000
    const app = S.fertApps.find((a) => a.field === f.id && a.fertilizer_rule === r.id && a.due_date === due)
    return {
      fertilizer_rule_id: r.id, stage: r.stage, fertilizer_name: r.fertilizer_name, rate_kg_per_ha: r.rate_kg_per_ha, apply_on_day: r.apply_on_day,
      due_date: due, recommended_kg: round(kg, 4), recommended_g: round(kg * 1000, 1), instructions: r.instructions, source: r.source,
      application_id: app ? app.id : null, status: app ? app.status : 'upcoming',
    }
  })
}

function fieldSerializer(f) {
  const crop = cropOf(f)
  return { ...clone(f), crop_name: crop.name, device_name: f.device ? S.device.name : null }
}

function sinceHours(rows, hours, t) {
  const from = t - hours * H
  return rows.filter((r) => new Date(r.time).getTime() >= from)
}

// ------------------------------------------------------------------ router
export async function demoRequest(method, path, params = {}, body = {}) {
  if (!S) init()
  const t = Date.now()
  advance(t)
  await new Promise((r) => setTimeout(r, 120 + Math.random() * 160)) // feel like a network call
  const p = path.replace(/^\/+|\/+$/g, '')
  const seg = p.split('/')
  const q = params || {}
  const limit = q.limit ? Number(q.limit) : 100
  const byField = (rows) => (q.field ? rows.filter((r) => r.field === Number(q.field)) : rows)

  if (method === 'GET' && p === 'health') return { status: 'ok', server_time: iso(t) }
  if (p === 'auth/me') {
    if (method === 'PATCH') Object.assign(S.user, body)
    return clone(S.user)
  }
  if (p === 'auth/login' || p === 'auth/register') return { token: 'demo', user: clone(S.user) }
  if (p === 'auth/logout') return null

  if (p === 'dashboard') {
    const week = waterUsage(7, null, t)
    return {
      user: clone(S.user), server_time: iso(t), devices: [deviceStatus(t)], fields: S.fields.map((f) => fieldStatus(f, t)),
      weather: weatherPayload(t, 24), fertilizer_due: clone(S.fertApps.filter((a) => a.status === 'due')),
      notifications_unread: S.notifications.filter((n) => !n.is_read).length, latest_notifications: clone(S.notifications.slice(0, 5)),
      water_last_7_days: { total_l: week.total_l, per_field: week.totals },
    }
  }

  if (seg[0] === 'fields') {
    if (seg.length === 1) {
      if (method === 'GET') return S.fields.map(fieldSerializer)
      if (method === 'POST') {
        const nf = { id: nextId(), soil_type: 'loam', soil_fertility: 'medium', device: null, channel: null, soil_raw_dry: null, soil_raw_wet: null, pump_flow_ml_s: null, is_active: true, created_at: iso(t), ...body, crop: Number(body.crop), area_m2: Number(body.area_m2) }
        if (nf.channel && S.fields.some((x) => x.device === nf.device && x.channel === Number(nf.channel))) throw new DemoError(400, { non_field_errors: ['Another field already uses this device channel.'] })
        S.fields.push(nf)
        S.moisture[nf.id] = 60
        S.soilHistory[nf.id] = []
        DRY_PER_HOUR[nf.id] = 0.5
        return fieldSerializer(nf)
      }
    }
    const f = field(seg[1])
    if (seg.length === 2) {
      if (method === 'GET') return fieldSerializer(f)
      if (method === 'PATCH') {
        Object.assign(f, body, body.crop ? { crop: Number(body.crop) } : {}, body.area_m2 ? { area_m2: Number(body.area_m2) } : {})
        return fieldSerializer(f)
      }
      if (method === 'DELETE') {
        S.fields = S.fields.filter((x) => x.id !== f.id)
        return null
      }
    }
    const action = seg[2]
    if (action === 'status') return fieldStatus(f, t)
    if (action === 'readings') return thin(sinceHours(S.soilHistory[f.id] || [], Number(q.hours || 24), t))
    if (action === 'fertilizer-plan') return fertPlan(f, t)
    if (action === 'irrigate') {
      if (S.commands.some((c) => c.field === f.id && (c.status === 'pending' || c.status === 'sent'))) throw new DemoError(409, { detail: 'This field already has an irrigation waiting or running.' })
      if (S.tankPct <= S.device.critical_level_pct) throw new DemoError(409, { detail: `Reservoir is at ${Math.round(S.tankPct)}% (critical). Refill it before irrigating.` })
      let seconds = body.duration_s ? Number(body.duration_s) : pumpSeconds(body.water_l ? Number(body.water_l) : litresFor(f, t), f.pump_flow_ml_s)
      seconds = Math.min(seconds, SETTINGS.max_pump_run_s)
      const litres = round((seconds * f.pump_flow_ml_s) / 1000, 2)
      const d = addDecision(f, t, 'irrigate', 'manual', { kind: 'manual', user: 'demo', seconds, litres, moisture_pct: round(S.moisture[f.id], 1), reservoir_pct: round(S.tankPct, 1) }, litres)
      const c = { id: nextId(), field: f.id, field_name: f.name, decision: d.id, requested_by: 1, requested_by_username: 'demo', source: 'manual', action: 'start', duration_s: seconds, status: 'pending', created_at: iso(t), sent_at: null, completed_at: null }
      S.commands.unshift(c)
      return publicCommand(c)
    }
    if (action === 'stop') {
      const running = S.commands.find((c) => c.field === f.id && c.status === 'sent' && c.action === 'start')
      const pending = S.commands.filter((c) => c.field === f.id && c.status === 'pending')
      if (running) {
        finishCommand(running, t, 'stopped', Math.round((t - new Date(running.sent_at).getTime()) / 1000), 'farmer')
        return { detail: 'Stop sent.' }
      }
      if (pending.length) {
        pending.forEach((c) => {
          c.status = 'cancelled'
          c.completed_at = iso(t)
        })
        return { detail: 'Queued irrigation cancelled.' }
      }
      throw new DemoError(409, { detail: 'Nothing is running or waiting for this field.' })
    }
    if (action === 'evaluate') {
      const d = evaluate(f, t, true)
      return d ? clone(d) : { detail: 'Nothing triggered: moisture is above the trigger, no schedule or re-check is due, or an irrigation is already waiting.' }
    }
  }

  if (p === 'decisions') {
    let rows = byField(S.decisions)
    if (q.outcome) rows = rows.filter((d) => d.outcome === q.outcome)
    return clone(rows.slice(0, limit))
  }
  if (p === 'commands') return byField(S.commands).slice(0, limit).map(publicCommand)
  if (p === 'irrigation-events') return clone(byField(S.events).slice(0, limit))
  if (p === 'water-usage') return waterUsage(Number(q.days || 7), q.field, t)

  if (seg[0] === 'fertilizer-applications') {
    if (seg.length === 1) {
      let rows = byField(S.fertApps)
      if (q.status) rows = rows.filter((a) => a.status === q.status)
      return clone([...rows].sort((a, b) => (a.due_date < b.due_date ? 1 : -1)))
    }
    if (seg[1] === 'extra' && method === 'POST') {
      const f = field(body.field)
      const day = body.applied_date || dateOnly(t)
      if (day > dateOnly(t)) throw new DemoError(400, { applied_date: ['The date can’t be in the future.'] })
      const app = {
        id: nextId(), field: f.id, field_name: f.name, fertilizer_rule: null, fertilizer_name: String(body.fertilizer_name || '').trim(),
        stage: null, instructions: null, due_date: day, recommended_kg: null, recommended_g: null, status: 'applied',
        applied_date: day, applied_kg: Number(body.applied_kg), confirmed_by: 1, notes: body.notes || '', is_extra: true,
      }
      S.fertApps.push(app)
      return clone(app)
    }
    const app = S.fertApps.find((a) => a.id === Number(seg[1]))
    if (!app) throw new DemoError(404, { detail: 'Not found.' })
    if (seg[2] === 'apply') Object.assign(app, { status: 'applied', applied_date: body.applied_date || dateOnly(t), applied_kg: body.applied_kg ?? app.recommended_kg, confirmed_by: 1, notes: body.notes || app.notes })
    if (seg[2] === 'skip') Object.assign(app, { status: 'skipped', confirmed_by: 1, notes: body.notes || app.notes })
    return clone(app)
  }

  if (seg[0] === 'notifications') {
    if (seg[1] === 'unread-count') return { unread: S.notifications.filter((n) => !n.is_read).length }
    if (seg[1] === 'read-all') {
      const count = S.notifications.filter((n) => !n.is_read).length
      S.notifications.forEach((n) => (n.is_read = true))
      return { marked_read: count }
    }
    if (seg[2] === 'read') {
      const n = S.notifications.find((x) => x.id === Number(seg[1]))
      if (n) n.is_read = true
      return clone(n)
    }
    let rows = S.notifications
    if (q.unread === '1' || q.unread === 1 || q.unread === 'true') rows = rows.filter((n) => !n.is_read)
    return clone(rows.slice(0, limit))
  }

  if (p === 'weather') {
    if (method === 'POST') {
      S.lastFetched = t
      return { ...weatherPayload(t, 24), refreshed: true }
    }
    return weatherPayload(t, Number(q.hours || 24))
  }

  if (seg[0] === 'devices') {
    if (seg.length === 1) return method === 'GET' ? [deviceOut(t)] : deviceOut(t)
    if (seg[2] === 'status') return deviceStatus(t)
    if (seg[2] === 'readings') return thin(sinceHours(S.deviceHistory, Number(q.hours || 24), t))
    if (seg[2] === 'regenerate-key') {
      S.device.api_key = `demo-key-${Math.random().toString(16).slice(2, 10)}`
      return deviceOut(t)
    }
    if (seg[2] === 'reset-counts') {
      S.uploads = { since: t, base: 0, missed: 0, restarts: 0 }
      return deviceOut(t)
    }
    if (method === 'PATCH') Object.assign(S.device, body)
    return deviceOut(t)
  }

  if (seg[0] === 'crops') {
    if (seg.length === 1) return q.detail ? clone(CROPS) : CROPS.map(({ id, name, total_days, notes }) => ({ id, name, total_days, notes }))
    return clone(CROPS.find((c) => c.id === Number(seg[1])))
  }
  if (p === 'settings') return Object.entries(SETTINGS).map(([name, value]) => ({ name, value: String(value), description: '' }))

  if (p === 'assistant/status') return { enabled: true, model: 'demo' }
  if (p === 'assistant/chat') {
    await new Promise((r) => setTimeout(r, 700))
    return { reply: demoAnswer(body.message || '', body.language || 'en', snapshotForAssistant(t)), model: 'demo', language: body.language || 'en', demo: true }
  }

  throw new DemoError(404, { detail: 'Not found.' })
}

function snapshotForAssistant(t) {
  return {
    fields: S.fields.map((f) => fieldStatus(f, t)),
    device: deviceStatus(t),
    weather: weatherPayload(t, 24),
    fertDue: S.fertApps.filter((a) => a.status === 'due'),
    water: waterUsage(7, null, t),
  }
}

// Turn demo errors into the same shape the real API client throws.
export { DemoError }
