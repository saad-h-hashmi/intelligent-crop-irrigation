// Add or edit a field (one pot): crop and season, pot and soil, pump and soil sensor. Deleting asks first.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Calculator, Trash2 } from 'lucide-react'
import clsx from 'clsx'
import { useI18n } from '../i18n/index.jsx'
import { FERTILITY, SOILS, cropKind } from '../i18n/agri.js'
import { settingsMap, useCrops, useDeviceReadings, useDevices, useFieldCrud, useFields, useSystemSettings } from '../lib/queries.js'
import { apiMessage } from '../lib/api.js'
import { Button, Field, Modal, inputCls, useToast } from './ui.jsx'

const pad = (n) => String(n).padStart(2, '0')
export const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
/** Whole days from a yyyy-mm-dd date to today (negative if it is in the future). */
export function daysSince(iso) {
  if (!iso) return null
  const [y, m, d] = iso.split('-').map(Number)
  const n = new Date()
  return Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(y, m - 1, d)) / 86400000)
}

const EMPTY = {
  name: '',
  crop: '',
  planting_date: todayIso(),
  area_m2: '',
  soil_type: 'loam',
  soil_fertility: 'medium',
  device: '',
  channel: '',
  pump_flow_ml_s: '',
  soil_raw_dry: '',
  soil_raw_wet: '',
  is_active: true,
}

const blank = (v) => v === '' || v === null || v === undefined
const toForm = (f) => ({
  name: f.name,
  crop: String(f.crop),
  planting_date: f.planting_date,
  area_m2: String(f.area_m2),
  soil_type: f.soil_type,
  soil_fertility: f.soil_fertility,
  device: f.device ? String(f.device) : '',
  channel: f.channel ? String(f.channel) : '',
  pump_flow_ml_s: blank(f.pump_flow_ml_s) ? '' : String(f.pump_flow_ml_s),
  soil_raw_dry: blank(f.soil_raw_dry) ? '' : String(f.soil_raw_dry),
  soil_raw_wet: blank(f.soil_raw_wet) ? '' : String(f.soil_raw_wet),
  is_active: f.is_active,
})
const toBody = (v) => ({
  name: v.name.trim(),
  crop: Number(v.crop),
  planting_date: v.planting_date,
  area_m2: Number(v.area_m2).toFixed(2),
  soil_type: v.soil_type,
  soil_fertility: v.soil_fertility,
  device: v.device ? Number(v.device) : null,
  channel: v.device && v.channel ? Number(v.channel) : null,
  pump_flow_ml_s: blank(v.pump_flow_ml_s) ? null : Number(Number(v.pump_flow_ml_s).toFixed(2)),
  soil_raw_dry: blank(v.soil_raw_dry) ? null : Math.round(Number(v.soil_raw_dry)),
  soil_raw_wet: blank(v.soil_raw_wet) ? null : Math.round(Number(v.soil_raw_wet)),
  is_active: !!v.is_active,
})

/** Server errors come back as { field: [message] } or { non_field_errors / detail }. */
function splitErrors(data) {
  if (!data || typeof data !== 'object') return { general: '' }
  const out = {}
  const general = []
  for (const [k, v] of Object.entries(data)) {
    const msg = Array.isArray(v) ? v.join(' ') : String(v)
    if (k in EMPTY) out[k] = msg
    else general.push(msg)
  }
  return { ...out, general: general.join(' ') }
}

function Section({ title, children }) {
  return (
    <fieldset className="border-t border-line pt-5 first:border-t-0 first:pt-0">
      <legend className="float-start mb-4 w-full text-[0.95rem] font-semibold text-ink">{title}</legend>
      <div className="clear-both space-y-4">{children}</div>
    </fieldset>
  )
}

export function Switch({ checked, onChange, label, hint }) {
  return (
    <div className="flex items-start gap-3">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={clsx('relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors', checked ? 'bg-canal-deep' : 'bg-ink/20')}
      >
        <span className={clsx('absolute top-0.5 size-5 rounded-full bg-white shadow transition-all', checked ? 'start-[1.375rem]' : 'start-0.5')} />
      </button>
      <div>
        <p className="text-sm font-semibold text-ink">{label}</p>
        {hint && <p className="text-[0.8rem] text-ink-3">{hint}</p>}
      </div>
    </div>
  )
}

const selectCls = clsx(inputCls, 'appearance-auto pe-3')

export function FieldFormModal({ open, onClose, field, onDeleted }) {
  const { t, fmt, names } = useI18n()
  const toast = useToast()
  const crops = useCrops()
  const devices = useDevices()
  const fields = useFields()
  const settings = useSystemSettings()
  const { create, update, remove } = useFieldCrud()
  const [v, setV] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [width, setWidth] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const editing = !!field
  const autoPicked = useRef(false)

  useEffect(() => {
    if (!open) return
    setErrors({})
    setConfirmDelete(false)
    setWidth('')
    autoPicked.current = false
    setV(field ? toForm(field) : { ...EMPTY, planting_date: todayIso() })
    // only when the form opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, field?.id])

  // a new field starts on the first device and its first free pump (once the lists have loaded)
  useEffect(() => {
    if (!open || field || autoPicked.current || !devices.data || !fields.data) return
    autoPicked.current = true
    const first = devices.data[0]
    const used = new Set(fields.data.filter((f) => f.device === first?.id).map((f) => f.channel))
    const free = [1, 2, 3].find((c) => !used.has(c))
    if (first && free) setV((s) => (s.device || s.channel ? s : { ...s, device: String(first.id), channel: String(free) }))
  }, [open, field, devices.data, fields.data])

  const set = (key) => (e) => setV((s) => ({ ...s, [key]: e?.target ? e.target.value : e }))
  const crop = crops.data?.find((c) => String(c.id) === String(v.crop))
  const rice = cropKind(crop?.name) === 'rice'
  const defaults = settingsMap(settings.data)

  // what today means for the chosen crop and date
  const preview = useMemo(() => {
    if (!crop || !v.planting_date) return ''
    const day = daysSince(v.planting_date)
    if (day < 0) return t('fields.form.notYet', { n: -day })
    if (day >= crop.total_days) return t('fields.form.ended', { n: day - crop.total_days + 1 })
    const stage = crop.stages?.find((s) => day >= s.start_day && day <= s.end_day)
    return stage ? t('fields.form.today', { day, stage: names.stage(stage.name) }) : ''
  }, [crop, v.planting_date, t, names])

  // channels already used by other fields on the same device
  const usedBy = useMemo(() => {
    const map = {}
    for (const f of fields.data || []) if (f.device && String(f.device) === v.device && f.id !== field?.id && f.channel) map[f.channel] = f.name
    return map
  }, [fields.data, v.device, field?.id])

  // latest raw value from this pump's soil sensor, for calibration
  const readings = useDeviceReadings(v.device && v.channel && open ? Number(v.device) : null, 1)
  const latest = readings.data?.length ? readings.data[readings.data.length - 1] : null
  const latestRaw = latest?.soil?.[v.channel] ?? latest?.soil?.[Number(v.channel)]

  const validate = () => {
    const e = {}
    if (!v.name.trim()) e.name = t('fields.form.required')
    if (!v.crop) e.crop = t('fields.form.required')
    if (!v.planting_date) e.planting_date = t('fields.form.required')
    if (blank(v.area_m2)) e.area_m2 = t('fields.form.required')
    else if (!(Number(v.area_m2) >= 0.01)) e.area_m2 = t('fields.form.areaTooSmall')
    if (v.device && !v.channel) e.channel = t('fields.form.bothOrNeither')
    if (!blank(v.soil_raw_dry) && !blank(v.soil_raw_wet) && Number(v.soil_raw_dry) <= Number(v.soil_raw_wet)) e.soil_raw_dry = t('fields.form.dryAboveWet')
    return e
  }

  const save = async (ev) => {
    ev.preventDefault()
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length) return
    try {
      const body = toBody(v)
      if (editing) {
        await update.mutateAsync({ id: field.id, body })
        toast(t('fields.form.saved', { field: body.name }))
      } else {
        await create.mutateAsync(body)
        toast(t('fields.form.created', { field: body.name }))
      }
      onClose()
    } catch (err) {
      if (err.status === 0) setErrors({ general: t('errors.network') })
      else setErrors(splitErrors(err.data))
    }
  }

  const doDelete = async () => {
    try {
      await remove.mutateAsync(field.id)
      toast(t('fields.form.deleted', { field: field.name }))
      onClose()
      onDeleted?.()
    } catch (err) {
      setErrors({ general: apiMessage(err.data) || t('errors.generic') })
      setConfirmDelete(false)
    }
  }

  const area = (cm) => {
    const r = Number(cm) / 200
    return Math.max(0.01, Math.round(Math.PI * r * r * 100) / 100)
  }

  if (confirmDelete) {
    return (
      <Modal open={open} onClose={onClose} title={t('fields.form.deleteTitle', { field: field?.name })}>
        <p className="text-ink-2">{t('fields.form.deleteText')}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" icon={Trash2} loading={remove.isPending} onClick={doDelete}>
            {t('fields.form.delete')}
          </Button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal open={open} onClose={onClose} title={editing ? t('fields.form.editTitle', { field: field.name }) : t('fields.form.addTitle')} wide>
      <form onSubmit={save} noValidate className="space-y-6">
        <Section title={t('fields.form.sectionCrop')}>
          <Field label={t('fields.form.name')} error={errors.name}>
            <input className={inputCls} value={v.name} onChange={set('name')} placeholder={t('fields.form.namePlaceholder')} maxLength={60} autoFocus={!editing} />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('fields.form.crop')} error={errors.crop}>
              <select className={selectCls} value={v.crop} onChange={set('crop')}>
                <option value="">{t('fields.form.chooseCrop')}</option>
                {(crops.data || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {names.crop(c.name)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={rice ? t('fields.form.sowingRice') : t('fields.form.sowing')} error={errors.planting_date}>
              <input type="date" className={inputCls} value={v.planting_date} onChange={set('planting_date')} max="2100-12-31" />
            </Field>
          </div>
          <p className="text-[0.85rem] text-ink-3">{preview || t('fields.form.sowingHint')}</p>
        </Section>

        <Section title={t('fields.form.sectionPot')}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('fields.form.area')} error={errors.area_m2} hint={t('fields.form.areaHint')}>
              <input type="number" inputMode="decimal" min="0.01" step="0.01" className={clsx(inputCls, 'num')} value={v.area_m2} onChange={set('area_m2')} />
            </Field>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-ink">{t('fields.form.width')}</span>
              <div className="flex gap-2">
                <input type="number" inputMode="decimal" min="1" step="1" className={clsx(inputCls, 'num min-w-0 flex-1')} value={width} onChange={(e) => setWidth(e.target.value)} aria-label={t('fields.form.width')} />
                <Button type="button" variant="secondary" icon={Calculator} className="shrink-0 whitespace-nowrap" aria-label={t('fields.form.workOut')} disabled={!(Number(width) > 0)} onClick={() => setV((s) => ({ ...s, area_m2: area(width).toFixed(2) }))}>
                  <span className="hidden sm:inline">{t('fields.form.workOut')}</span>
                </Button>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('fields.form.soilType')} error={errors.soil_type}>
              <select className={selectCls} value={v.soil_type} onChange={set('soil_type')}>
                {Object.keys(SOILS).map((k) => (
                  <option key={k} value={k}>
                    {names.soil(k)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('fields.form.fertility')} hint={t('fields.form.fertilityHint')} error={errors.soil_fertility}>
              <select className={selectCls} value={v.soil_fertility} onChange={set('soil_fertility')}>
                {Object.keys(FERTILITY)
                  .filter((k) => k !== 'any')
                  .map((k) => (
                    <option key={k} value={k}>
                      {names.fertility(k)}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
        </Section>

        <Section title={t('fields.form.sectionPump')}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('fields.form.device')} error={errors.device}>
              <select className={selectCls} value={v.device} onChange={(e) => setV((s) => ({ ...s, device: e.target.value, channel: e.target.value ? s.channel : '' }))}>
                <option value="">{t('fields.form.noDevice')}</option>
                {(devices.data || []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('fields.form.pump')} error={errors.channel}>
              <select className={selectCls} value={v.channel} onChange={set('channel')} disabled={!v.device}>
                <option value="">{t('fields.form.choosePump')}</option>
                {[1, 2, 3].map((c) => (
                  <option key={c} value={c} disabled={!!usedBy[c]}>
                    {usedBy[c] ? t('fields.form.pumpUsed', { n: c, field: usedBy[c] }) : t('fields.form.pumpN', { n: c })}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={t('fields.form.flow')} hint={t('fields.form.flowHint')} error={errors.pump_flow_ml_s} className="sm:max-w-[calc(50%-0.5rem)]">
            <input type="number" inputMode="decimal" min="0.1" step="0.1" className={clsx(inputCls, 'num')} value={v.pump_flow_ml_s} onChange={set('pump_flow_ml_s')} />
          </Field>

          <div className="space-y-3 rounded-2xl bg-paper p-4">
            <div>
              <p className="text-sm font-semibold text-ink">{t('fields.form.calibration')}</p>
              <p className="text-[0.8rem] text-ink-3">
                {t('fields.form.calibrationHint', { dry: defaults.default_soil_raw_dry ?? 3960, wet: defaults.default_soil_raw_wet ?? 1500 })}
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label={t('fields.form.dry')} error={errors.soil_raw_dry}>
                <input type="number" inputMode="numeric" min="0" max="4095" step="1" className={clsx(inputCls, 'num bg-surface')} value={v.soil_raw_dry} onChange={set('soil_raw_dry')} />
              </Field>
              <Field label={t('fields.form.wet')} error={errors.soil_raw_wet}>
                <input type="number" inputMode="numeric" min="0" max="4095" step="1" className={clsx(inputCls, 'num bg-surface')} value={v.soil_raw_wet} onChange={set('soil_raw_wet')} />
              </Field>
            </div>
            {latestRaw !== undefined && latestRaw !== null && (
              <div className="flex flex-wrap items-center gap-2 text-[0.85rem] text-ink-2">
                <span className="me-auto">{t('fields.form.latest', { n: v.channel, raw: latestRaw, ago: fmt.relative(latest.time) })}</span>
                <Button type="button" size="sm" variant="secondary" onClick={() => setV((s) => ({ ...s, soil_raw_dry: String(latestRaw) }))}>
                  {t('fields.form.useDry')}
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => setV((s) => ({ ...s, soil_raw_wet: String(latestRaw) }))}>
                  {t('fields.form.useWet')}
                </Button>
              </div>
            )}
          </div>

          <Switch checked={!!v.is_active} onChange={(on) => setV((s) => ({ ...s, is_active: on }))} label={t('fields.form.active')} hint={t('fields.form.activeHint')} />
        </Section>

        {errors.general && (
          <p className="rounded-xl bg-bad-50 px-4 py-2.5 text-sm text-bad-ink" role="alert">
            {errors.general}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-5">
          {editing && (
            <Button type="button" variant="ghost" icon={Trash2} className="text-bad-ink hover:bg-bad-50" onClick={() => setConfirmDelete(true)}>
              {t('fields.form.delete')}
            </Button>
          )}
          <div className="ms-auto flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={create.isPending || update.isPending}>
              {editing ? t('common.save') : t('fields.form.create')}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  )
}
