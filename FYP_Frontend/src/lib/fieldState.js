// Turns a field's status (from the API) into one plain state the farmer can act on.
// tone: good | warn | bad | water | rain | neutral  (always shown with an icon and words, never colour alone)

export function fieldState(f, now = Date.now()) {
  if (!f) return { key: 'noReading', tone: 'neutral' }
  if (f.phase === 'not_planted') return { key: 'notPlanted', tone: 'neutral' }
  if (f.phase === 'cycle_finished') return { key: 'finished', tone: 'neutral' }

  const cmd = f.active_command
  if (cmd) {
    if (cmd.status === 'sent' && cmd.sent_at && cmd.duration_s) {
      const endsAt = new Date(cmd.sent_at).getTime() + cmd.duration_s * 1000
      return { key: 'watering', tone: 'water', endsAt, secondsLeft: Math.max(0, Math.round((endsAt - now) / 1000)) }
    }
    return { key: cmd.status === 'sent' ? 'watering' : 'queued', tone: 'water' }
  }
  if (f.device == null || f.channel == null) return { key: 'notConnected', tone: 'neutral' }

  const rule = f.irrigation_rule
  if (rule && !rule.irrigation_allowed) return { key: 'noWaterStage', tone: 'neutral' }

  const hold = f.schedule?.postponed_until
  if (hold && new Date(hold).getTime() > now) return { key: 'onHold', tone: 'rain', until: hold }

  const m = f.moisture
  if (!m) return { key: 'noReading', tone: 'neutral' }
  if (!m.is_valid || m.moisture_pct === null || m.moisture_pct === undefined) return { key: 'checkSensor', tone: 'bad' }
  if (m.stale) return { key: 'checkSensor', tone: 'warn', stale: true }

  const pct = m.moisture_pct
  if (rule) {
    if (pct < rule.moisture_trigger_pct) return { key: 'needs', tone: 'warn' }
    if (pct < rule.moisture_trigger_pct + 5) return { key: 'soon', tone: 'warn' }
  }
  return { key: 'fine', tone: 'good' }
}

/** Colour of a moisture value against the stage's minimum/trigger (meter fill). */
export function moistureTone(pct, rule) {
  if (pct === null || pct === undefined || !rule) return 'neutral'
  if (pct < rule.moisture_min_pct) return 'bad'
  if (pct < rule.moisture_trigger_pct) return 'warn'
  return 'good'
}

export function tankTone(level, device) {
  if (level === null || level === undefined || !device) return 'neutral'
  if (level <= device.critical_level_pct) return 'bad'
  if (level <= device.low_level_pct) return 'warn'
  return 'good'
}

/** Mix two hex colours: t = 0 gives a, t = 1 gives b. */
export function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16)
  const pb = parseInt(b.slice(1), 16)
  const ch = (shift) => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t)
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`
}

/** Soil colour for a moisture %, from dry silt to wet dark earth. */
export function soilColor(pct) {
  if (pct === null || pct === undefined) return '#b9a389'
  return mixHex('#c49a6c', '#3a281b', Math.min(1, Math.max(0, pct / 100)))
}

export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']

/** Fixed colour per field: by its position in the farmer's list, so it never changes with filters. */
export function fieldColor(fieldId, allFieldIds) {
  const sorted = [...allFieldIds].sort((a, b) => a - b)
  const i = sorted.indexOf(fieldId)
  return i >= 0 && i < SERIES.length ? SERIES[i] : '#8a9a92'
}
