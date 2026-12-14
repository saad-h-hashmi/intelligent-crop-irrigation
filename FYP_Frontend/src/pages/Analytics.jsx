// Analytics: water used per day and per field, pump runs, waits for rain, fertilizer applied,
// soil moisture per field, and the air, light and tank readings over the chosen period.
import { useMemo, useState } from 'react'
import { CloudRain, Droplets, Leaf, Power } from 'lucide-react'
import { useI18n } from '../i18n/index.jsx'
import { fieldColor } from '../lib/fieldState.js'
import {
  useDashboard,
  useDecisions,
  useDeviceReadings,
  useDevices,
  useEvents,
  useFertilizerApps,
  useFieldReadings,
  useFields,
  useWaterUsage,
} from '../lib/queries.js'
import { MoistureChart, ReadingChart, WaterUsageChart } from '../components/charts.jsx'
import { CountUp, ErrorBox, Loading, PageHeader, Panel, Reveal, Segmented, Tilt } from '../components/ui.jsx'

function Stat({ icon: Icon, label, value, unit, digits = 0 }) {
  return (
    <Tilt className="h-full rounded-[var(--radius-panel)]" max={5}>
      <div className="h-full rounded-[var(--radius-panel)] border border-line bg-surface p-5">
        <div className="flex items-center gap-2 text-ink-3">
          <Icon className="size-4" aria-hidden />
          <span className="text-sm">{label}</span>
        </div>
        <p className="mt-3 flex items-baseline gap-1.5">
          <CountUp value={value} digits={digits} className="text-[2.4rem] font-semibold leading-none tracking-tight" />
          {unit && <span className="text-base font-semibold text-ink-3">{unit}</span>}
        </p>
      </div>
    </Tilt>
  )
}

function FieldMoisture({ field, hours, rule, color }) {
  const readings = useFieldReadings(field.id, hours)
  return (
    <Panel
      title={
        <span className="flex items-center gap-2">
          <span className="size-2.5 rounded-full" style={{ background: color }} aria-hidden />
          {field.name}
        </span>
      }
    >
      {readings.isLoading ? (
        <Loading />
      ) : readings.error ? (
        <ErrorBox error={readings.error} onRetry={readings.refetch} />
      ) : (
        <MoistureChart readings={readings.data} rule={rule} height={200} />
      )}
    </Panel>
  )
}

export default function Analytics() {
  const { t, fmt } = useI18n()
  const [days, setDays] = useState(7)
  const hours = days * 24
  const fields = useFields()
  const dash = useDashboard()
  const water = useWaterUsage(days)
  const events = useEvents({ limit: 1000 })
  const waits = useDecisions({ outcome: 'postpone', limit: 1000 })
  const applied = useFertilizerApps({ status: 'applied' })
  const devices = useDevices()
  const device = devices.data?.[0]
  const air = useDeviceReadings(device?.id, hours)

  const list = useMemo(() => [...(fields.data || [])].sort((a, b) => a.id - b.id), [fields.data])
  const ids = list.map((f) => f.id)
  const colorOf = (id) => fieldColor(id, ids)
  const from = useMemo(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (days - 1)).getTime()
  }, [days])
  const inRange = (iso) => iso && new Date(iso).getTime() >= from
  const runs = (events.data || []).filter((e) => inRange(e.started_at)).length
  const rainWaits = (waits.data || []).filter((d) => inRange(d.decided_at)).length
  const doses = (applied.data || []).filter((a) => inRange(a.applied_date)).length
  const total = water.data?.total_l ?? 0
  const totals = (water.data?.totals || []).filter((r) => r.water_l > 0)
  const maxField = Math.max(...totals.map((r) => r.water_l), 0.0001)

  return (
    <div className="space-y-6">
      <PageHeader title={t('analytics.title')} text={t('analytics.text')}>
        <Segmented
          label="analytics-range"
          value={days}
          onChange={setDays}
          options={[
            { value: 7, label: t('time.last7d') },
            { value: 30, label: t('time.last30d') },
          ]}
        />
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Reveal>
          <Stat icon={Droplets} label={t('analytics.water')} value={water.data ? total : null} digits={1} unit={t('units.l')} />
        </Reveal>
        <Reveal delay={0.05}>
          <Stat icon={Power} label={t('analytics.runs')} value={events.data ? runs : null} />
        </Reveal>
        <Reveal delay={0.1}>
          <Stat icon={CloudRain} label={t('analytics.rainWaits')} value={waits.data ? rainWaits : null} />
        </Reveal>
        <Reveal delay={0.15}>
          <Stat icon={Leaf} label={t('analytics.doses')} value={applied.data ? doses : null} />
        </Reveal>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Reveal className="lg:col-span-8">
          <Panel title={t('analytics.waterDaily')} className="h-full">
            {water.isLoading ? (
              <Loading />
            ) : water.error ? (
              <ErrorBox error={water.error} onRetry={water.refetch} />
            ) : (
              <WaterUsageChart daily={water.data.daily} fields={list} days={days} colorOf={colorOf} height={260} />
            )}
            <p className="mt-3 text-[0.8rem] text-ink-3">{t('irrigation.estimateNote')}</p>
          </Panel>
        </Reveal>
        <Reveal className="lg:col-span-4" delay={0.06}>
          <Panel title={t('analytics.waterByField')} className="h-full">
            {totals.length ? (
              <ul className="space-y-5">
                {totals.map((r) => (
                  <li key={r.field}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
                        <span className="size-2.5 shrink-0 rounded-full" style={{ background: colorOf(r.field) }} aria-hidden />
                        <span className="truncate">{r.field_name}</span>
                      </span>
                      <span className="num font-semibold text-ink">
                        {fmt.num(r.water_l, 2)} {t('units.l')}
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink/[0.06]" dir="ltr">
                      <div className="h-full rounded-full" style={{ width: `${(r.water_l / maxField) * 100}%`, background: colorOf(r.field) }} />
                    </div>
                    <p className="mt-1 text-[0.78rem] text-ink-3">
                      {t('analytics.share', { pct: fmt.num(total ? (r.water_l / total) * 100 : 0, 0) })}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-8 text-center text-ink-3">{t('common.noData')}</p>
            )}
          </Panel>
        </Reveal>
      </div>

      <section className="space-y-4">
        <h2 className="text-[1.3rem] font-semibold">{t('analytics.moisture')}</h2>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 2xl:grid-cols-3">
          {list.map((f, i) => (
            <Reveal key={f.id} delay={i * 0.05}>
              <FieldMoisture field={f} hours={hours} rule={dash.data?.fields?.find((x) => x.id === f.id)?.irrigation_rule} color={colorOf(f.id)} />
            </Reveal>
          ))}
        </div>
      </section>

      {device && (
        <section className="space-y-4">
          <h2 className="text-[1.3rem] font-semibold">{t('analytics.air')}</h2>
          {air.isLoading ? (
            <Loading />
          ) : air.error ? (
            <ErrorBox error={air.error} onRetry={air.refetch} />
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <Panel>
                <ReadingChart rows={air.data} dataKey="temperature_c" unit={t('units.c')} title={t('dash.temperature')} color="#e0641f" />
              </Panel>
              <Panel>
                <ReadingChart
                  rows={air.data}
                  dataKey="humidity_pct"
                  unit="%"
                  title={t('dash.humidity')}
                  color="#257de0"
                  digits={0}
                  domain={[0, 100]}
                />
              </Panel>
              <Panel>
                <ReadingChart rows={air.data} dataKey="light_lux" unit={t('units.lux')} title={t('dash.light')} color="#b77d00" digits={0} />
              </Panel>
              <Panel>
                <ReadingChart
                  rows={air.data}
                  dataKey="reservoir_level_pct"
                  unit="%"
                  title={t('analytics.tank')}
                  color="#157a91"
                  digits={0}
                  domain={[0, 100]}
                />
              </Panel>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
