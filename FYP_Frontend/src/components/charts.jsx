// Charts: thin marks, hairline grid, legend for two or more series, hover tooltips (values first),
// and a table view for every chart. Field colours come from the fixed, colour-blind-safe order.
import { useMemo, useState } from 'react'
import {
  Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { Table2, BarChart3, Droplets } from 'lucide-react'
import { useI18n } from '../i18n/index.jsx'
import { Empty } from './ui.jsx'

const AXIS = { stroke: '#bfcabd', tick: { fill: '#74867d', fontSize: 12, fontFamily: 'Instrument Sans Variable, sans-serif' }, tickLine: false }
const GRID = <CartesianGrid stroke="#e4e9e2" vertical={false} />

export function Legend({ items }) {
  if (!items || items.length < 2) return null
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-ink-2">
      {items.map((i) => (
        <li key={i.key} className="flex items-center gap-2">
          {i.line ? <span className="h-0.5 w-4 rounded" style={{ background: i.color }} aria-hidden /> : <span className="size-3 rounded-[3px]" style={{ background: i.color }} aria-hidden />}
          {i.label}
        </li>
      ))}
    </ul>
  )
}

/** Title row + legend + "show as table" switch around any chart. */
export function ChartFrame({ title, subtitle, legend, table, children, height = 260, actions }) {
  const { t } = useI18n()
  const [asTable, setAsTable] = useState(false)
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {title && <h3 className="text-base font-semibold text-ink">{title}</h3>}
          {subtitle && <p className="text-sm text-ink-3">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          {actions}
          {table && (
            <button onClick={() => setAsTable((v) => !v)} className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.8rem] font-semibold text-ink-2 hover:bg-ink/5 hover:text-ink" aria-pressed={asTable}>
              {asTable ? <BarChart3 className="size-3.5" aria-hidden /> : <Table2 className="size-3.5" aria-hidden />}
              {asTable ? t('common.showChart') : t('common.showTable')}
            </button>
          )}
        </div>
      </div>
      {!asTable && <Legend items={legend} />}
      {asTable && table ? (
        <div className="max-h-[320px] overflow-auto rounded-xl border border-line">{table}</div>
      ) : (
        <div dir="ltr" style={{ height }} className="w-full">
          {children}
        </div>
      )}
    </div>
  )
}

export function DataTable({ columns, rows }) {
  return (
    <table className="w-full text-sm">
      <thead className="sticky top-0 bg-paper text-ink-2">
        <tr>
          {columns.map((c) => (
            <th key={c.key} className="px-3 py-2 text-start font-semibold">
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-t border-line">
            {columns.map((c) => (
              <td key={c.key} className="tnum px-3 py-2 text-ink">
                {c.render ? c.render(r) : r[c.key]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Tooltip: the value is the strong part, the label is quiet; each series keyed with a short line. */
export function TooltipBox({ active, payload, label, labelFormat, valueFormat, unit }) {
  if (!active || !payload?.length) return null
  return (
    <div className="min-w-36 rounded-xl border border-line bg-surface px-3 py-2 shadow-lift" dir="auto">
      <p className="mb-1 text-[0.75rem] text-ink-3">{labelFormat ? labelFormat(label) : label}</p>
      {payload
        .filter((p) => p.value !== null && p.value !== undefined)
        .map((p) => (
          <p key={p.dataKey} className="flex items-center gap-2 text-sm">
            <span className="h-0.5 w-3 rounded" style={{ background: p.color || p.stroke || p.fill }} aria-hidden />
            <span className="num font-semibold text-ink">
              {valueFormat ? valueFormat(p.value) : p.value}
              {unit ? ` ${unit}` : ''}
            </span>
            {payload.length > 1 && <span className="text-ink-3">{p.name}</span>}
          </p>
        ))}
    </div>
  )
}

/** Litres per day, stacked by field. */
export function WaterUsageChart({ daily = [], fields = [], days = 7, height = 240, colorOf }) {
  const { t, fmt } = useI18n()
  const data = useMemo(() => {
    const byDate = new Map()
    const today = new Date()
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      byDate.set(key, { date: key })
    }
    for (const r of daily) {
      const row = byDate.get(r.date)
      if (row) row[`f${r.field}`] = (row[`f${r.field}`] || 0) + r.water_l
    }
    return [...byDate.values()]
  }, [daily, days])
  if (!daily.some((r) => r.water_l > 0)) return <Empty icon={Droplets}>{t('dash.noWaterYet')}</Empty>
  const legend = fields.map((f) => ({ key: f.id, label: f.name, color: colorOf(f.id) }))
  const table = (
    <DataTable
      columns={[
        { key: 'date', label: t('common.date'), render: (r) => fmt.date(r.date, { weekday: 'short', day: 'numeric', month: 'short' }) },
        ...fields.map((f) => ({ key: `f${f.id}`, label: f.name, render: (r) => (r[`f${f.id}`] ? `${fmt.num(r[`f${f.id}`], 2)} ${t('units.l')}` : '–') })),
      ]}
      rows={data}
    />
  )
  return (
    <ChartFrame legend={legend} table={table} height={height}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap="28%">
          {GRID}
          <XAxis dataKey="date" {...AXIS} tickFormatter={(v) => fmt.weekday(v)} />
          <YAxis {...AXIS} axisLine={false} allowDecimals={false} width={40} />
          <Tooltip cursor={{ fill: 'rgb(19 38 31 / 0.04)' }} content={<TooltipBox labelFormat={(v) => fmt.date(v, { weekday: 'long', day: 'numeric', month: 'short' })} valueFormat={(v) => fmt.num(v, 2)} unit={t('units.l')} />} />
          {fields.map((f, i) => (
            <Bar key={f.id} dataKey={`f${f.id}`} name={f.name} stackId="w" fill={colorOf(f.id)} maxBarSize={24} stroke="#ffffff" strokeWidth={2} radius={i === fields.length - 1 ? [4, 4, 0, 0] : 0} isAnimationActive />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}

/** Soil moisture over time, with the stage's watering band (trigger to target) and the minimum line. */
export function MoistureChart({ readings = [], rule, events = [], height = 260 }) {
  const { t, fmt } = useI18n()
  const data = readings.filter((r) => r.moisture_pct !== null).map((r) => ({ t: new Date(r.time).getTime(), m: r.moisture_pct }))
  const table = (
    <DataTable
      columns={[
        { key: 't', label: t('common.time'), render: (r) => fmt.dateTime(r.t) },
        { key: 'm', label: t('field.moisture'), render: (r) => `${fmt.num(r.m, 1)}%` },
      ]}
      rows={[...data].reverse()}
    />
  )
  if (!data.length) return <p className="py-10 text-center text-ink-3">{t('common.noData')}</p>
  const span = data[data.length - 1].t - data[0].t
  const tick = (v) => (span > 36 * 3600e3 ? fmt.date(v, { weekday: 'short', day: 'numeric' }) : fmt.time(v))
  return (
    <ChartFrame table={table} height={height}>
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
          {GRID}
          {rule && <ReferenceArea y1={rule.moisture_trigger_pct} y2={rule.moisture_target_pct} fill="#157a91" fillOpacity={0.07} ifOverflow="extendDomain" />}
          {rule && <ReferenceLine y={rule.moisture_trigger_pct} stroke="#e8a317" strokeWidth={1} label={{ value: t('field.trigger', { pct: rule.moisture_trigger_pct }), position: 'insideBottomRight', fill: '#8a5a00', fontSize: 11 }} />}
          {rule && <ReferenceLine y={rule.moisture_min_pct} stroke="#d23b3b" strokeWidth={1} label={{ value: t('field.min', { pct: rule.moisture_min_pct }), position: 'insideTopRight', fill: '#a12424', fontSize: 11 }} />}
          {events.map((e) => (
            <ReferenceLine key={e.id} x={new Date(e.started_at).getTime()} stroke="#5fb7cc" strokeWidth={1} />
          ))}
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} scale="time" {...AXIS} tickFormatter={tick} minTickGap={40} />
          <YAxis {...AXIS} axisLine={false} domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} width={46} tickFormatter={(v) => `${v}%`} />
          <Tooltip content={<TooltipBox labelFormat={(v) => fmt.dateTime(v)} valueFormat={(v) => `${fmt.num(v, 1)}%`} />} />
          <Area type="monotone" dataKey="m" stroke="none" fill="#157a91" fillOpacity={0.1} isAnimationActive={false} />
          <Line type="monotone" dataKey="m" name={t('field.moisture')} stroke="#157a91" strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}

/** One reading over time (temperature, humidity, light or tank level): one series, one axis. */
export function ReadingChart({ rows = [], dataKey, unit, color = '#157a91', domain, height = 200, digits = 1, title }) {
  const { t, fmt } = useI18n()
  const data = rows.filter((r) => r[dataKey] !== null && r[dataKey] !== undefined).map((r) => ({ t: new Date(r.time).getTime(), v: r[dataKey] }))
  const table = (
    <DataTable
      columns={[
        { key: 't', label: t('common.time'), render: (r) => fmt.dateTime(r.t) },
        { key: 'v', label: title || t('common.value'), render: (r) => `${fmt.num(r.v, digits)} ${unit}` },
      ]}
      rows={[...data].reverse()}
    />
  )
  if (!data.length) return <p className="py-8 text-center text-ink-3">{t('common.noData')}</p>
  const span = data[data.length - 1].t - data[0].t
  const tick = (v) => (span > 36 * 3600e3 ? fmt.date(v, { weekday: 'short', day: 'numeric' }) : fmt.time(v))
  return (
    <ChartFrame title={title} table={table} height={height}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          {GRID}
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} scale="time" {...AXIS} tickFormatter={tick} minTickGap={40} />
          <YAxis {...AXIS} axisLine={false} domain={domain || ['auto', 'auto']} width={50} tickFormatter={(v) => fmt.num(v, 0)} />
          <Tooltip content={<TooltipBox labelFormat={(v) => fmt.dateTime(v)} valueFormat={(v) => fmt.num(v, digits)} unit={unit} />} />
          <Line type="monotone" dataKey="v" name={title} stroke={color} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  )
}

/** Hourly forecast: temperature as a line, rain as bars, in two separate charts (never two y-axes). */
export function ForecastCharts({ forecast = [], height = 180 }) {
  const { t, fmt } = useI18n()
  const data = forecast.map((w) => ({ t: new Date(w.valid_for).getTime(), temp: w.temperature_c, rain: w.rain_mm || 0, chance: w.rain_probability_pct }))
  if (!data.length) return <p className="py-8 text-center text-ink-3">{t('dash.rainUnknown')}</p>
  const tick = (v) => fmt.time(v)
  const table = (
    <DataTable
      columns={[
        { key: 't', label: t('common.time'), render: (r) => fmt.dateTime(r.t) },
        { key: 'temp', label: t('dash.temperature'), render: (r) => `${fmt.num(r.temp, 1)} ${t('units.c')}` },
        { key: 'rain', label: t('dash.rain'), render: (r) => `${fmt.num(r.rain, 1)} ${t('units.mm')}` },
        { key: 'chance', label: '%', render: (r) => (r.chance === null || r.chance === undefined ? '–' : `${fmt.num(r.chance, 0)}%`) },
      ]}
      rows={data}
    />
  )
  return (
    <div className="space-y-6">
      <ChartFrame title={t('dash.rain')} subtitle={t('units.mm')} table={table} height={height}>
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            {GRID}
            <XAxis dataKey="t" {...AXIS} tickFormatter={tick} minTickGap={36} />
            <YAxis {...AXIS} axisLine={false} width={40} allowDecimals={false} domain={[0, (max) => Math.max(1, Math.ceil(max))]} />
            <Tooltip cursor={{ fill: 'rgb(19 38 31 / 0.04)' }} content={<TooltipBox labelFormat={(v) => fmt.dateTime(v)} valueFormat={(v) => fmt.num(v, 1)} unit={t('units.mm')} />} />
            <Bar dataKey="rain" name={t('dash.rain')} fill="#257de0" maxBarSize={16} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartFrame>
      <ChartFrame title={t('dash.temperature')} subtitle={t('units.c')} height={height}>
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            {GRID}
            <XAxis dataKey="t" {...AXIS} tickFormatter={tick} minTickGap={36} />
            <YAxis {...AXIS} axisLine={false} width={40} domain={['auto', 'auto']} />
            <Tooltip content={<TooltipBox labelFormat={(v) => fmt.dateTime(v)} valueFormat={(v) => fmt.num(v, 1)} unit={t('units.c')} />} />
            <Line type="monotone" dataKey="temp" name={t('dash.temperature')} stroke="#f47230" strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} />
          </LineChart>
        </ResponsiveContainer>
      </ChartFrame>
    </div>
  )
}
