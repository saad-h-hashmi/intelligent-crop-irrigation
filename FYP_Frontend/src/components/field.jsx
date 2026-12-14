import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, CloudRain, Droplets, Square, Timer } from 'lucide-react'
import clsx from 'clsx'
import { useI18n } from '../i18n/index.jsx'
import { fieldState, moistureTone, soilColor } from '../lib/fieldState.js'
import { useCrops, useFieldActions } from '../lib/queries.js'
import { apiMessage } from '../lib/api.js'
import { CropIcon } from './brand.jsx'
import { Button, Meter, Modal, Segmented, StatusPill, Tilt, useToast } from './ui.jsx'

/** Current time, ticking every second while `active` (for countdowns). */
export function useNow(active = true, ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [active, ms])
  return now
}

/** The words for a field's state, with countdowns and dates. */
export function useStateText(f, state) {
  const { t, fmt } = useI18n()
  const st = state || fieldState(f)
  if (st.key === 'watering' && st.secondsLeft !== undefined) return `${t('field.status.watering')}, ${t('field.left', { time: fmt.duration(st.secondsLeft) })}`
  if (st.key === 'onHold' && st.until) return t('field.status.onHoldUntil', { when: fmt.dateTime(st.until) })
  if (st.key === 'checkSensor' && st.stale && f?.moisture?.recorded_at) return `${t('field.status.checkSensor')}: ${t('field.readingOld', { ago: fmt.relative(f.moisture.recorded_at) })}`
  return t(`field.status.${st.key}`)
}

/** Stage progress: one segment per growth stage, the current one filled up to today. */
export function StageBar({ field: f }) {
  const { names } = useI18n()
  const crops = useCrops()
  const crop = crops.data?.find((c) => c.id === f.crop?.id)
  const stages = crop?.stages || []
  if (!stages.length) return null
  const total = f.crop.total_days || stages[stages.length - 1].end_day + 1
  const day = f.days_since_planting
  return (
    <div className="flex gap-[3px]" dir="ltr" aria-hidden>
      {stages.map((s) => {
        const len = s.end_day - s.start_day + 1
        const done = day > s.end_day
        const current = day >= s.start_day && day <= s.end_day
        const pct = current ? ((day - s.start_day + 1) / len) * 100 : done ? 100 : 0
        return (
          <span key={s.id} className="relative h-1.5 overflow-hidden rounded-full bg-ink/10" style={{ flexGrow: len / total }} title={names.stage(s.name)}>
            <span className={clsx('absolute inset-y-0 start-0 rounded-full', current ? 'bg-leaf' : 'bg-leaf/55')} style={{ width: `${pct}%` }} />
          </span>
        )
      })}
    </div>
  )
}

/** Ask before starting a pump: how much water. */
export function WaterNowModal({ field: f, open, onClose }) {
  const { t, fmt } = useI18n()
  const toast = useToast()
  const { irrigate } = useFieldActions()
  const stageL = f?.irrigation_rule?.water_per_irrigation_l
  const [choice, setChoice] = useState(stageL ? 'stage' : 's30')
  const [error, setError] = useState('')
  const bodies = { stage: {}, l1: { water_l: 1 }, s30: { duration_s: 30 } }
  const start = async () => {
    setError('')
    try {
      await irrigate.mutateAsync({ id: f.id, body: bodies[choice] })
      toast(t('field.waterSent', { field: f.name }))
      onClose()
    } catch (err) {
      setError(err.status === 0 ? t('errors.network') : apiMessage(err.data) || t('errors.generic'))
    }
  }
  if (!f) return null
  const options = [
    ...(stageL ? [{ value: 'stage', label: `${fmt.num(stageL, 2)} ${t('units.l')}` }] : []),
    { value: 'l1', label: `1 ${t('units.l')}` },
    { value: 's30', label: `30 ${t('units.s')}` },
  ]
  return (
    <Modal open={open} onClose={onClose} title={`${t('field.waterNow')}: ${f.name}`}>
      <p className="text-ink-2">
        {stageL ? `${t('field.stage')}: ${fmt.num(stageL, 2)} ${t('units.l')}${f.irrigation_rule?.pump_seconds ? ` (${f.irrigation_rule.pump_seconds} ${t('units.s')})` : ''}.` : ''}
      </p>
      <div className="mt-5">
        <Segmented label="amount" value={choice} onChange={setChoice} options={options} />
      </div>
      <p className="mt-4 text-sm text-ink-3">{t('field.queuedText')}</p>
      {error && <p className="mt-4 rounded-xl bg-bad-50 px-4 py-2.5 text-sm text-bad-ink" role="alert">{error}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button variant="water" icon={Droplets} loading={irrigate.isPending} onClick={start}>
          {t('field.waterNow')}
        </Button>
      </div>
    </Modal>
  )
}

/** A field on the dashboard: crop, stage, moisture against its trigger, state and quick actions. */
export function FieldPlot({ field: f, color }) {
  const { t, fmt, names } = useI18n()
  const toast = useToast()
  const { stop } = useFieldActions()
  const [watering, setWatering] = useState(false)
  const st0 = fieldState(f)
  const now = useNow(st0.key === 'watering')
  const st = useMemo(() => fieldState(f, now), [f, now])
  const text = useStateText(f, st)
  const rule = f.irrigation_rule
  const m = f.moisture?.moisture_pct
  const busy = st.key === 'watering' || st.key === 'queued'
  const doStop = async () => {
    try {
      await stop.mutateAsync({ id: f.id })
      toast(t('field.stopSent', { field: f.name }))
    } catch (err) {
      toast(apiMessage(err.data) || t('errors.generic'), 'bad')
    }
  }
  return (
    <Tilt className="rounded-[var(--radius-plot)]">
      <article className="relative flex h-full flex-col overflow-hidden rounded-[var(--radius-plot)] border border-line bg-surface transition-shadow duration-300 group-hover:shadow-lift">
        <div className="flex flex-1 flex-col gap-4 p-5">
          <header className="flex items-start gap-3">
            <span className="relative flex size-11 shrink-0 items-center justify-center rounded-2xl bg-leaf-50 text-leaf">
              <CropIcon crop={f.crop?.name} />
              <span className="absolute -end-0.5 -top-0.5 size-3 rounded-full ring-2 ring-surface" style={{ background: color }} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-[1.1rem] font-semibold">{f.name}</h3>
              <p className="truncate text-sm text-ink-3">
                {names.crop(f.crop?.name)}
                {f.stage ? `, ${names.stage(f.stage.name)}` : ''}
              </p>
            </div>
            <Link to={`/app/fields/${f.id}`} className="rounded-full p-1.5 text-ink-3 transition hover:bg-ink/5 hover:text-ink" aria-label={`${t('field.open')}: ${f.name}`}>
              <ArrowUpRight className="size-5 rtl:-scale-x-100" />
            </Link>
          </header>

          <div>
            <div className="flex items-end justify-between gap-3">
              <p className="flex items-baseline gap-1">
                <span className="num text-[2.6rem] font-semibold leading-none tracking-tight">{m === null || m === undefined ? '–' : fmt.num(m, 0)}</span>
                <span className="text-lg font-semibold text-ink-3">%</span>
              </p>
              <span className="pb-1 text-sm text-ink-3">{t('field.moisture')}</span>
            </div>
            <Meter
              className="mt-3"
              value={m}
              tone={st.key === 'watering' ? 'water' : moistureTone(m, rule)}
              label={t('field.moisture')}
              markers={rule ? [{ at: rule.moisture_trigger_pct, label: t('field.trigger', { pct: rule.moisture_trigger_pct }) }, { at: rule.moisture_target_pct, label: t('field.target', { pct: rule.moisture_target_pct }) }] : []}
            />
            {rule && (
              <p className="mt-2 flex justify-between text-[0.78rem] text-ink-3">
                <span>{t('field.trigger', { pct: rule.moisture_trigger_pct })}</span>
                <span>{t('field.target', { pct: rule.moisture_target_pct })}</span>
              </p>
            )}
          </div>

          <StatusPill tone={st.tone} icon={st.key === 'onHold' ? CloudRain : st.key === 'watering' ? Timer : undefined} className="self-start">
            {text}
          </StatusPill>

          {f.stage && (
            <div className="space-y-1.5">
              <StageBar field={f} />
              <p className="text-[0.78rem] text-ink-3">{t('common.dayOf', { n: f.days_since_planting, total: f.crop.total_days })}</p>
            </div>
          )}

          <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
            {busy ? (
              <Button size="sm" variant="danger" icon={Square} loading={stop.isPending} onClick={doStop}>
                {t('field.stopWatering')}
              </Button>
            ) : (
              <Button size="sm" variant="water" icon={Droplets} disabled={f.channel === null || f.phase !== 'growing'} onClick={() => setWatering(true)}>
                {t('field.waterNow')}
              </Button>
            )}
            <span className="ms-auto text-[0.78rem] text-ink-3">
              {f.last_irrigation ? t('field.lastWatered', { ago: fmt.relative(f.last_irrigation.ended_at || f.last_irrigation.started_at) }) : t('field.neverWatered')}
            </span>
          </div>
        </div>
        {/* the soil, getting darker as it gets wetter */}
        <div className="h-2.5 w-full transition-colors duration-700" style={{ background: `linear-gradient(90deg, ${soilColor(m)}, ${soilColor((m ?? 50) - 12)})` }} aria-hidden />
      </article>
      <WaterNowModal field={f} open={watering} onClose={() => setWatering(false)} />
    </Tilt>
  )
}
