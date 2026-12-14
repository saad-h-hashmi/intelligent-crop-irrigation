// All fields: one card per pot with its crop, season, moisture and setup checks. Add and edit from here.
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CloudRain, Pencil, Plus, Sprout, Timer } from 'lucide-react'
import { useI18n } from '../i18n/index.jsx'
import { cropKind } from '../i18n/agri.js'
import { fieldColor, fieldState, moistureTone } from '../lib/fieldState.js'
import { useDashboard, useFields } from '../lib/queries.js'
import { CropIcon } from '../components/brand.jsx'
import { useStateText } from '../components/field.jsx'
import { FieldFormModal, daysSince } from '../components/FieldForm.jsx'
import { Button, Empty, ErrorBox, Fact, Loading, Meter, PageHeader, Reveal, StatusPill, Tilt } from '../components/ui.jsx'

function FieldCard({ f, status, color, onEdit }) {
  const { t, fmt, names } = useI18n()
  const st = status ? fieldState(status) : null
  const stateText = useStateText(status || {}, st || { key: 'noReading' })
  const m = status?.moisture?.moisture_pct
  const rule = status?.irrigation_rule
  const rice = cropKind(f.crop_name) === 'rice'
  const day = status?.days_since_planting ?? daysSince(f.planting_date)
  const total = status?.crop?.total_days
  return (
    <Tilt className="h-full rounded-[var(--radius-panel)]" max={4}>
      <article className="group relative h-full rounded-[var(--radius-panel)] border border-line bg-surface p-5 transition duration-300 hover:border-canal-200 hover:shadow-lift sm:p-6">
        <div className="flex flex-wrap items-start gap-4">
          <span className="relative flex size-12 shrink-0 items-center justify-center rounded-2xl bg-leaf-50 text-leaf">
            <CropIcon crop={f.crop_name} />
            <span className="absolute -end-0.5 -top-0.5 size-3 rounded-full ring-2 ring-surface" style={{ background: color }} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold">
              <Link to={`/app/fields/${f.id}`} className="outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:underline">
                {f.name}
              </Link>
            </h2>
            <p className="truncate text-sm text-ink-3">
              {names.crop(f.crop_name)}
              {status?.stage ? `, ${names.stage(status.stage.name)}` : ''}
            </p>
            {st && (
              <StatusPill className="mt-2.5" tone={st.tone} icon={st.key === 'onHold' ? CloudRain : st.key === 'watering' ? Timer : undefined}>
                {stateText}
              </StatusPill>
            )}
          </div>
          <Button size="sm" variant="secondary" icon={Pencil} className="relative z-10" onClick={onEdit}>
            {t('fields.edit')}
          </Button>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
          <Fact label={t('field.moisture')}>
            <span className="num text-[1.05rem] font-semibold">{m === null || m === undefined ? '–' : `${fmt.num(m, 0)}%`}</span>
            <Meter
              className="mt-1.5 max-w-36"
              height="h-1.5"
              value={m}
              tone={st?.key === 'watering' ? 'water' : moistureTone(m, rule)}
              label={t('field.moisture')}
              markers={rule ? [{ at: rule.moisture_trigger_pct, label: t('field.trigger', { pct: rule.moisture_trigger_pct }) }] : []}
            />
          </Fact>
          <Fact label={t('fieldPage.season')}>{total ? t('fieldPage.seasonText', { n: Math.max(0, day), total }) : '–'}</Fact>
          <Fact label={rice ? t('fields.form.sowingRice') : t('fields.form.sowing')}>
            {fmt.date(f.planting_date, { day: 'numeric', month: 'short', year: 'numeric' })}
          </Fact>
          <Fact label={t('field.area')}>
            <span className="num">{fmt.num(f.area_m2, 2)}</span> {t('units.m2')}
          </Fact>
          <Fact label={t('field.soil')}>
            {names.soil(f.soil_type)}
            <span className="block text-[0.8rem] font-normal text-ink-3">
              {t('fields.form.fertility')}: {names.fertility(f.soil_fertility)}
            </span>
          </Fact>
          <Fact label={t('fieldPage.pump')}>{f.channel ? t('field.channel', { n: f.channel }) : t('fields.form.noDevice')}</Fact>
        </dl>

        <div className="mt-4 flex flex-wrap gap-2">
          {!f.is_active && <StatusPill tone="neutral">{t('fields.paused')}</StatusPill>}
          {f.soil_raw_dry !== null && f.soil_raw_wet !== null ? (
            <StatusPill tone="good">{t('fields.soilCalibrated')}</StatusPill>
          ) : (
            <StatusPill tone="neutral">{t('fields.soilDefault')}</StatusPill>
          )}
          {f.channel !== null &&
            (f.pump_flow_ml_s ? (
              <StatusPill tone="good">{t('fields.flowSet', { flow: fmt.num(f.pump_flow_ml_s, 1) })}</StatusPill>
            ) : (
              <StatusPill tone="warn">{t('fields.flowMissing')}</StatusPill>
            ))}
        </div>
      </article>
    </Tilt>
  )
}

export default function Fields() {
  const { t } = useI18n()
  const [params, setParams] = useSearchParams()
  const fields = useFields()
  const dash = useDashboard()
  const [editing, setEditing] = useState(null)

  useEffect(() => {
    if (params.get('new')) setEditing('new')
  }, [params])

  const list = useMemo(
    () => [...(fields.data || [])].sort((a, b) => (a.channel ?? 9) - (b.channel ?? 9) || a.name.localeCompare(b.name)),
    [fields.data],
  )
  const ids = list.map((f) => f.id)
  const statusOf = (id) => dash.data?.fields?.find((f) => f.id === id)
  const close = () => {
    setEditing(null)
    if (params.get('new')) setParams({}, { replace: true })
  }

  return (
    <div>
      <PageHeader title={t('fields.title')} text={t('fields.text')}>
        <Button icon={Plus} onClick={() => setEditing('new')}>
          {t('fields.add')}
        </Button>
      </PageHeader>

      {fields.isLoading ? (
        <Loading />
      ) : fields.error ? (
        <ErrorBox error={fields.error} onRetry={fields.refetch} />
      ) : !list.length ? (
        <Empty
          icon={Sprout}
          action={
            <Button icon={Plus} onClick={() => setEditing('new')}>
              {t('fields.add')}
            </Button>
          }
        >
          {t('fields.none')}
        </Empty>
      ) : (
        <ul className="grid grid-cols-1 gap-4">
          {list.map((f, i) => (
            <Reveal as="li" key={f.id} delay={i * 0.05}>
              <FieldCard f={f} status={statusOf(f.id)} color={fieldColor(f.id, ids)} onEdit={() => setEditing(f)} />
            </Reveal>
          ))}
        </ul>
      )}

      <FieldFormModal open={!!editing} field={editing && editing !== 'new' ? editing : null} onClose={close} />
    </div>
  )
}
