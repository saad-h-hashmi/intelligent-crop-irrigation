// Irrigation history: every decision (with its reason), every pump run and every command sent to the ESP32.
// The rain rule sits on top because it is the first thing that decides whether a field is watered.
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, CloudRain, Droplets } from 'lucide-react'
import clsx from 'clsx'
import { useI18n } from '../i18n/index.jsx'
import { fieldState } from '../lib/fieldState.js'
import { useByDay } from '../lib/byDay.js'
import { settingsMap, useCommands, useDashboard, useDecisions, useEvents, useFields, useSystemSettings, useWeather } from '../lib/queries.js'
import { DecisionItem } from '../components/rows.jsx'
import { CommandsTable, EventsTable } from '../components/tables.jsx'
import { Button, Empty, ErrorBox, Loading, PageHeader, Panel, Reveal, Segmented } from '../components/ui.jsx'

const pillSelect =
  'h-9 rounded-full border border-line bg-surface px-3.5 text-sm font-semibold text-ink outline-none transition hover:border-canal-300 focus:border-canal focus:ring-4 focus:ring-canal/15'

function RainRule() {
  const { t, fmt } = useI18n()
  const weather = useWeather(24)
  const dash = useDashboard()
  const s = settingsMap(useSystemSettings().data)
  const sig = s.significant_rain_mm ?? weather.data?.significant_rain_mm ?? 10
  const hours = s.rain_forecast_hours ?? weather.data?.rain_next_hours ?? 24
  const wait = s.postpone_hours ?? 24
  const rain = weather.data?.rain_next_mm
  const onHold = (dash.data?.fields || []).filter((f) => fieldState(f).key === 'onHold').map((f) => f.name)
  const heavy = rain !== null && rain !== undefined && rain >= sig
  return (
    <div className={clsx('relative overflow-hidden rounded-[var(--radius-panel)] border p-5 sm:p-6', heavy ? 'border-canal-200 bg-canal-50' : 'border-line bg-surface')}>
      <div className="flex flex-wrap items-start gap-4">
        <span className={clsx('flex size-11 shrink-0 items-center justify-center rounded-2xl', heavy ? 'bg-canal-deep text-white' : 'bg-info-50 text-canal-deep')}>
          <CloudRain className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 space-y-1.5">
          <h2 className="text-[1.15rem] font-semibold text-ink">{t('irrigation.rainTitle')}</h2>
          <p className="max-w-3xl text-ink-2">{t('irrigation.rainText', { mm: fmt.num(sig, 0), hours, wait })}</p>
          <p className="font-semibold text-ink">
            {rain === null || rain === undefined ? t('irrigation.rainNowUnknown') : t('irrigation.rainNow', { mm: fmt.num(rain, 1), hours })}
            {onHold.length > 0 && <span className="ms-1 font-normal text-ink-2">{t('irrigation.onHold', { fields: onHold.join(', ') })}</span>}
          </p>
        </div>
        <Link to="/app/weather" className="inline-flex items-center gap-1 text-sm font-semibold text-canal-deep hover:underline">
          {t('nav.weather')} <ArrowUpRight className="size-4 rtl:-scale-x-100" aria-hidden />
        </Link>
      </div>
    </div>
  )
}

export default function Irrigation() {
  const { t } = useI18n()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') || 'decisions'
  const field = params.get('field') || ''
  const outcome = params.get('outcome') || ''
  const [limit, setLimit] = useState(60)
  const fields = useFields()
  const decisions = useDecisions({ field, outcome, limit })
  const events = useEvents({ field, limit })
  const commands = useCommands({ field, limit })
  const days = useByDay(decisions.data || [], 'decided_at')

  const setParam = (key, value) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
    setLimit(60)
  }

  const q = { decisions, events, commands }[tab]
  const more = q.data && q.data.length >= limit && limit < 1000

  return (
    <div className="space-y-6">
      <PageHeader title={t('irrigation.title')} text={t('irrigation.text')} />
      <Reveal>
        <RainRule />
      </Reveal>

      <Panel bodyClass="pt-5">
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <Segmented
            label="irrigation-tab"
            value={tab}
            onChange={(v) => setParam('tab', v === 'decisions' ? '' : v)}
            options={[
              { value: 'decisions', label: t('irrigation.tabs.decisions') },
              { value: 'events', label: t('irrigation.tabs.events') },
              { value: 'commands', label: t('irrigation.tabs.commands') },
            ]}
          />
          <div className="ms-auto flex flex-wrap gap-2">
            <select className={pillSelect} value={field} onChange={(e) => setParam('field', e.target.value)} aria-label={t('common.field')}>
              <option value="">{t('irrigation.allFields')}</option>
              {(fields.data || []).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            {tab === 'decisions' && (
              <select className={pillSelect} value={outcome} onChange={(e) => setParam('outcome', e.target.value)} aria-label={t('irrigation.result')}>
                <option value="">{t('irrigation.allOutcomes')}</option>
                {['irrigate', 'postpone', 'not_needed', 'blocked', 'farmer_check'].map((o) => (
                  <option key={o} value={o}>
                    {t(`outcome.${o}`)}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {q.isLoading ? (
          <Loading />
        ) : q.error ? (
          <ErrorBox error={q.error} onRetry={q.refetch} />
        ) : tab === 'decisions' ? (
          days.length ? (
            <div className="space-y-6">
              {days.map((g) => (
                <section key={g.key}>
                  <h3 className="mb-2 text-[0.8rem] font-semibold text-ink-3">{g.label}</h3>
                  <ul className="divide-y divide-line rounded-2xl border border-line px-4 py-3 sm:px-5">
                    {g.items.map((d) => (
                      <DecisionItem key={d.id} d={d} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : (
            <Empty>{t('irrigation.noDecisions')}</Empty>
          )
        ) : tab === 'events' ? (
          events.data?.length ? (
            <>
              <EventsTable events={events.data} />
              <p className="mt-3 text-[0.8rem] text-ink-3">{t('irrigation.estimateNote')}</p>
            </>
          ) : (
            <Empty icon={Droplets}>{t('irrigation.noEvents')}</Empty>
          )
        ) : commands.data?.length ? (
          <CommandsTable commands={commands.data} />
        ) : (
          <Empty>{t('irrigation.noCommands')}</Empty>
        )}

        {more && (
          <div className="mt-6 flex justify-center">
            <Button variant="secondary" onClick={() => setLimit((l) => l + 60)} loading={q.isFetching}>
              {t('common.showMore')}
            </Button>
          </div>
        )}
      </Panel>
    </div>
  )
}
