import { cropKind } from '../i18n/agri.js'
import { fieldState } from './fieldState.js'

/** How grown and how ripe a crop looks in the 3D model, from its age. */
export function cropLook(day, totalDays) {
  const total = Math.max(1, totalDays || 120)
  const d = Math.max(0, day || 0)
  return {
    growth: Math.min(1, Math.max(0.25, 0.25 + 0.75 * Math.min(1, d / (0.6 * total)))),
    ripe: Math.min(1, d / total),
  }
}

/** Pots for the 3D model from the API's field statuses: pot 1-3 = relay channel 1-3. */
export function potsFromFields(fields = [], { names, t }) {
  const pots = [null, null, null]
  const unplaced = []
  for (const f of fields) {
    if (f.channel >= 1 && f.channel <= 3 && !pots[f.channel - 1]) pots[f.channel - 1] = f
    else unplaced.push(f)
  }
  for (let i = 0; i < 3; i++) if (!pots[i] && unplaced.length) pots[i] = unplaced.shift()
  return pots.map((f) => {
    if (!f) return null
    const look = cropLook(f.days_since_planting, f.crop?.total_days)
    return {
      id: f.id,
      title: f.name,
      cropName: names.crop(f.crop?.name),
      subtitle: [names.crop(f.crop?.name), f.stage ? names.stage(f.stage.name) : null].filter(Boolean).join(', '),
      kind: cropKind(f.crop?.name),
      moisture: f.moisture?.moisture_pct ?? null,
      active: !!(f.active_command && f.active_command.status === 'sent'),
      ...look,
      label: t ? t('field.moisture') : '',
      wateringText: t ? t('field.status.watering') : '',
      statusText: t ? t(`field.status.${fieldState(f).key}`) : '',
    }
  })
}

export function tankFromDevice(device) {
  return {
    level: device?.reservoir_calibrated === false ? null : device?.latest?.reservoir_level_pct ?? null,
    litres: device?.latest?.reservoir_litres ?? null,
    capacity: device?.reservoir_capacity_l ?? 20,
    low: device?.low_level_pct ?? 25,
    critical: device?.critical_level_pct ?? 10,
  }
}
