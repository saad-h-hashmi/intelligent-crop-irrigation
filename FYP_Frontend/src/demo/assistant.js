// Demo-only answers for the farm assistant, built from the sample data (no AI is used in the demo).
// The real assistant calls Gemini through the Django backend.
import { CROPS_UR, STAGES_UR, FERTILIZERS_UR } from '../i18n/agri.js'

const fmt1 = (v) => (v === null || v === undefined ? '–' : Math.round(v * 10) / 10)
const when = (iso, lang) =>
  new Intl.DateTimeFormat(lang === 'ur' ? 'ur-PK' : 'en-PK', { weekday: 'short', hour: 'numeric', minute: '2-digit', numberingSystem: 'latn', hourCycle: lang === 'ur' ? 'h23' : undefined }).format(new Date(iso))

function has(text, words) {
  const t = text.toLowerCase()
  return words.some((w) => t.includes(w))
}

export function demoAnswer(message, lang, data) {
  const ur = lang === 'ur'
  const crop = (n) => (ur ? CROPS_UR[n] || n : n)
  const stage = (n) => (ur ? STAGES_UR[n] || n : n)
  const fert = (n) => (ur ? FERTILIZERS_UR[n] || n : n)
  const { fields, device, weather, fertDue, water } = data

  if (has(message, ['rain', 'forecast', 'weather', 'بارش', 'موسم', 'پیش گوئی'])) {
    const rainy = weather.forecast.filter((w) => w.rain_mm > 0)
    const held = fields.filter((f) => f.schedule?.postponed_until && new Date(f.schedule.postponed_until) > new Date())
    const from = rainy[0] ? when(rainy[0].valid_for, lang) : null
    if (ur) {
      return [
        `اگلے ${weather.rain_next_hours} گھنٹوں میں تقریباً **${fmt1(weather.rain_next_mm)} ملی میٹر** بارش متوقع ہے${from ? `، جو ${from} کے قریب شروع ہوگی` : ''}۔`,
        `یہ ${weather.significant_rain_mm} ملی میٹر کی حد سے زیادہ ہے، اس لیے جن کھیتوں کی مٹی کم از کم حد سے اوپر ہے ان کا پانی رکا ہوا ہے:`,
        ...held.map((f) => `- ${f.name}: ${when(f.schedule.postponed_until, lang)} تک`),
        'اگر کسی کھیت کی نمی کم از کم حد سے نیچے چلی جائے تو بارش کے باوجود پانی دے دیا جاتا ہے۔',
      ].join('\n')
    }
    return [
      `About **${fmt1(weather.rain_next_mm)} mm** of rain is expected in the next ${weather.rain_next_hours} hours${from ? `, starting around ${from}` : ''}.`,
      `That is above the ${weather.significant_rain_mm} mm limit, so watering is on hold for fields whose soil is still above the stage minimum:`,
      ...held.map((f) => `- ${f.name}: until ${when(f.schedule.postponed_until, lang)}`),
      'If a field drops below its minimum while waiting, it is watered anyway.',
    ].join('\n')
  }

  if (has(message, ['fertili', 'urea', 'dap', 'sop', 'کھاد', 'یوریا'])) {
    if (!fertDue.length) return ur ? 'ابھی کوئی کھاد باقی نہیں۔' : 'No fertilizer is due right now.'
    const lines = fertDue.map((a) =>
      ur
        ? `- ${a.field_name}: ${fert(a.fertilizer_name)}، **${a.recommended_g} گرام** (تاریخ ${a.due_date})`
        : `- ${a.field_name}: ${a.fertilizer_name}, **${a.recommended_g} g** (due ${a.due_date})`,
    )
    return ur
      ? ['یہ خوراکیں ڈالنے کا وقت ہو گیا ہے:', ...lines, 'ڈالنے کے بعد کھاد کے صفحے پر "ڈالنے کا نشان لگائیں" دبائیں۔'].join('\n')
      : ['These doses are due:', ...lines, 'After applying one, press "Mark as applied" on the Fertilizer page.'].join('\n')
  }

  if (has(message, ['water used', 'how much water', 'use', 'week', 'litre', 'liter', 'استعمال', 'ہفتے', 'لیٹر'])) {
    const lines = water.totals.map((r) => (ur ? `- ${r.field_name}: ${r.water_l} لیٹر` : `- ${r.field_name}: ${r.water_l} L`))
    return ur
      ? [`پچھلے 7 دن میں کل **${water.total_l} لیٹر** پانی استعمال ہوا:`, ...lines].join('\n')
      : [`You used **${water.total_l} L** in the last 7 days:`, ...lines].join('\n')
  }

  if (has(message, ['tank', 'reservoir', 'ٹینک', 'ٹینکی'])) {
    const l = device.latest
    return ur
      ? `ٹینکی **${fmt1(l?.reservoir_level_pct)}%** پر ہے (تقریباً ${l?.reservoir_litres} لیٹر)۔ ${device.low_level_pct}% پر کم کی اطلاع آتی ہے اور ${device.critical_level_pct}% پر پانی رک جاتا ہے۔`
      : `The tank is at **${fmt1(l?.reservoir_level_pct)}%** (about ${l?.reservoir_litres} L). You get a warning at ${device.low_level_pct}% and watering stops at ${device.critical_level_pct}%.`
  }

  if (has(message, ['why', 'watered', 'کیوں', 'پانی دیا'])) {
    const watered = fields.filter((f) => f.last_decision?.outcome === 'irrigate').sort((a, b) => new Date(b.last_decision.decided_at) - new Date(a.last_decision.decided_at))[0]
    if (!watered) return ur ? 'ابھی کسی کھیت کو پانی نہیں دیا گیا۔' : 'No field has been watered yet.'
    const p = watered.last_decision.params || {}
    if (ur) {
      return `${watered.name} (${crop(watered.crop.name)}، ${stage(watered.stage?.name)}) کو پانی اس لیے دیا گیا کہ مٹی کی نمی **${fmt1(p.moisture_pct)}%** تھی۔ اس مرحلے میں ${p.trigger_pct}% سے کم پر پانی دیا جاتا ہے اور کم از کم حد ${p.min_pct}% ہے۔ بارش کی پیش گوئی کے باوجود نمی کم از کم حد سے نیچے تھی، اس لیے انتظار نہیں کیا گیا۔ پمپ ${p.seconds} سیکنڈ چلا (تقریباً ${p.litres} لیٹر)۔`
    }
    return `${watered.name} (${watered.crop.name}, ${watered.stage?.name}) was watered because its soil moisture was **${fmt1(p.moisture_pct)}%**. At this stage it waters below ${p.trigger_pct}% and the minimum is ${p.min_pct}%. Rain is forecast, but the soil had already fallen under the minimum, so it didn't wait. The pump runs ${p.seconds} s (about ${p.litres} L).`
  }

  // general summary
  const lines = fields.map((f) =>
    ur
      ? `- ${f.name}: ${crop(f.crop.name)}، ${stage(f.stage?.name)}، نمی ${fmt1(f.moisture?.moisture_pct)}%`
      : `- ${f.name}: ${f.crop.name}, ${f.stage?.name}, moisture ${fmt1(f.moisture?.moisture_pct)}%`,
  )
  return ur
    ? ['آپ کے کھیتوں کی تازہ صورتحال:', ...lines, 'بارش، پانی کے استعمال، کھاد یا ٹینکی کے بارے میں پوچھیں۔'].join('\n')
    : ['Here is how your fields are right now:', ...lines, 'Ask me about rain, water use, fertilizer or the tank.'].join('\n')
}
