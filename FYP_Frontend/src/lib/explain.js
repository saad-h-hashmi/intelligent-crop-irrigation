// Words for decisions and alerts in the chosen language, built from the structured `params` the backend
// stores with each one. Older rows without params fall back to the English text from the server.

const r0 = (v) => (v === null || v === undefined ? '–' : Math.round(Number(v)))

export function decisionText(d, { t, fmt, names }) {
  const p = d?.params || {}
  if (!p.kind) return d?.reason || ''
  const n1 = (v) => fmt.num(v, 1)
  const base = {
    m: n1(p.moisture_pct ?? d.moisture_pct),
    trigger: r0(p.trigger_pct),
    min: r0(p.min_pct),
    target: r0(p.target_pct),
    interval: p.interval_days,
    stage: p.stage ? names.stage(p.stage) : '',
    litres: fmt.num(p.litres ?? d.water_planned_l, 2),
    seconds: p.seconds,
    rain: p.rain_mm === null || p.rain_mm === undefined ? t('explain.rainUnknown') : n1(p.rain_mm),
    level: r0(p.reservoir_pct ?? d.reservoir_level_pct),
    critical: p.critical_pct,
    user: p.user,
  }
  switch (p.kind) {
    case 'below_trigger':
    case 'schedule_due':
    case 'recheck':
    case 'below_min_while_waiting': {
      const text = t(`explain.${p.kind}`, base)
      return p.capped ? `${text} ${t('explain.capped', { cap: p.cap_s })}` : text
    }
    case 'manual':
      return p.litres === null || p.litres === undefined
        ? t('explain.manualNoLitres', base)
        : t('explain.manual', base)
    case 'rain_expected':
      return t('explain.rain_expected', {
        ...base,
        hours: p.rain_hours,
        sig: fmt.num(p.significant_mm, 1),
        recheck: fmt.dateTime(p.recheck_at),
      })
    case 'moist_enough':
      return t(p.schedule_due ? 'explain.moist_enough_schedule' : 'explain.moist_enough', base)
    case 'rain_came':
      return t('explain.rain_came', base)
    case 'reservoir_critical':
      return t('explain.reservoir_critical', base)
    case 'manual_refused':
      return t('explain.manual_refused', base)
    case 'sensor_problem':
      return t('explain.sensor_problem', { problem: problemText(p.problem, t) })
    case 'pump_not_calibrated':
      return t('explain.pump_not_calibrated', base)
    default:
      return d.reason || ''
  }
}

export function problemText(problem, t) {
  if (!problem || !problem.code) return t('explain.problem.implausible')
  return t(`explain.problem.${problem.code}`, problem)
}

/** {title, body} for a notification. */
export function alertText(n, { t, fmt, names, lang }) {
  const p = n?.params || {}
  const field = p.field || n.field_name || ''
  const has = Object.keys(p).length > 0
  const title = (key) => t(`alerts.title.${key}`)
  if (!has) return { title: title(n.type === 'irrigation_event' ? 'irrigation_event' : n.type), body: n.message }

  switch (n.type) {
    case 'reservoir_low':
      return { title: title('reservoir_low'), body: t('alerts.body.reservoir_low', { device: p.device, level: r0(p.level_pct) }) }
    case 'reservoir_critical':
      return p.kind === 'blocked'
        ? { title: title('reservoir_critical'), body: t('alerts.body.blocked', { field, level: r0(p.level_pct) }) }
        : { title: title('reservoir_critical'), body: t('alerts.body.tank_critical', { device: p.device, level: r0(p.level_pct) }) }
    case 'fertilizer_due': {
      const doses = (p.doses || [])
        .map((d) => t('alerts.body.dose', { name: names.fertilizer(d.name), grams: fmt.num(d.grams, 1), date: fmt.date(d.date) }))
        .join(lang === 'ur' ? '؛ ' : '; ')
      return { title: title('fertilizer_due'), body: t('alerts.body.fertilizer_due', { field, doses }) }
    }
    case 'irrigation_postponed':
      return {
        title: title('irrigation_postponed'),
        body: t('alerts.body.postponed', { field, hours: p.hours, rain: fmt.num(p.rain_mm, 1) }),
      }
    case 'irrigation_event': {
      const vals = { field, litres: fmt.num(p.litres, 2), seconds: p.seconds }
      if (p.kind === 'failed') return { title: title('irrigation_failed'), body: t('alerts.body.failed', vals) }
      if (p.kind === 'no_confirmation') return { title: title('irrigation_failed'), body: t('alerts.body.no_confirmation', vals) }
      if (p.kind === 'stopped') {
        const why = { target_reached: 'stoppedTarget', farmer: 'stoppedFarmer', tank_critical: 'stoppedTank' }[p.stop_reason]
        return { title: title('irrigation_event'), body: t(`alerts.body.${why || 'stopped'}`, { ...vals, target: r0(p.target_pct) }) }
      }
      return {
        title: title('irrigation_event'),
        body: p.litres === null || p.litres === undefined ? t('alerts.body.completedNoLitres', vals) : t('alerts.body.completed', vals),
      }
    }
    case 'sensor_fault':
      if (p.kind === 'pump_not_calibrated') return { title: title('pump_not_calibrated'), body: t('alerts.body.pump_not_calibrated', { field }) }
      if (p.kind === 'device_silent')
        return { title: title('device_silent'), body: t('alerts.body.device_silent', { device: p.device, since: fmt.dateTime(p.since) }) }
      return {
        title: title('sensor_fault'),
        body: t(p.paused ? 'alerts.body.sensorPaused' : 'alerts.body.sensor', { field, problem: problemText(p.problem, t) }),
      }
    case 'needs_water':
      return {
        title: title('needs_water'),
        body: t('alerts.body.needs_water', {
          field, m: fmt.num(p.moisture_pct, 1), trigger: r0(p.trigger_pct), stage: p.stage ? names.stage(p.stage) : '',
        }),
      }
    case 'weather_unavailable':
      return {
        title: title('weather_unavailable'),
        body: t(p.kind === 'no_location' ? 'alerts.body.weather_no_location' : 'alerts.body.weather_fetch_failed'),
      }
    case 'rule_missing':
      return { title: title('rule_missing'), body: t('alerts.body.rule_missing', { field, stage: p.stage ? names.stage(p.stage) : '' }) }
    default:
      return { title: n.type, body: n.message }
  }
}

/** When a fertilizer dose is applied, in words ("at sowing", "25 days after transplanting"). */
export function doseWhen(applyOnDay, cropName, t) {
  const rice = (cropName || '').toLowerCase().includes('rice')
  if (!applyOnDay) return t(rice ? 'fert.when0Rice' : 'fert.when0')
  return t(rice ? 'fert.whenNRice' : 'fert.whenN', { n: applyOnDay })
}
