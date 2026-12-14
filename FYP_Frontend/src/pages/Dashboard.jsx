import { useNavigate, Link } from 'react-router-dom'
import { CloudRain, Droplets, Gauge, Plus, Rotate3d, Sun, Thermometer, Waves } from 'lucide-react'
import clsx from 'clsx'
import { useI18n } from '../i18n/index.jsx'
import { useAuth } from '../lib/auth.jsx'
import { useDashboard, useDecisions } from '../lib/queries.js'
import { fieldColor, tankTone } from '../lib/fieldState.js'
import { potsFromFields, tankFromDevice } from '../lib/twinData.js'
import Twin, { use3DSetting } from '../components/Twin.jsx'
import { FieldPlot } from '../components/field.jsx'
import { AlertItem, DecisionItem, FertilizerItem } from '../components/rows.jsx'
import { WaterUsageChart } from '../components/charts.jsx'
import { Button, CountUp, Empty, ErrorBox, Loading, Meter, Panel, RainOverlay, Reveal, StatusPill, Tilt } from '../components/ui.jsx'
import { useWaterUsage } from '../lib/queries.js'

function greeting(t) {
  const h = new Date().getHours()
  return h < 12 ? t('time.goodMorning') : h < 17 ? t('time.goodAfternoon') : t('time.goodEvening')
}

function TankCard({ device }) {
  const { t, fmt } = useI18n()
  const level = device?.latest?.reservoir_level_pct
  const tone = tankTone(level, device)
  if (!device) {
    return (
      <Panel title={t('dash.tank')} action={<Waves className="size-5 text-canal" aria-hidden />}>
        <p className="font-semibold text-ink">{t('dash.tankNoDevice')}</p>
        <p className="mt-1 text-sm text-ink-2">{t('dash.tankNoDeviceText')}</p>
        <Link to="/app/settings" className="mt-3 inline-block text-sm font-semibold text-canal-deep underline underline-offset-2">
          {t('nav.settings')}
        </Link>
      </Panel>
    )
  }
  return (
    <Panel title={t('dash.tank')} action={<Waves className="size-5 text-canal" aria-hidden />}>
      {device.reservoir_calibrated && level !== null && level !== undefined ? (
        <>
          <p className="flex items-baseline gap-1">
            <CountUp value={level} className="text-[3rem] font-semibold leading-none tracking-tight" />
            <span className="text-xl font-semibold text-ink-3">%</span>
          </p>
          {device.latest?.reservoir_litres !== null && device.latest?.reservoir_litres !== undefined && (
            <p className="mt-1 text-ink-2">{t('dash.tankLitres', { l: fmt.num(device.latest.reservoir_litres, 1) })}</p>
          )}
          <Meter
            className="mt-4"
            height="h-3"
            value={level}
            tone={tone === 'good' ? 'water' : tone}
            label={t('dash.tank')}
            markers={[
              { at: device.low_level_pct, label: 'low' },
              { at: device.critical_level_pct, label: 'critical' },
            ]}
          />
          <p className="mt-2.5 text-[0.8rem] text-ink-3">{t('dash.tankLowAt', { low: device.low_level_pct, critical: device.critical_level_pct })}</p>
          {tone !== 'good' && (
            <StatusPill tone={tone} className="mt-3">
              {tone === 'bad' ? t('alerts.title.reservoir_critical') : t('alerts.title.reservoir_low')}
            </StatusPill>
          )}
        </>
      ) : (
        <div>
          <p className="font-semibold text-ink">{t('dash.tankNotSet')}</p>
          <p className="mt-1 text-sm text-ink-2">{t('dash.tankNotSetText')}</p>
          <Link to="/app/settings" className="mt-3 inline-block text-sm font-semibold text-canal-deep underline underline-offset-2">
            {t('nav.settings')}
          </Link>
        </div>
      )}
    </Panel>
  )
}

function AirCard({ device }) {
  const { t, fmt } = useI18n()
  const l = device?.latest
  const rows = [
    { icon: Thermometer, label: t('dash.temperature'), value: l?.temperature_c, unit: t('units.c'), digits: 1 },
    { icon: Droplets, label: t('dash.humidity'), value: l?.humidity_pct, unit: '%', digits: 0 },
    { icon: Sun, label: t('dash.light'), value: l?.light_lux, unit: t('units.lux'), digits: 0 },
  ]
  return (
    <Panel title={t('dash.air')}>
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
            <span className="flex size-9 items-center justify-center rounded-xl bg-mist text-ink-2">
              <r.icon className="size-4" aria-hidden />
            </span>
            <span className="flex-1 text-ink-2">{r.label}</span>
            <span className="flex items-baseline gap-1">
              <span className="num text-[1.35rem] font-semibold leading-none">{fmt.num(r.value, r.digits)}</span>
              <span className="text-[0.8rem] font-semibold text-ink-3">{r.unit}</span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function RainCard({ weather }) {
  const { t, fmt } = useI18n()
  const mm = weather?.rain_next_mm
  const sig = weather?.significant_rain_mm ?? 10
  const known = mm !== null && mm !== undefined
  const willWait = known && mm >= sig
  return (
    <Panel
      className="h-full"
      decor={known && mm > 0 ? <RainOverlay strength={willWait ? 1.2 : 0.6} /> : null}
      title={t('dash.rain')}
      action={<CloudRain className={clsx('size-5', willWait ? 'text-canal' : 'text-ink-3')} aria-hidden />}
    >
      {known ? (
        <>
          <p className="flex items-baseline gap-1.5">
            <CountUp value={mm} digits={1} className="text-[2.4rem] font-semibold leading-none tracking-tight" />
            <span className="text-lg font-semibold text-ink-3">{t('units.mm')}</span>
            <span className="ms-2 text-sm text-ink-3">{t('dash.rainNext', { hours: weather.rain_next_hours })}</span>
          </p>
          <Meter
            className="mt-4"
            value={Math.min(100, (mm / (sig * 2)) * 100)}
            tone={willWait ? 'water' : 'neutral'}
            markers={[{ at: 50, label: `${sig} mm` }]}
            label={t('dash.rain')}
          />
          <p className="mt-2.5 text-[0.8rem] text-ink-3">{t('dash.rainRule', { mm: fmt.num(sig, 0) })}</p>
          {willWait && (
            <StatusPill tone="rain" className="mt-3">
              {t('dash.rainWillWait')}
            </StatusPill>
          )}
          {!willWait && mm === 0 && <p className="mt-3 text-sm font-semibold text-ink-2">{t('dash.rainNone')}</p>}
        </>
      ) : (
        <p className="text-sm text-ink-2">{t('dash.rainUnknown')}</p>
      )}
    </Panel>
  )
}

export default function Dashboard() {
  const i18n = useI18n()
  const { t, fmt, lang } = i18n
  const { user } = useAuth()
  const navigate = useNavigate()
  const dash = useDashboard()
  const decisions = useDecisions({ limit: 5 })
  const water = useWaterUsage(7)
  const three = use3DSetting()

  if (dash.isPending) return <Loading />
  if (dash.isError) return <ErrorBox error={dash.error} onRetry={() => dash.refetch()} />

  const d = dash.data
  const device = d.devices[0]
  const fields = d.fields
  const ids = fields.map((f) => f.id)
  const pots = potsFromFields(fields, i18n)
  const tankInfo = tankFromDevice(device)
  const tank = { ...tankInfo, title: t('dash.tank'), subtitle: tankInfo.litres === null ? '' : `${fmt.num(tankInfo.litres, 1)} ${t('units.l')}` }
  const name = user?.first_name || user?.username || ''

  let summary = t('dash.summaryWaiting')
  if (device?.last_seen_at)
    summary = device.online
      ? t('dash.summaryLive', { ago: fmt.relative(device.last_seen_at) })
      : t('dash.summaryOffline', { ago: fmt.relative(device.last_seen_at) })

  return (
    <div className="space-y-6">
      <Reveal className="flex flex-wrap items-end justify-between gap-4 pt-1">
        <div>
          <h1 className="text-[2.1rem] font-semibold sm:text-[2.6rem]">
            {greeting(t)}
            {name ? `${lang === 'ur' ? '،' : ','} ${name}` : ''}
          </h1>
          <p className="mt-1 flex items-center gap-2 text-ink-2">
            <span className={clsx('size-2 rounded-full', device?.online ? 'bg-good animate-pulse-dot' : 'bg-ink-3')} aria-hidden />
            {summary}
          </p>
        </div>
      </Reveal>

      {/* the live model of the prototype */}
      <Reveal>
        <section
          className="relative h-[340px] overflow-hidden rounded-[var(--radius-panel)] border border-line bg-[#eceee9] sm:h-[440px] lg:h-[540px]"
          aria-label={t('dash.twinTitle')}
        >
          <Twin
            mode="dashboard"
            pots={pots}
            tank={tank}
            online={!!device?.online}
            labels
            onSelectPot={(p) => navigate(`/app/fields/${p.id}`)}
            className="absolute inset-0"
            showToggle
          />
          <div className="pointer-events-none absolute bottom-4 start-4 max-w-[75%] sm:bottom-5 sm:start-6">
            <h2 className="text-[0.95rem] font-semibold text-ink">{t('dash.twinTitle')}</h2>
            <p className="flex items-center gap-1.5 text-[0.8rem] text-ink-3">
              {three.enabled && <Rotate3d className="size-3.5" aria-hidden />} {three.enabled ? t('dash.twinHint') : t('dash.twinHintFlat')}
            </p>
          </div>
        </section>
      </Reveal>

      {/* tank, rain and air */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <Reveal delay={0.05}>
          <Tilt className="h-full rounded-[var(--radius-panel)]" max={4}>
            <TankCard device={device} />
          </Tilt>
        </Reveal>
        <Reveal delay={0.1}>
          <Tilt className="h-full rounded-[var(--radius-panel)]" max={4}>
            <RainCard weather={d.weather} />
          </Tilt>
        </Reveal>
        <Reveal delay={0.15}>
          <Tilt className="h-full rounded-[var(--radius-panel)]" max={4}>
            <AirCard device={device} />
          </Tilt>
        </Reveal>
      </div>

      {/* fields */}
      <section aria-labelledby="fields-title" className="space-y-4">
        <div className="flex items-center justify-between gap-3 pt-2">
          <h2 id="fields-title" className="text-[1.5rem] font-semibold">
            {t('dash.fieldsTitle')}
          </h2>
          <Button size="sm" variant="secondary" icon={Plus} onClick={() => navigate('/app/fields?new=1')}>
            {t('dash.addField')}
          </Button>
        </div>
        {fields.length === 0 ? (
          <Empty
            icon={Gauge}
            action={
              <Button size="sm" icon={Plus} onClick={() => navigate('/app/fields?new=1')}>
                {t('dash.addField')}
              </Button>
            }
          >
            {t('dash.noFields')}
          </Empty>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {fields.map((f, i) => (
              <Reveal key={f.id} delay={i * 0.06}>
                <FieldPlot field={f} color={fieldColor(f.id, ids)} />
              </Reveal>
            ))}
          </div>
        )}
      </section>

      {/* water and decisions */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Reveal className="lg:col-span-7">
          <Panel
            title={t('dash.waterWeek')}
            action={
              <span className="num text-sm font-semibold text-ink-2">{t('dash.waterWeekTotal', { l: fmt.num(d.water_last_7_days.total_l, 1) })}</span>
            }
          >
            {water.data ? (
              <WaterUsageChart daily={water.data.daily} fields={fields} colorOf={(id) => fieldColor(id, ids)} />
            ) : water.isError ? (
              <ErrorBox error={water.error} onRetry={() => water.refetch()} />
            ) : (
              <Loading />
            )}
          </Panel>
        </Reveal>
        <Reveal className="lg:col-span-5" delay={0.05}>
          <Panel
            title={t('dash.decisionsTitle')}
            action={
              <Link to="/app/irrigation" className="text-sm font-semibold text-canal-deep hover:underline">
                {t('common.viewAll')}
              </Link>
            }
          >
            {decisions.data?.length ? (
              <ul className="divide-y divide-line">
                {decisions.data.map((x) => (
                  <DecisionItem key={x.id} d={x} />
                ))}
              </ul>
            ) : decisions.isPending ? (
              <Loading />
            ) : (
              <Empty>{t('dash.noDecisions')}</Empty>
            )}
          </Panel>
        </Reveal>
      </div>

      {/* fertilizer and alerts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Reveal>
          <Panel
            title={t('dash.fertilizerTitle')}
            action={
              <Link to="/app/fertilizer" className="text-sm font-semibold text-canal-deep hover:underline">
                {t('common.viewAll')}
              </Link>
            }
          >
            {d.fertilizer_due.length ? (
              <ul className="divide-y divide-line">
                {d.fertilizer_due.slice(0, 4).map((a) => (
                  <FertilizerItem key={a.id} a={a} compact />
                ))}
              </ul>
            ) : (
              <Empty>{t('dash.noFertilizer')}</Empty>
            )}
          </Panel>
        </Reveal>
        <Reveal delay={0.05}>
          <Panel
            title={t('dash.alertsTitle')}
            action={
              <Link to="/app/alerts" className="text-sm font-semibold text-canal-deep hover:underline">
                {t('common.viewAll')}
              </Link>
            }
          >
            {d.latest_notifications.length ? (
              <ul className="divide-y divide-line">
                {d.latest_notifications.map((n) => (
                  <AlertItem key={n.id} n={n} compact />
                ))}
              </ul>
            ) : (
              <Empty>{t('dash.noAlerts')}</Empty>
            )}
          </Panel>
        </Reveal>
      </div>
    </div>
  )
}
