// One field in detail: moisture now and over time, the season's stages and this stage's watering rule,
// decisions, watering history, fertilizer plan and setup.
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, CloudRain, Droplets, Pencil, Rotate3d, ScanSearch, Square, Timer } from 'lucide-react'
import clsx from 'clsx'
import { useI18n } from '../i18n/index.jsx'
import { cropKind } from '../i18n/agri.js'
import { fieldColor, fieldState, moistureTone } from '../lib/fieldState.js'
import { cropLook } from '../lib/twinData.js'
import Stage3D from '../components/Stage3D.jsx'
import {
  settingsMap,
  useCrops,
  useDecisions,
  useEvents,
  useFertilizerPlan,
  useFieldActions,
  useFieldReadings,
  useFieldStatus,
  useFields,
  useSystemSettings,
} from '../lib/queries.js'
import { apiMessage } from '../lib/api.js'
import { CropIcon } from '../components/brand.jsx'
import { MoistureChart } from '../components/charts.jsx'
import { WaterNowModal, useNow, useStateText } from '../components/field.jsx'
import { FieldFormModal } from '../components/FieldForm.jsx'
import { ApplyModal, DoseRow, SkipModal, SourceText } from '../components/fert.jsx'
import { DecisionItem } from '../components/rows.jsx'
import { EventsTable } from '../components/tables.jsx'
import { Button, Empty, ErrorBox, Fact, Loading, Meter, Panel, Reveal, Segmented, StatusPill, useToast } from '../components/ui.jsx'

function StageTimeline({ stages, day }) {
  const { t, names } = useI18n()
  return (
    <ol className="relative space-y-0.5">
      {stages.map((s, i) => {
        const done = day > s.end_day
        const now = day >= s.start_day && day <= s.end_day
        return (
          <li
            key={s.id}
            className={clsx('relative flex items-center gap-3 rounded-xl px-3 py-1.5', now && 'bg-leaf-50')}
            aria-current={now ? 'step' : undefined}
          >
            {i < stages.length - 1 && (
              <span className={clsx('absolute start-[1.36rem] top-[1.3rem] h-full w-px', done ? 'bg-leaf/50' : 'bg-line-strong')} aria-hidden />
            )}
            <span
              className={clsx(
                'relative z-10 size-[0.85rem] shrink-0 rounded-full border-2',
                done ? 'border-leaf bg-leaf' : now ? 'border-leaf bg-surface ring-4 ring-leaf/15' : 'border-line-strong bg-surface',
              )}
              aria-hidden
            />
            <p
              className={clsx('min-w-0 flex-1 truncate text-[0.9rem]', now ? 'font-semibold text-ink' : done ? 'text-ink-2' : 'text-ink-3')}
              title={names.stage(s.name)}
            >
              {names.stage(s.name)}
            </p>
            {now && <span className="rounded-full bg-leaf px-2 py-0.5 text-[0.7rem] font-semibold text-white">{t('fieldPage.now')}</span>}
            <span className="tnum shrink-0 text-[0.78rem] text-ink-3">{t('fieldPage.days', { from: s.start_day, to: s.end_day })}</span>
          </li>
        )
      })}
    </ol>
  )
}

function RuleBox({ f, stageInfo }) {
  const { t, fmt } = useI18n()
  const rule = f.irrigation_rule
  if (!rule) return null
  const water =
    rule.pump_seconds !== null && rule.pump_seconds !== undefined
      ? t('fieldPage.waterEach', { mm: fmt.num(rule.water_mm, 0), litres: fmt.num(rule.water_per_irrigation_l, 2), seconds: rule.pump_seconds })
      : `${fmt.num(rule.water_mm, 0)} ${t('units.mm')}: ${fmt.num(rule.water_per_irrigation_l, 2)} ${t('units.l')}`
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-paper p-4">
      <h3 className="font-semibold text-ink">{t('fieldPage.rule')}</h3>
      {rule.irrigation_allowed ? (
        <ul className="space-y-2 text-[0.92rem] text-ink-2">
          <li className="flex items-center gap-2">
            <span className="h-0.5 w-3 rounded bg-warn" aria-hidden /> {t('field.trigger', { pct: fmt.num(rule.moisture_trigger_pct, 0) })}
          </li>
          <li className="flex items-center gap-2">
            <span className="h-0.5 w-3 rounded bg-bad" aria-hidden /> {t('field.min', { pct: fmt.num(rule.moisture_min_pct, 0) })}
          </li>
          <li className="flex items-center gap-2">
            <span className="h-0.5 w-3 rounded bg-canal" aria-hidden /> {t('field.target', { pct: fmt.num(rule.moisture_target_pct, 0) })}
          </li>
          <li className="flex items-start gap-2 pt-1 text-ink">
            <Droplets className="mt-0.5 size-4 shrink-0 text-canal" aria-hidden /> {water}
          </li>
          {rule.interval_days && (
            <li className="flex items-start gap-2 text-ink">
              <Timer className="mt-0.5 size-4 shrink-0 text-canal" aria-hidden /> {t('fieldPage.every', { n: rule.interval_days })}
            </li>
          )}
        </ul>
      ) : (
        <p className="text-[0.92rem] text-ink-2">{t('fieldPage.noWater')}</p>
      )}
      {f.schedule?.next_due_at && rule.irrigation_allowed && (
        <p className="text-[0.85rem] text-ink-3">{t('fieldPage.nextDue', { when: fmt.dateTime(f.schedule.next_due_at) })}</p>
      )}
      {f.schedule?.settling_until && rule.irrigation_allowed && (
        <p className="text-[0.85rem] text-ink-3">{t('fieldPage.settling', { time: fmt.time(f.schedule.settling_until) })}</p>
      )}
      {(stageInfo?.source || stageInfo?.irrigation_rule?.source) && (
        <details className="group">
          <summary className="cursor-pointer list-none text-[0.82rem] font-semibold text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
            <span className="me-1 inline-block transition-transform group-open:rotate-90 rtl:-scale-x-100">›</span>
            {t('fieldPage.source')}
          </summary>
          <div className="mt-2 space-y-2">
            <SourceText text={stageInfo.source} />
            <SourceText text={stageInfo.irrigation_rule?.source} />
          </div>
        </details>
      )}
    </div>
  )
}

/** A close-up of this field's pot on a turntable: today's crop, the soil's wetness, water while it runs. */
function FieldHero({ field: f, busy }) {
  const { t, names } = useI18n()
  const look = cropLook(f.days_since_planting, f.crop?.total_days)
  const pot = {
    kind: cropKind(f.crop?.name),
    moisture: f.moisture?.moisture_pct ?? null,
    active: f.active_command?.status === 'sent',
    ...look,
  }
  const placeholder = <div className="h-full w-full bg-gradient-to-b from-[#e9ede6] to-[#dfe5dc]" />
  return (
    <Stage3D
      scene="field"
      hideWhenOff
      pot={pot}
      index={(f.channel || 1) - 1}
      fallback={placeholder}
      className="relative block h-[300px] overflow-hidden rounded-[var(--radius-panel)] border border-line bg-[#eceee9] sm:h-[380px]"
      caption={
        <div className="pointer-events-none absolute bottom-4 start-4 max-w-[80%] sm:bottom-5 sm:start-6">
          <p className="text-[0.95rem] font-semibold text-ink">
            {names.crop(f.crop?.name)}
            {f.stage ? `, ${names.stage(f.stage.name)}` : ''}
          </p>
          <p className="flex items-center gap-1.5 text-[0.8rem] text-ink-3">
            <Rotate3d className="size-3.5" aria-hidden />
            {busy ? t('field.status.watering') : t('fieldPage.dragHint')}
          </p>
        </div>
      }
    />
  )
}

export default function FieldDetail() {
  const { id } = useParams()
  const fid = Number(id)
  const navigate = useNavigate()
  const { t, fmt, names } = useI18n()
  const toast = useToast()
  const status = useFieldStatus(fid)
  const fields = useFields()
  const crops = useCrops()
  const settings = useSystemSettings()
  const [hours, setHours] = useState(24)
  const readings = useFieldReadings(fid, hours)
  const events = useEvents({ field: fid, limit: 50 })
  const decisions = useDecisions({ field: fid, limit: 10 })
  const plan = useFertilizerPlan(fid)
  const { stop, evaluate } = useFieldActions()
  const [watering, setWatering] = useState(false)
  const [editing, setEditing] = useState(false)
  const [applying, setApplying] = useState(null)
  const [skipping, setSkipping] = useState(null)

  const f = status.data
  const st0 = f ? fieldState(f) : null
  const now = useNow(st0?.key === 'watering')
  const st = useMemo(() => (f ? fieldState(f, now) : null), [f, now])
  const stateText = useStateText(f || {}, st || { key: 'noReading' })

  if (status.isLoading) return <Loading />
  if (status.error) {
    return (
      <div className="space-y-6 pt-4">
        <Link to="/app/fields" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-ink">
          <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden /> {t('fieldPage.back')}
        </Link>
        {status.error.status === 404 ? <Empty>{t('fieldPage.notFound')}</Empty> : <ErrorBox error={status.error} onRetry={status.refetch} />}
      </div>
    )
  }

  const serializer = fields.data?.find((x) => x.id === fid)
  const ids = (fields.data || []).map((x) => x.id)
  const crop = crops.data?.find((c) => c.id === f.crop?.id)
  const stages = crop?.stages || []
  const stageInfo = stages.find((s) => s.id === f.stage?.id)
  const rule = f.irrigation_rule
  const m = f.moisture?.moisture_pct
  const busy = st.key === 'watering' || st.key === 'queued'
  const rice = cropKind(f.crop?.name) === 'rice'
  const defaults = settingsMap(settings.data)
  const rangeEvents = (events.data || []).filter((e) => new Date(e.started_at).getTime() >= Date.now() - hours * 3600e3)

  const doStop = async () => {
    try {
      await stop.mutateAsync({ id: f.id })
      toast(t('field.stopSent', { field: f.name }))
    } catch (err) {
      toast(apiMessage(err.data) || t('errors.generic'), 'bad')
    }
  }
  const doCheck = async () => {
    try {
      const res = await evaluate.mutateAsync({ id: f.id })
      toast(
        res?.outcome ? t('field.evaluated', { field: f.name, result: t(`outcome.${res.outcome}`) }) : t('field.evaluatedNothing', { field: f.name }),
      )
    } catch (err) {
      toast(apiMessage(err.data) || t('errors.generic'), 'bad')
    }
  }

  const sortedPlan = [...(plan.data || [])].sort((a, b) => (a.due_date < b.due_date ? -1 : a.due_date > b.due_date ? 1 : 0))

  return (
    <div className="space-y-6">
      {/* header */}
      <Reveal className="space-y-4 pt-2">
        <Link to="/app/fields" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-ink">
          <ArrowLeft className="size-4 rtl:-scale-x-100" aria-hidden /> {t('fieldPage.back')}
        </Link>
        <div className="flex flex-wrap items-end gap-4">
          <span className="relative flex size-14 shrink-0 items-center justify-center rounded-2xl bg-leaf-50 text-leaf">
            <CropIcon crop={f.crop?.name} className="size-7" />
            <span
              className="absolute -end-0.5 -top-0.5 size-3.5 rounded-full ring-2 ring-mist"
              style={{ background: fieldColor(f.id, ids) }}
              aria-hidden
            />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-[2rem] font-semibold sm:text-[2.4rem]">{f.name}</h1>
            <p className="text-ink-2">
              {names.crop(f.crop?.name)}
              {f.stage ? `, ${names.stage(f.stage.name)}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={ScanSearch} loading={evaluate.isPending} onClick={doCheck} disabled={f.phase !== 'growing'}>
              {t('field.checkNow')}
            </Button>
            {busy ? (
              <Button variant="danger" icon={Square} loading={stop.isPending} onClick={doStop}>
                {t('field.stopWatering')}
              </Button>
            ) : (
              <Button variant="water" icon={Droplets} disabled={f.channel === null || f.phase !== 'growing'} onClick={() => setWatering(true)}>
                {t('field.waterNow')}
              </Button>
            )}
            <Button variant="ghost" icon={Pencil} onClick={() => setEditing(true)} disabled={!serializer}>
              {t('common.edit')}
            </Button>
          </div>
        </div>
      </Reveal>

      {/* the field's pot in 3D, the crop as it looks today */}
      <FieldHero field={f} busy={busy} />

      {/* now + season */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Reveal className="lg:col-span-5">
          <Panel
            title={t('field.moisture')}
            className="h-full"
            action={
              <StatusPill tone={st.tone} icon={st.key === 'onHold' ? CloudRain : st.key === 'watering' ? Timer : undefined}>
                {stateText}
              </StatusPill>
            }
          >
            <p className="flex items-baseline gap-1">
              <span className="num text-[4rem] font-semibold leading-none tracking-tight">{m === null || m === undefined ? '–' : fmt.num(m, 0)}</span>
              <span className="text-2xl font-semibold text-ink-3">%</span>
            </p>
            <Meter
              className="mt-5"
              height="h-3"
              value={m}
              tone={st.key === 'watering' ? 'water' : moistureTone(m, rule)}
              label={t('field.moisture')}
              markers={
                rule
                  ? [
                      { at: rule.moisture_min_pct, label: t('field.min', { pct: rule.moisture_min_pct }) },
                      { at: rule.moisture_trigger_pct, label: t('field.trigger', { pct: rule.moisture_trigger_pct }) },
                      { at: rule.moisture_target_pct, label: t('field.target', { pct: rule.moisture_target_pct }) },
                    ]
                  : []
              }
            />
            {rule && (
              <p className="mt-2 flex justify-between text-[0.8rem] text-ink-3">
                <span>{t('field.trigger', { pct: fmt.num(rule.moisture_trigger_pct, 0) })}</span>
                <span>{t('field.target', { pct: fmt.num(rule.moisture_target_pct, 0) })}</span>
              </p>
            )}
            <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-5">
              <Fact label={t('fieldPage.lastReading')}>
                {f.moisture?.recorded_at ? t('fieldPage.reading', { ago: fmt.relative(f.moisture.recorded_at) }) : t('field.status.noReading')}
                {f.moisture?.raw !== undefined && f.moisture?.raw !== null && (
                  <span className="block text-[0.8rem] font-normal text-ink-3">{t('fieldPage.raw', { raw: f.moisture.raw })}</span>
                )}
              </Fact>
              <Fact label={t('fieldPage.lastWatering')}>
                {f.last_irrigation
                  ? t('field.lastWatered', { ago: fmt.relative(f.last_irrigation.ended_at || f.last_irrigation.started_at) })
                  : t('field.neverWatered')}
                {f.last_irrigation?.water_l ? (
                  <span className="block text-[0.8rem] font-normal text-ink-3">
                    {`≈ ${fmt.num(f.last_irrigation.water_l, 2)} ${t('units.l')}`}
                    {f.last_irrigation.result === 'stopped' && f.last_irrigation.stop_reason
                      ? ` · ${t(`irrigation.stopReason.${f.last_irrigation.stop_reason}`)}`
                      : ''}
                  </span>
                ) : null}
              </Fact>
            </dl>
          </Panel>
        </Reveal>

        <Reveal className="lg:col-span-7" delay={0.06}>
          <Panel
            title={t('fieldPage.season')}
            className="h-full"
            action={
              f.crop?.total_days ? (
                <span className="tnum text-sm text-ink-3">
                  {t('fieldPage.seasonText', { n: Math.max(0, f.days_since_planting), total: f.crop.total_days })}
                </span>
              ) : null
            }
          >
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {stages.length ? <StageTimeline stages={stages} day={f.days_since_planting} /> : <Loading />}
              <RuleBox f={f} stageInfo={stageInfo} />
            </div>
          </Panel>
        </Reveal>
      </div>

      {/* moisture over time */}
      <Reveal>
        <Panel
          title={t('fieldPage.history')}
          action={
            <Segmented
              size="sm"
              label="range"
              value={hours}
              onChange={setHours}
              options={[
                { value: 24, label: t('fieldPage.range24') },
                { value: 168, label: t('fieldPage.range7') },
              ]}
            />
          }
        >
          <p className="-mt-1 mb-4 text-sm text-ink-3">{t('fieldPage.historyText')}</p>
          {readings.isLoading ? (
            <Loading />
          ) : readings.error ? (
            <ErrorBox error={readings.error} onRetry={readings.refetch} />
          ) : (
            <MoistureChart readings={readings.data} rule={rule} events={rangeEvents} height={280} />
          )}
        </Panel>
      </Reveal>

      {/* decisions + watering history */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Reveal>
          <Panel
            title={t('fieldPage.decisions')}
            className="h-full"
            action={
              <Link to={`/app/irrigation?field=${f.id}`} className="text-sm font-semibold text-canal-deep hover:underline">
                {t('common.viewAll')}
              </Link>
            }
          >
            {decisions.isLoading ? (
              <Loading />
            ) : decisions.error ? (
              <ErrorBox error={decisions.error} onRetry={decisions.refetch} />
            ) : decisions.data?.length ? (
              <ul className="divide-y divide-line">
                {decisions.data.map((d) => (
                  <DecisionItem key={d.id} d={d} showField={false} />
                ))}
              </ul>
            ) : (
              <Empty>{t('fieldPage.noDecisions')}</Empty>
            )}
          </Panel>
        </Reveal>
        <Reveal delay={0.06}>
          <Panel title={t('fieldPage.watering')} className="h-full">
            {events.isLoading ? (
              <Loading />
            ) : events.error ? (
              <ErrorBox error={events.error} onRetry={events.refetch} />
            ) : events.data?.length ? (
              <EventsTable events={events.data.slice(0, 12)} showField={false} />
            ) : (
              <Empty icon={Droplets}>{t('fieldPage.noWatering')}</Empty>
            )}
          </Panel>
        </Reveal>
      </div>

      {/* fertilizer + setup */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Reveal className="lg:col-span-7">
          <Panel title={t('fieldPage.fertilizer')} className="h-full">
            <p className="-mt-1 mb-4 text-sm text-ink-3">{t('fert.guidance')}</p>
            {plan.isLoading ? (
              <Loading />
            ) : plan.error ? (
              <ErrorBox error={plan.error} onRetry={plan.refetch} />
            ) : sortedPlan.length ? (
              <ul className="divide-y divide-line">
                {sortedPlan.map((d) => (
                  <DoseRow
                    key={`${d.fertilizer_rule_id}-${d.due_date}`}
                    dose={d}
                    cropName={f.crop?.name}
                    onApply={setApplying}
                    onSkip={setSkipping}
                  />
                ))}
              </ul>
            ) : (
              <Empty>{t('fieldPage.noPlan')}</Empty>
            )}
          </Panel>
        </Reveal>
        <Reveal className="lg:col-span-5" delay={0.06}>
          <Panel
            title={t('fieldPage.setup')}
            className="h-full"
            action={
              <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setEditing(true)} disabled={!serializer}>
                {t('common.edit')}
              </Button>
            }
          >
            <dl className="grid grid-cols-2 gap-x-6 gap-y-5">
              <Fact label={rice ? t('fields.form.sowingRice') : t('fieldPage.sowing')}>
                {fmt.date(f.planting_date, { day: 'numeric', month: 'short', year: 'numeric' })}
              </Fact>
              <Fact label={t('field.area')}>
                <span className="num">{fmt.num(f.area_m2, 2)}</span> {t('units.m2')}
              </Fact>
              <Fact label={t('fields.form.soilType')}>{names.soil(f.soil_type)}</Fact>
              <Fact label={t('fields.form.fertility')}>{names.fertility(f.soil_fertility)}</Fact>
              <Fact label={t('fieldPage.pump')}>
                {f.channel
                  ? `${t('field.channel', { n: f.channel })}${serializer?.device_name ? `, ${serializer.device_name}` : ''}`
                  : t('fields.form.noDevice')}
              </Fact>
              <Fact label={t('fieldPage.pumpFlow')}>
                {serializer?.pump_flow_ml_s ? (
                  `${fmt.num(serializer.pump_flow_ml_s, 1)} ${t('units.mls')}`
                ) : (
                  <span className="text-warn-ink">{t('fields.flowMissing')}</span>
                )}
              </Fact>
              <Fact label={t('fieldPage.sensor')} className="col-span-2">
                {serializer && serializer.soil_raw_dry !== null && serializer.soil_raw_wet !== null
                  ? t('fieldPage.sensorOwn', { dry: serializer.soil_raw_dry, wet: serializer.soil_raw_wet })
                  : t('fieldPage.sensorDefault', { dry: defaults.default_soil_raw_dry ?? 3960, wet: defaults.default_soil_raw_wet ?? 1500 })}
              </Fact>
              <Fact label={t('fieldPage.automatic')}>{f.is_active ? t('fieldPage.on') : t('fieldPage.off')}</Fact>
            </dl>
          </Panel>
        </Reveal>
      </div>

      <WaterNowModal field={f} open={watering} onClose={() => setWatering(false)} />
      <FieldFormModal
        open={editing}
        field={serializer}
        onClose={() => setEditing(false)}
        onDeleted={() => navigate('/app/fields', { replace: true })}
      />
      <ApplyModal open={!!applying} dose={applying} onClose={() => setApplying(null)} />
      <SkipModal open={!!skipping} dose={skipping} onClose={() => setSkipping(null)} />
    </div>
  )
}
