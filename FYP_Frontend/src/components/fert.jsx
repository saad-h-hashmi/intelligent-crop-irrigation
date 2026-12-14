// Fertilizer doses: one row per dose with when, how much and its status, and the dialogs to mark it applied or skipped.
import { useEffect, useState } from 'react'
import { Check, Leaf, Plus, SkipForward } from 'lucide-react'
import clsx from 'clsx'
import { useI18n } from '../i18n/index.jsx'
import { doseWhen } from '../lib/explain.js'
import { useFertilizerActions } from '../lib/queries.js'
import { apiMessage } from '../lib/api.js'
import { daysSince, todayIso } from './FieldForm.jsx'
import { Button, Field, Modal, StatusPill, inputCls, useToast } from './ui.jsx'

/** Source notes are English reference text with links; links open in a new tab. */
export function SourceText({ text, className }) {
  if (!text) return null
  const parts = text.split(/(https?:\/\/[^\s)]+)/g)
  return (
    <p className={clsx('break-words text-[0.8rem] leading-relaxed text-ink-3', className)} lang="en" dir="ltr">
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noreferrer noopener" className="text-canal-deep underline decoration-canal/30 underline-offset-2 hover:decoration-canal">
            {p.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48)}
            {p.length > 56 ? '…' : ''}
          </a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </p>
  )
}

export function ApplyModal({ open, onClose, dose }) {
  const { t, names } = useI18n()
  const toast = useToast()
  const { apply } = useFertilizerActions()
  const [date, setDate] = useState(todayIso())
  const [grams, setGrams] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    if (!open || !dose) return
    setDate(todayIso())
    setGrams(dose.recommended_g === null || dose.recommended_g === undefined ? '' : String(dose.recommended_g))
    setNotes('')
    setError('')
  }, [open, dose])
  if (!dose) return null
  const name = names.fertilizer(dose.fertilizer_name)
  const submit = async (e) => {
    e.preventDefault()
    setError('')
    const body = { applied_date: date, notes }
    if (grams !== '' && Number(grams) >= 0) body.applied_kg = Number((Number(grams) / 1000).toFixed(4))
    try {
      await apply.mutateAsync({ id: dose.id, body })
      toast(`${t('fert.applied')}: ${name}`)
      onClose()
    } catch (err) {
      setError(err.status === 0 ? t('errors.network') : apiMessage(err.data) || t('errors.generic'))
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={t('fertPage.applyTitle', { name })}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('fertPage.appliedOn')}>
            <input type="date" className={inputCls} value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field label={t('fertPage.amount')} hint={t('fertPage.amountHint', { g: dose.recommended_g })}>
            <input type="number" inputMode="decimal" min="0" step="0.1" className={clsx(inputCls, 'num')} value={grams} onChange={(e) => setGrams(e.target.value)} />
          </Field>
        </div>
        <Field label={`${t('fertPage.notes')} (${t('common.optional')})`}>
          <textarea className={clsx(inputCls, 'h-20 resize-none py-2.5')} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
        </Field>
        {error && (
          <p className="rounded-xl bg-bad-50 px-4 py-2.5 text-sm text-bad-ink" role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" icon={Check} loading={apply.isPending}>
            {t('fert.markApplied')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function SkipModal({ open, onClose, dose }) {
  const { t, names } = useI18n()
  const toast = useToast()
  const { skip } = useFertilizerActions()
  const [error, setError] = useState('')
  if (!dose) return null
  const name = names.fertilizer(dose.fertilizer_name)
  const go = async () => {
    setError('')
    try {
      await skip.mutateAsync({ id: dose.id })
      toast(`${t('fert.skipped')}: ${name}`)
      onClose()
    } catch (err) {
      setError(apiMessage(err.data) || t('errors.generic'))
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={t('fertPage.skipTitle', { name })}>
      <p className="text-ink-2">{t('fertPage.skipText')}</p>
      {error && (
        <p className="mt-4 rounded-xl bg-bad-50 px-4 py-2.5 text-sm text-bad-ink" role="alert">
          {error}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button variant="secondary" icon={SkipForward} loading={skip.isPending} onClick={go}>
          {t('fert.skip')}
        </Button>
      </div>
    </Modal>
  )
}

/** "in 3 days", "today", "5 days ago" for a due date. */
export function useDueText() {
  const { t } = useI18n()
  return (iso) => {
    const d = daysSince(iso)
    if (d === 0) return t('fertPage.today')
    return d < 0 ? t('fertPage.inDays', { n: -d }) : t('fertPage.daysAgo', { n: d })
  }
}

/**
 * One dose. Accepts a plan item (fields/{id}/fertilizer-plan) or an application record (fertilizer-applications).
 * Due doses get "Mark as applied" and "Skip"; the rest show their status.
 */
export function DoseRow({ dose, cropName, fieldName, onApply, onSkip }) {
  const { t, fmt, names, lang } = useI18n()
  const dueText = useDueText()
  const status = dose.status || 'upcoming'
  const id = dose.application_id ?? (dose.fertilizer_rule_id ? null : dose.id)
  const tone = { applied: 'good', skipped: 'neutral', due: 'warn', upcoming: 'info' }[status] || 'neutral'
  const when = dose.apply_on_day !== undefined && cropName ? doseWhen(dose.apply_on_day, cropName, t) : null
  return (
    <li className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start gap-3">
        <span className={clsx('flex size-9 shrink-0 items-center justify-center rounded-xl', status === 'applied' ? 'bg-good-50 text-good-ink' : 'bg-wheat-50 text-wheat-deep')}>
          <Leaf className="size-[18px]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">
            {names.fertilizer(dose.fertilizer_name)}
            <span className="num ms-2 text-canal-deep">
              {fmt.num(status === 'applied' && dose.applied_kg ? dose.applied_kg * 1000 : dose.recommended_g, 1)} {t('units.g')}
            </span>
          </p>
          <p className="text-sm text-ink-3">
            {[fieldName, when, `${fmt.date(dose.due_date, { weekday: 'short', day: 'numeric', month: 'short' })} (${dueText(dose.due_date)})`].filter(Boolean).join(lang === 'ur' ? '، ' : ', ')}
          </p>
        </div>
        {status === 'due' && id ? (
          <div className="flex gap-2">
            <Button size="sm" icon={Check} onClick={() => onApply?.({ ...dose, id })}>
              {t('fert.markApplied')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onSkip?.({ ...dose, id })}>
              {t('fert.skip')}
            </Button>
          </div>
        ) : (
          <StatusPill tone={tone}>{t(`fert.${status}`)}</StatusPill>
        )}
      </div>
      {(dose.instructions || dose.source) && (
        <details className="group ms-12">
          <summary className="cursor-pointer list-none text-[0.82rem] font-semibold text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
            <span className="me-1 inline-block transition-transform group-open:rotate-90 rtl:-scale-x-100">›</span>
            {t('fertPage.how')}
          </summary>
          <div className="mt-2 space-y-2 rounded-xl bg-paper p-3">
            {dose.instructions && (
              <p className="text-[0.88rem] text-ink-2" lang="en" dir="ltr">
                {dose.instructions}
              </p>
            )}
            {dose.rate_kg_per_ha !== undefined && <p className="text-[0.8rem] text-ink-3">{t('fertPage.rate', { rate: fmt.num(dose.rate_kg_per_ha, 1) })}</p>}
            {dose.source && <SourceText text={dose.source} />}
          </div>
        </details>
      )}
    </li>
  )
}

// Common fertilizers in Pakistan, offered as suggestions (the farmer can type any other name).
const COMMON_FERTILIZERS = ['Urea (46% N)', 'DAP (18-46-0)', 'SOP (potassium sulphate, 0-0-50)', 'Zinc sulphate']

/** Record fertilizer applied outside the plan, so the history stays complete. */
export function ExtraModal({ open, onClose, fields }) {
  const { t, names } = useI18n()
  const toast = useToast()
  const { extra } = useFertilizerActions()
  const [field, setField] = useState('')
  const [name, setName] = useState('')
  const [grams, setGrams] = useState('')
  const [date, setDate] = useState(todayIso())
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    if (!open) return
    setField(fields?.[0]?.id ? String(fields[0].id) : '')
    setName('')
    setGrams('')
    setDate(todayIso())
    setNotes('')
    setError('')
  }, [open, fields])
  const submit = async (e) => {
    e.preventDefault()
    setError('')
    if (date > todayIso()) {
      setError(t('fertPage.dateFuture'))
      return
    }
    try {
      await extra.mutateAsync({
        field: Number(field),
        fertilizer_name: name.trim(),
        applied_kg: Number((Number(grams) / 1000).toFixed(4)),
        applied_date: date,
        notes,
      })
      toast(t('fertPage.extraSaved'))
      onClose()
    } catch (err) {
      setError(err.status === 0 ? t('errors.network') : apiMessage(err.data) || t('errors.generic'))
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={t('fertPage.extraTitle')}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-ink-2">{t('fertPage.extraText')}</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('fertPage.extraField')}>
            <select className={inputCls} value={field} onChange={(e) => setField(e.target.value)} required>
              {(fields || []).map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('fertPage.extraName')} hint={t('fertPage.extraNameHint')}>
            <input className={inputCls} list="common-fertilizers" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
            <datalist id="common-fertilizers">
              {COMMON_FERTILIZERS.map((n) => (
                <option key={n} value={n}>
                  {names.fertilizer(n)}
                </option>
              ))}
            </datalist>
          </Field>
          <Field label={t('fertPage.amount')}>
            <input type="number" inputMode="decimal" min="0.1" step="0.1" className={clsx(inputCls, 'num')} value={grams} onChange={(e) => setGrams(e.target.value)} required />
          </Field>
          <Field label={t('fertPage.appliedOn')}>
            <input type="date" className={inputCls} value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} required />
          </Field>
        </div>
        <Field label={`${t('fertPage.notes')} (${t('common.optional')})`}>
          <textarea className={clsx(inputCls, 'h-20 resize-none py-2.5')} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
        </Field>
        {error && (
          <p className="rounded-xl bg-bad-50 px-4 py-2.5 text-sm text-bad-ink" role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" icon={Plus} loading={extra.isPending} disabled={!field || !name.trim() || !(Number(grams) > 0)}>
            {t('common.save')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
