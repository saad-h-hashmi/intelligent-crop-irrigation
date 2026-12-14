// Weather: the rain forecast and what it means for watering right now, conditions outside and at the
// prototype, and the next 48 hours.
import { CloudRain, CloudSun, Droplets, RefreshCw, Sun, Thermometer } from 'lucide-react'
import clsx from 'clsx'
import { useI18n } from '../i18n/index.jsx'
import { fieldState } from '../lib/fieldState.js'
import { settingsMap, useDashboard, useRefreshWeather, useSystemSettings, useWeather } from '../lib/queries.js'
import { useStateText } from '../components/field.jsx'
import { ForecastCharts } from '../components/charts.jsx'
import { Button, ErrorBox, Loading, PageHeader, Panel, RainOverlay, Reveal, StatusPill, useToast } from '../components/ui.jsx'
import Stage3D from '../components/Stage3D.jsx'

/** The forecast as a 3D landscape, with today's headline numbers on a glass card. */
function SkyHero({ w, sig, hours, rain, known, waits }) {
  const { t, fmt } = useI18n()
  const now = Date.now()
  const next = (w?.forecast || []).filter((x) => {
    const at = new Date(x.valid_for).getTime()
    return at >= now - 3600e3 && at <= now + hours * 3600e3
  })
  const probs = next.map((x) => x.rain_probability_pct).filter((x) => x !== null && x !== undefined)
  const prob = probs.length ? Math.max(...probs) : null
  const rainingNow = (w?.current?.rain_mm ?? 0) > 0
  const temp = w?.current?.temperature_c
  // without a forecast, say so instead of guessing "dry"
  const sky = rainingNow ? 'skyRaining' : !known ? 'notUpdated' : waits ? 'skyRainExpected' : (prob ?? 0) >= 40 || rain > 0 ? 'skyShowers' : 'skyDry'
  const placeholder = <div className="h-full w-full bg-gradient-to-b from-[#8fb8da] to-[#dbe9f1]" />
  return (
    <Stage3D
      scene="sky"
      hideWhenOff
      rainNextMm={known ? rain : 0}
      threshold={sig}
      rainingNow={rainingNow}
      probability={prob}
      hour={new Date().getHours()}
      fallback={placeholder}
      className="relative block h-[300px] overflow-hidden rounded-[var(--radius-panel)] border border-line bg-[#dbe6ee] sm:h-[360px]"
      caption={
        <div className="pointer-events-none absolute start-4 top-4 rounded-2xl border border-white/60 bg-white/75 px-4 py-3 shadow-[0_12px_30px_-18px_rgb(8_48_59/0.6)] backdrop-blur-md sm:start-6 sm:top-6 sm:px-5 sm:py-4">
          <p className="text-sm font-semibold text-ink-2">{t(`weatherPage.${sky}`)}</p>
          <p className="mt-1 flex items-baseline gap-1">
            <span className="num text-[2.6rem] font-semibold leading-none tracking-tight text-ink">
              {temp === null || temp === undefined ? '–' : fmt.num(temp, 0)}
            </span>
            <span className="text-lg font-semibold text-ink-3">{t('units.c')}</span>
          </p>
          <p className="mt-1.5 text-[0.85rem] text-ink-2">
            {known ? t('weatherPage.skyRain', { mm: fmt.num(rain, 1), hours }) : t('weatherPage.unknownText')}
            {prob !== null ? <span className="block text-ink-3">{t('weatherPage.skyChance', { pct: fmt.num(prob, 0) })}</span> : null}
          </p>
        </div>
      }
    />
  )
}

function FieldNow({ f }) {
  const st = fieldState(f)
  const text = useStateText(f, st)
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
      <span className="font-semibold text-ink">{f.name}</span>
      <StatusPill tone={st.tone} icon={st.key === 'onHold' ? CloudRain : undefined}>
        {text}
      </StatusPill>
    </li>
  )
}

function Reading({ icon: Icon, label, value, unit }) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-paper text-ink-2">
        <Icon className="size-[18px]" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 text-ink-2">{label}</span>
      <span className="num text-[1.15rem] font-semibold text-ink">
        {value}
        {unit && <span className="ms-1 text-[0.8rem] font-normal text-ink-3">{unit}</span>}
      </span>
    </div>
  )
}

export default function Weather() {
  const { t, fmt } = useI18n()
  const toast = useToast()
  const weather = useWeather(48)
  const dash = useDashboard()
  const refresh = useRefreshWeather()
  const s = settingsMap(useSystemSettings().data)
  const w = weather.data
  const sig = s.significant_rain_mm ?? w?.significant_rain_mm ?? 10
  const hours = s.rain_forecast_hours ?? w?.rain_next_hours ?? 24
  const wait = s.postpone_hours ?? 24
  const rain = w?.rain_next_mm
  const known = rain !== null && rain !== undefined
  const waits = known && rain >= sig
  const scaleMax = Math.max(sig * 2, known ? rain * 1.15 : 0, 1)
  const device = dash.data?.devices?.[0]
  const latest = device?.latest

  const doRefresh = async () => {
    try {
      await refresh.mutateAsync()
      toast(t('weatherPage.refreshed'))
    } catch {
      toast(t('weatherPage.refreshFailed'), 'bad')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title={t('weatherPage.title')} text={t('weatherPage.text')}>
        <span className="text-sm text-ink-3">
          {w?.last_fetched_at ? t('weatherPage.updated', { ago: fmt.relative(w.last_fetched_at) }) : t('weatherPage.notUpdated')}
        </span>
        <Button variant="secondary" icon={RefreshCw} loading={refresh.isPending} onClick={doRefresh}>
          {t('weatherPage.refresh')}
        </Button>
      </PageHeader>

      {weather.isLoading ? (
        <Loading />
      ) : weather.error ? (
        <ErrorBox error={weather.error} onRetry={weather.refetch} />
      ) : (
        <>
          <Reveal>
            <SkyHero w={w} sig={sig} hours={hours} rain={rain} known={known} waits={waits} />
          </Reveal>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* the rain rule, applied to today's forecast */}
            <Reveal className="lg:col-span-7">
              <section
                className={clsx(
                  'relative h-full overflow-hidden rounded-[var(--radius-panel)] border p-5 sm:p-6',
                  waits ? 'border-canal-200 bg-canal-50' : 'border-line bg-surface',
                )}
              >
                {waits && <RainOverlay strength={0.9} />}
                <div className="relative">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <h2 className="text-[1.15rem] font-semibold text-ink">{t('weatherPage.rainTitle')}</h2>
                    {known && (
                      <StatusPill tone={waits ? 'rain' : 'good'} icon={waits ? CloudRain : undefined}>
                        {waits ? t('weatherPage.waits') : t('weatherPage.goesAhead')}
                      </StatusPill>
                    )}
                  </div>
                  <p className="mt-4 flex items-baseline gap-2">
                    <span className="num text-[3.6rem] font-semibold leading-none tracking-tight">{known ? fmt.num(rain, 1) : '–'}</span>
                    <span className="text-lg font-semibold text-ink-3">{t('units.mm')}</span>
                    <span className="ms-1 text-ink-3">{t('dash.rainNext', { hours })}</span>
                  </p>
                  {known && (
                    <div className="mt-6" dir="ltr">
                      <div className="relative">
                        <div className="h-3 overflow-hidden rounded-full bg-canal/15">
                          <div
                            className="h-full rounded-full bg-canal transition-[width] duration-700"
                            style={{ width: `${Math.min(100, (rain / scaleMax) * 100)}%` }}
                          />
                        </div>
                        <span
                          className="absolute -top-1 h-5 w-0.5 rounded bg-ink/60"
                          style={{ left: `calc(${(sig / scaleMax) * 100}% - 1px)` }}
                          aria-hidden
                        />
                      </div>
                      <div className="relative mt-1.5 h-4">
                        <span
                          className="absolute -translate-x-1/2 whitespace-nowrap text-[0.75rem] font-semibold text-ink-2"
                          style={{ left: `${(sig / scaleMax) * 100}%` }}
                        >
                          {fmt.num(sig, 0)} {t('units.mm')}
                        </span>
                      </div>
                    </div>
                  )}
                  <p className="mt-3 max-w-2xl text-ink-2">
                    {!known
                      ? t('weatherPage.unknownText')
                      : waits
                        ? t('weatherPage.waitsText', { mm: fmt.num(rain, 1), hours, sig: fmt.num(sig, 0), wait })
                        : t('weatherPage.aheadText', { mm: fmt.num(rain, 1), hours, sig: fmt.num(sig, 0) })}
                  </p>
                  {!!dash.data?.fields?.length && (
                    <div className="mt-6 border-t border-line pt-5">
                      <h3 className="mb-3 text-sm font-semibold text-ink-3">{t('weatherPage.perField')}</h3>
                      <ul className="divide-y divide-line">
                        {dash.data.fields.map((f) => (
                          <FieldNow key={f.id} f={f} />
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </section>
            </Reveal>

            {/* conditions: forecast outside, sensors at the prototype */}
            <Reveal className="lg:col-span-5" delay={0.06}>
              <Panel className="h-full" title={t('weatherPage.outside')} action={<CloudSun className="size-5 text-canal" aria-hidden />}>
                <div className="space-y-4">
                  <Reading
                    icon={Thermometer}
                    label={t('dash.temperature')}
                    value={w?.current?.temperature_c === null || w?.current?.temperature_c === undefined ? '–' : fmt.num(w.current.temperature_c, 1)}
                    unit={t('units.c')}
                  />
                  <Reading
                    icon={Droplets}
                    label={t('dash.humidity')}
                    value={w?.current?.humidity_pct === null || w?.current?.humidity_pct === undefined ? '–' : fmt.num(w.current.humidity_pct, 0)}
                    unit="%"
                  />
                  <Reading
                    icon={CloudRain}
                    label={t('weatherPage.rainNow')}
                    value={w?.current?.rain_mm === null || w?.current?.rain_mm === undefined ? '–' : fmt.num(w.current.rain_mm, 1)}
                    unit={t('units.mm')}
                  />
                </div>
                <h3 className="mb-4 mt-7 border-t border-line pt-5 text-[1.05rem] font-semibold text-ink">{t('weatherPage.prototype')}</h3>
                <div className="space-y-4">
                  <Reading
                    icon={Thermometer}
                    label={t('dash.temperature')}
                    value={latest?.temperature_c === null || latest?.temperature_c === undefined ? '–' : fmt.num(latest.temperature_c, 1)}
                    unit={t('units.c')}
                  />
                  <Reading
                    icon={Droplets}
                    label={t('dash.humidity')}
                    value={latest?.humidity_pct === null || latest?.humidity_pct === undefined ? '–' : fmt.num(latest.humidity_pct, 0)}
                    unit="%"
                  />
                  <Reading
                    icon={Sun}
                    label={t('dash.light')}
                    value={latest?.light_lux === null || latest?.light_lux === undefined ? '–' : fmt.num(latest.light_lux, 0)}
                    unit={t('units.lux')}
                  />
                </div>
              </Panel>
            </Reveal>
          </div>

          <Reveal>
            <Panel title={t('weatherPage.next48')}>
              <ForecastCharts forecast={w?.forecast || []} height={200} />
            </Panel>
          </Reveal>
          {w?.location && <p className="text-sm text-ink-3">{t('weatherPage.source', { place: w.location })}</p>}
        </>
      )}
    </div>
  )
}
