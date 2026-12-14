// Fertilizer: doses due now (mark applied or skip), each field's season plan, and what was applied or skipped.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Info, Leaf, Plus } from 'lucide-react'
import { useI18n } from '../i18n/index.jsx'
import { fieldColor } from '../lib/fieldState.js'
import { useCrops, useDashboard, useFertilizerApps, useFertilizerPlan, useFields } from '../lib/queries.js'
import { cropKind } from '../i18n/agri.js'
import Stage3D from '../components/Stage3D.jsx'
import { CropIcon } from '../components/brand.jsx'
import { ApplyModal, DoseRow, ExtraModal, SkipModal } from '../components/fert.jsx'
import { Button, Empty, ErrorBox, Loading, PageHeader, Panel, Reveal, Segmented, StatusPill } from '../components/ui.jsx'

const byDue = (a, b) => (a.due_date < b.due_date ? -1 : a.due_date > b.due_date ? 1 : 0)

function FieldPlan({ field, cropName, color, onApply, onSkip }) {
  const { t, names } = useI18n()
  const plan = useFertilizerPlan(field.id)
  const items = useMemo(() => [...(plan.data || [])].sort(byDue), [plan.data])
  return (
    <Panel
      className="h-full"
      title={
        <span className="flex items-center gap-3">
          <span className="relative flex size-9 items-center justify-center rounded-xl bg-leaf-50 text-leaf">
            <CropIcon crop={cropName} className="size-5" />
            <span className="absolute -end-0.5 -top-0.5 size-2.5 rounded-full ring-2 ring-surface" style={{ background: color }} aria-hidden />
          </span>
          <span className="min-w-0">
            <Link to={`/app/fields/${field.id}`} className="block truncate hover:text-canal-deep">
              {field.name}
            </Link>
            <span className="block text-sm font-normal text-ink-3">{names.crop(cropName)}</span>
          </span>
        </span>
      }
    >
      {plan.isLoading ? (
        <Loading />
      ) : plan.error ? (
        <ErrorBox error={plan.error} onRetry={plan.refetch} />
      ) : items.length ? (
        <ul className="divide-y divide-line">
          {items.map((d) => (
            <DoseRow key={`${d.fertilizer_rule_id}-${d.due_date}`} dose={d} cropName={cropName} onApply={onApply} onSkip={onSkip} />
          ))}
        </ul>
      ) : (
        <Empty>{t('fieldPage.noPlan')}</Empty>
      )}
    </Panel>
  )
}

const dayOf = (planting, iso) => {
  if (!planting || !iso) return null
  const [a, b, c] = planting.split('-').map(Number)
  const [x, y, z] = iso.split('-').map(Number)
  return Math.round((new Date(x, y - 1, z) - new Date(a, b - 1, c)) / 86400000)
}

/** One field's season in 3D: a pot per growth stage, today's stage lifted, each dose above its stage. */
function SeasonHero({ statuses, fields }) {
  const { t, fmt, names, lang } = useI18n()
  const crops = useCrops()
  const list = statuses.filter((s) => s.phase !== 'finished')
  const [pick, setPick] = useState(null)
  const f = list.find((x) => x.id === pick) || list[0]
  const plan = useFertilizerPlan(f?.id)
  if (!f) return null
  const crop = crops.data?.find((c) => c.id === f.crop?.id)
  const serial = fields.find((x) => x.id === f.id)
  const doses = (plan.data || []).map((d) => ({
    day: dayOf(serial?.planting_date, d.due_date),
    text: `${String(d.fertilizer_name || '').split(' (')[0]} ${fmt.num(d.recommended_g, 1)} ${t('units.g')}`,
  }))
  const stages = (crop?.stages || []).map((s) => ({
    id: s.id,
    label: names.stage(s.name),
    sub: t('fieldPage.days', { from: s.start_day, to: s.end_day }),
    start: s.start_day,
    end: s.end_day,
    doses: doses.filter((d) => d.day !== null && d.day >= s.start_day && d.day <= s.end_day).map((d) => d.text),
  }))
  return (
    <Panel
      title={t('fertPage.seasonTitle')}
      action={
        list.length > 1 ? (
          <Segmented
            size="sm"
            label={t('fields.title')}
            value={f.id}
            onChange={setPick}
            options={list.map((x) => ({ value: x.id, label: names.crop(x.crop?.name) }))}
          />
        ) : null
      }
    >
      <p className="-mt-1 mb-4 max-w-2xl text-sm text-ink-3">
        {t('fertPage.seasonText', { field: f.name, day: Math.max(0, f.days_since_planting), total: f.crop?.total_days ?? '–' })}
      </p>
      {stages.length ? (
        <Stage3D
          key={f.id}
          scene="stages"
          hideWhenOff
          kind={cropKind(f.crop?.name)}
          stages={stages}
          day={f.days_since_planting}
          total={f.crop?.total_days || 120}
          rtl={lang === 'ur'}
          fallback={<div className="h-full w-full bg-gradient-to-b from-[#e9ede6] to-[#dfe5dc]" />}
          className="relative block h-[240px] overflow-hidden rounded-2xl border border-line bg-[#eceee9] sm:h-[340px]"
        />
      ) : (
        <Loading />
      )}
    </Panel>
  )
}

export default function Fertilizer() {
  const { t, fmt, names } = useI18n()
  const fields = useFields()
  const dash = useDashboard()
  const apps = useFertilizerApps()
  const [applying, setApplying] = useState(null)
  const [skipping, setSkipping] = useState(null)
  const [extraOpen, setExtraOpen] = useState(false)
  const ids = (fields.data || []).map((f) => f.id)

  const due = useMemo(() => (apps.data || []).filter((a) => a.status === 'due').sort(byDue), [apps.data])
  const history = useMemo(
    () =>
      (apps.data || [])
        .filter((a) => a.status === 'applied' || a.status === 'skipped')
        .sort((a, b) => -byDue({ due_date: a.applied_date || a.due_date }, { due_date: b.applied_date || b.due_date })),
    [apps.data],
  )
  const activeFields = (fields.data || []).filter((f) => {
    const st = dash.data?.fields?.find((x) => x.id === f.id)
    return !st || st.phase !== 'finished'
  })

  return (
    <div className="space-y-6">
      <PageHeader title={t('fertPage.title')} text={t('fertPage.text')} />
      <p className="-mt-3 flex max-w-3xl items-start gap-2 text-sm text-ink-3">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden /> {t('fert.guidance')}
      </p>

      {!!dash.data?.fields?.length && (
        <Reveal>
          <SeasonHero statuses={dash.data.fields} fields={fields.data || []} />
        </Reveal>
      )}

      <Reveal>
        <Panel title={t('fertPage.dueNow')} action={due.length ? <StatusPill tone="warn">{fmt.num(due.length)}</StatusPill> : null}>
          {apps.isLoading ? (
            <Loading />
          ) : apps.error ? (
            <ErrorBox error={apps.error} onRetry={apps.refetch} />
          ) : due.length ? (
            <ul className="divide-y divide-line">
              {due.map((a) => (
                <DoseRow key={a.id} dose={a} fieldName={a.field_name} onApply={setApplying} onSkip={setSkipping} />
              ))}
            </ul>
          ) : (
            <Empty icon={Leaf}>{t('fertPage.noDue')}</Empty>
          )}
        </Panel>
      </Reveal>

      <section className="space-y-4">
        <h2 className="text-[1.3rem] font-semibold">{t('fertPage.plan')}</h2>
        {fields.isLoading ? (
          <Loading />
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {activeFields.map((f, i) => (
              <Reveal key={f.id} delay={i * 0.05}>
                <FieldPlan field={f} cropName={f.crop_name} color={fieldColor(f.id, ids)} onApply={setApplying} onSkip={setSkipping} />
              </Reveal>
            ))}
          </div>
        )}
      </section>

      <Reveal>
        <Panel
          title={t('fertPage.history')}
          action={
            fields.data?.length ? (
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => setExtraOpen(true)}>
                {t('fertPage.extra')}
              </Button>
            ) : null
          }
        >
          {history.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm">
                <thead className="text-ink-3">
                  <tr>
                    {[
                      t('fertPage.fertilizer'),
                      t('common.field'),
                      t('fertPage.due'),
                      t('fertPage.applied'),
                      t('fertPage.amountCol'),
                      t('fertPage.status'),
                    ].map((h) => (
                      <th key={h} className="px-3 pb-2 text-start text-[0.8rem] font-semibold first:ps-0">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {history.map((a) => (
                    <tr key={a.id}>
                      <td className="border-t border-line py-3 pe-3 font-semibold text-ink">
                        {names.fertilizer(a.fertilizer_name)}
                        {a.is_extra && <span className="block text-[0.78rem] font-normal text-ink-3">{t('fertPage.extraTag')}</span>}
                      </td>
                      <td className="border-t border-line px-3 py-3 text-ink-2">{a.field_name}</td>
                      <td className="tnum border-t border-line px-3 py-3 text-ink-2">
                        {a.is_extra ? '–' : fmt.date(a.due_date, { day: 'numeric', month: 'short' })}
                      </td>
                      <td className="tnum border-t border-line px-3 py-3 text-ink-2">
                        {a.applied_date ? fmt.date(a.applied_date, { day: 'numeric', month: 'short' }) : '–'}
                      </td>
                      <td className="tnum border-t border-line px-3 py-3 text-ink">
                        {a.status === 'applied' ? `${fmt.num((a.applied_kg ?? a.recommended_kg) * 1000, 1)} ${t('units.g')}` : '–'}
                      </td>
                      <td className="border-t border-line px-3 py-3">
                        <StatusPill tone={a.status === 'applied' ? 'good' : 'neutral'}>{t(`fert.${a.status}`)}</StatusPill>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>{t('fertPage.noHistory')}</Empty>
          )}
        </Panel>
      </Reveal>

      <ApplyModal open={!!applying} dose={applying} onClose={() => setApplying(null)} />
      <SkipModal open={!!skipping} dose={skipping} onClose={() => setSkipping(null)} />
      <ExtraModal open={extraOpen} fields={fields.data} onClose={() => setExtraOpen(false)} />
    </div>
  )
}
