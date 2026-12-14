import { Link } from 'react-router-dom'
import { AlertOctagon, AlertTriangle, Ban, CheckCircle2, CloudRain, Droplets, Info, Leaf, SearchCheck } from 'lucide-react'
import clsx from 'clsx'
import { useI18n } from '../i18n/index.jsx'
import { alertText, decisionText } from '../lib/explain.js'
import { useFertilizerActions, useNotificationActions } from '../lib/queries.js'
import { apiMessage } from '../lib/api.js'
import { Button, StatusPill, useToast } from './ui.jsx'

const OUTCOME = {
  irrigate: { tone: 'water', icon: Droplets },
  postpone: { tone: 'rain', icon: CloudRain },
  not_needed: { tone: 'good', icon: CheckCircle2 },
  blocked: { tone: 'bad', icon: Ban },
  farmer_check: { tone: 'warn', icon: SearchCheck },
}

export function OutcomePill({ outcome }) {
  const { t } = useI18n()
  const o = OUTCOME[outcome] || OUTCOME.not_needed
  return (
    <StatusPill tone={o.tone} icon={o.icon}>
      {t(`outcome.${outcome}`)}
    </StatusPill>
  )
}

export function DecisionItem({ d, showField = true }) {
  const i18n = useI18n()
  const { t, fmt } = i18n
  return (
    <li className="flex flex-col gap-2 py-3.5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <OutcomePill outcome={d.outcome} />
        {showField && (
          <Link to={`/app/fields/${d.field}`} className="font-semibold text-ink hover:text-canal-deep">
            {d.field_name}
          </Link>
        )}
        {d.trigger_type && <span className="text-sm text-ink-3">{t(`trigger.${d.trigger_type}`)}</span>}
        <time className="ms-auto text-sm text-ink-3" dateTime={d.decided_at} title={fmt.dateTime(d.decided_at)}>
          {fmt.relative(d.decided_at)}
        </time>
      </div>
      <p className="text-[0.92rem] leading-relaxed text-ink-2">{decisionText(d, i18n)}</p>
    </li>
  )
}

const SEVERITY = {
  info: { icon: Info, cls: 'bg-info-50 text-canal-deep' },
  warning: { icon: AlertTriangle, cls: 'bg-warn-50 text-warn-ink' },
  critical: { icon: AlertOctagon, cls: 'bg-bad-50 text-bad-ink' },
}

export function AlertItem({ n, compact = false }) {
  const i18n = useI18n()
  const { t, fmt } = i18n
  const { read } = useNotificationActions()
  const { title, body } = alertText(n, i18n)
  const s = SEVERITY[n.severity] || SEVERITY.info
  const Icon = n.type === 'fertilizer_due' ? Leaf : n.type === 'irrigation_postponed' ? CloudRain : n.type === 'irrigation_event' && n.severity === 'info' ? Droplets : s.icon
  return (
    <li className={clsx('flex flex-wrap gap-x-3 gap-y-1.5 py-3.5 first:pt-0 last:pb-0 sm:flex-nowrap', n.is_read && 'opacity-70')}>
      <span className={clsx('mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl', s.cls)}>
        <Icon className="size-[18px]" aria-hidden />
        <span className="sr-only">{t(`alerts.severity.${n.severity}`)}</span>
      </span>
      {/* On phones the button goes under the text, so the text keeps the full width. */}
      <div className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-0">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <p className={clsx('font-semibold text-ink', !n.is_read && 'after:ms-2 after:inline-block after:size-2 after:rounded-full after:bg-canal')}>{title}</p>
          <time className="text-[0.8rem] text-ink-3" dateTime={n.created_at} title={fmt.dateTime(n.created_at)}>
            {fmt.relative(n.created_at)}
          </time>
        </div>
        <p className={clsx('text-[0.92rem] text-ink-2', compact && 'line-clamp-2')}>{body}</p>
      </div>
      {!n.is_read && !compact && (
        <Button size="sm" variant="ghost" className="ms-10 sm:ms-0" onClick={() => read.mutate(n.id)} loading={read.isPending && read.variables === n.id}>
          {t('alerts.markRead')}
        </Button>
      )}
    </li>
  )
}

export function FertilizerItem({ a, compact = false }) {
  const { t, fmt, names } = useI18n()
  const toast = useToast()
  const { apply, skip } = useFertilizerActions()
  const act = async (fn, msg) => {
    try {
      await fn.mutateAsync({ id: a.id })
      toast(msg)
    } catch (err) {
      toast(apiMessage(err.data) || t('errors.generic'), 'bad')
    }
  }
  return (
    <li className="flex flex-wrap items-center gap-3 py-3.5 first:pt-0 last:pb-0">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-wheat-50 text-wheat-deep">
        <Leaf className="size-[18px]" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-ink">
          {names.fertilizer(a.fertilizer_name)}
          <span className="num ms-2 font-semibold text-canal-deep">
            {fmt.num(a.recommended_g, 1)} {t('units.g')}
          </span>
        </p>
        <p className="text-sm text-ink-3">
          {a.field_name}, {fmt.date(a.due_date, { day: 'numeric', month: 'short' })}
        </p>
      </div>
      {a.status === 'due' && (
        <div className={clsx('flex gap-2', compact && 'w-full sm:w-auto')}>
          <Button size="sm" onClick={() => act(apply, `${t('fert.applied')}: ${names.fertilizer(a.fertilizer_name)}`)} loading={apply.isPending && apply.variables?.id === a.id}>
            {t('fert.markApplied')}
          </Button>
          {!compact && (
            <Button size="sm" variant="ghost" onClick={() => act(skip, `${t('fert.skipped')}: ${names.fertilizer(a.fertilizer_name)}`)} loading={skip.isPending && skip.variables?.id === a.id}>
              {t('fert.skip')}
            </Button>
          )}
        </div>
      )}
      {a.status !== 'due' && <StatusPill tone={a.status === 'applied' ? 'good' : 'neutral'}>{t(`fert.${a.status}`)}</StatusPill>}
    </li>
  )
}
