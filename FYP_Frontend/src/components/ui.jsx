import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion'
import { AlertOctagon, AlertTriangle, CheckCircle2, CircleDashed, CloudRain, Droplets, Info, Loader2, RefreshCw, X } from 'lucide-react'
import clsx from 'clsx'
import { useI18n } from '../i18n/index.jsx'
import { apiMessage } from '../lib/api.js'

// ------------------------------------------------------------------ buttons
const BTN = {
  primary:
    'bg-canal-deep text-white shadow-[0_8px_24px_-12px_rgb(12_79_97/0.8)] hover:bg-canal-600 hover:shadow-[0_12px_30px_-10px_rgb(21_122_145/0.75)] active:translate-y-px',
  secondary: 'bg-surface text-ink border border-line hover:border-canal-300 hover:bg-canal-50',
  ghost: 'text-ink-2 hover:text-ink hover:bg-ink/5',
  danger: 'bg-surface text-bad-ink border border-bad/30 hover:bg-bad-50',
  water: 'bg-canal text-white hover:bg-canal-600 shadow-[0_8px_22px_-12px_rgb(21_122_145/0.9)]',
}
const SIZE = { sm: 'h-9 px-3.5 text-sm gap-1.5', md: 'h-11 px-5 text-[0.95rem] gap-2', lg: 'h-13 px-7 text-base gap-2.5' }

export function Button({ variant = 'primary', size = 'md', icon: Icon, loading, className, children, ...props }) {
  return (
    <button
      className={clsx(
        'inline-flex select-none items-center justify-center rounded-full font-semibold transition-all duration-200 active:scale-[0.97] disabled:opacity-55 disabled:shadow-none motion-reduce:active:scale-100',
        BTN[variant],
        SIZE[size],
        className,
      )}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : Icon ? (
        <Icon className="size-4 shrink-0 rtl:-scale-x-100" aria-hidden />
      ) : null}
      {children}
    </button>
  )
}

// ------------------------------------------------------------------ status: icon + word, never colour alone
const TONES = {
  good: { cls: 'bg-good-50 text-good-ink', icon: CheckCircle2 },
  warn: { cls: 'bg-warn-50 text-warn-ink', icon: AlertTriangle },
  bad: { cls: 'bg-bad-50 text-bad-ink', icon: AlertOctagon },
  water: { cls: 'bg-canal-50 text-canal-deep', icon: Droplets },
  rain: { cls: 'bg-info-50 text-canal-deep', icon: CloudRain },
  info: { cls: 'bg-info-50 text-canal-deep', icon: Info },
  neutral: { cls: 'bg-ink/[0.06] text-ink-2', icon: CircleDashed },
}

export function StatusPill({ tone = 'neutral', children, className, icon }) {
  const T = TONES[tone] || TONES.neutral
  const Icon = icon || T.icon
  return (
    <span className={clsx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.8rem] font-semibold leading-none', T.cls, className)}>
      <Icon className={clsx('size-3.5 shrink-0', tone === 'water' && 'animate-pulse')} aria-hidden />
      {children}
    </span>
  )
}

// ------------------------------------------------------------------ panels and layout bits
export function Panel({ title, action, children, className, bodyClass, as: Tag = 'section', id, decor }) {
  return (
    <Tag id={id} className={clsx('rounded-[var(--radius-panel)] border border-line bg-surface', decor && 'relative overflow-hidden', className)}>
      {/* decor: a purely visual layer behind the content (e.g. rain) */}
      {decor}
      {(title || action) && (
        <header className={clsx('flex items-center justify-between gap-3 px-5 pt-4 sm:px-6 sm:pt-5', decor && 'relative')}>
          {title && <h2 className="text-[1.15rem] font-semibold text-ink">{title}</h2>}
          {action}
        </header>
      )}
      <div className={clsx('px-5 pb-5 pt-3 sm:px-6 sm:pb-6', decor && 'relative', bodyClass)}>{children}</div>
    </Tag>
  )
}

const ENTER = { hidden: { opacity: 0, y: 16, filter: 'blur(6px)' }, shown: { opacity: 1, y: 0, filter: 'blur(0px)' } }

export function PageHeader({ title, text, children }) {
  const reduce = useReducedMotion()
  const anim = (i) =>
    reduce
      ? {}
      : { variants: ENTER, initial: 'hidden', animate: 'shown', transition: { duration: 0.6, delay: 0.05 + i * 0.08, ease: [0.22, 1, 0.36, 1] } }
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pb-6 pt-2">
      <div className="max-w-2xl">
        <motion.h1 className="text-[2rem] font-semibold sm:text-[2.4rem]" {...anim(0)}>
          {title}
        </motion.h1>
        {text && (
          <motion.p className="mt-1.5 text-ink-2" {...anim(1)}>
            {text}
          </motion.p>
        )}
      </div>
      {children && (
        <motion.div className="flex flex-wrap items-center gap-2" {...anim(2)}>
          {children}
        </motion.div>
      )}
    </div>
  )
}

/** Rain falling through a card: two layers of thin streaks at different speeds. Purely decorative. */
export function RainOverlay({ className, strength = 1 }) {
  const reduce = useReducedMotion()
  if (reduce) return null
  const streaks = (o) => `repeating-linear-gradient(100deg, transparent 0 18px, rgb(21 122 145 / ${o}) 18px 19px, transparent 19px 41px)`
  return (
    <div aria-hidden className={clsx('pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]', className)}>
      <div className="absolute -inset-10 animate-rain-a" style={{ backgroundImage: streaks(0.1 * strength), backgroundSize: '41px 160px' }} />
      <div className="absolute -inset-10 animate-rain-b" style={{ backgroundImage: streaks(0.06 * strength), backgroundSize: '67px 160px' }} />
    </div>
  )
}

// ------------------------------------------------------------------ meter (fill carries the state; track is a light step of the same hue)
const METER = {
  good: ['bg-good', 'bg-good/15'],
  warn: ['bg-warn', 'bg-warn/20'],
  bad: ['bg-bad', 'bg-bad/15'],
  water: ['bg-canal', 'bg-canal/15'],
  neutral: ['bg-ink-3', 'bg-ink/10'],
}
export function Meter({ value, tone = 'water', markers = [], className, height = 'h-2.5', label }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0))
  const [fill, track] = METER[tone] || METER.neutral
  return (
    <div
      className={clsx('relative w-full', className)}
      dir="ltr"
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v)}
      aria-label={label}
    >
      <div className={clsx('relative w-full overflow-hidden rounded-full', height, track)}>
        <motion.div
          className={clsx('relative h-full overflow-hidden rounded-full', fill)}
          initial={{ width: 0 }}
          animate={{ width: `${v}%` }}
          transition={{ type: 'spring', stiffness: 90, damping: 20 }}
        >
          {tone === 'water' && (
            <>
              <span
                aria-hidden
                className="absolute inset-0 animate-flow opacity-40 motion-reduce:animate-none"
                style={{
                  backgroundImage: 'repeating-linear-gradient(110deg, transparent 0 8px, rgb(255 255 255 / 0.55) 8px 14px)',
                  backgroundSize: '28px 100%',
                }}
              />
              <span
                aria-hidden
                className="absolute inset-y-0 w-1/3 animate-sheen bg-gradient-to-r from-transparent via-white/45 to-transparent motion-reduce:hidden"
              />
            </>
          )}
        </motion.div>
      </div>
      {markers.map((m) => (
        <span
          key={m.at}
          className="absolute -top-1 bottom-[-4px] w-0.5 rounded bg-ink/45"
          style={{ left: `calc(${m.at}% - 1px)` }}
          title={m.label}
          aria-hidden
        />
      ))}
    </div>
  )
}

export function Spinner({ className }) {
  return <Loader2 className={clsx('size-5 animate-spin text-canal', className)} aria-hidden />
}

export function Loading({ className }) {
  const { t } = useI18n()
  return (
    <div className={clsx('flex items-center gap-2 py-6 text-ink-2', className)} role="status">
      <Spinner /> {t('common.loading')}
    </div>
  )
}

export function Empty({ icon: Icon = CircleDashed, children, action }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-line-strong px-5 py-6 text-ink-2">
      <Icon className="size-5 text-ink-3" aria-hidden />
      <p className="max-w-md">{children}</p>
      {action}
    </div>
  )
}

/** A friendly error with what to do next. */
export function ErrorBox({ error, onRetry, className }) {
  const { t } = useI18n()
  const message = !error
    ? t('errors.generic')
    : error.status === 0
      ? t('errors.network')
      : error.status >= 500
        ? t('errors.server')
        : apiMessage(error.data) || t('errors.generic')
  return (
    <div className={clsx('flex flex-wrap items-center gap-3 rounded-2xl bg-bad-50 px-4 py-3 text-bad-ink', className)} role="alert">
      <AlertOctagon className="size-5 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" icon={RefreshCw} onClick={onRetry}>
          {t('common.retry')}
        </Button>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ segmented control
export function Segmented({ options, value, onChange, label, size = 'md' }) {
  // The highlight slides between options with a CSS transition. (A shared-layout animation here
  // could leave a closed dialog stuck on screen, so this measures the active option instead.)
  const ref = useRef(null)
  const [pill, setPill] = useState(null)
  const optKey = options.map((o) => `${o.value}:${o.label}`).join('|')
  const measure = useCallback(() => {
    const el = ref.current?.querySelector('[aria-checked="true"]')
    if (!el) return
    const left = el.offsetLeft
    const width = el.offsetWidth
    setPill((p) => (p && p.left === left && p.width === width ? p : { left, width, animate: !!p }))
  }, [])
  useLayoutEffect(measure, [measure, value, optKey])
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => measure())
    for (const b of ref.current.querySelectorAll('button')) ro.observe(b)
    return () => ro.disconnect()
  }, [measure, optKey])
  return (
    <div ref={ref} role="radiogroup" aria-label={label} className="relative inline-flex rounded-full border border-line bg-paper p-1">
      {pill && (
        <span
          aria-hidden
          className={clsx(
            'absolute inset-y-1 rounded-full bg-canal-deep shadow-sm',
            pill.animate && 'transition-[left,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
          )}
          style={{ left: pill.left, width: pill.width }}
        />
      )}
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={clsx(
              'relative rounded-full font-semibold transition-colors duration-300',
              size === 'sm' ? 'px-3 py-1 text-[0.8rem]' : 'px-4 py-1.5 text-sm',
              active ? 'text-white' : 'text-ink-2 hover:text-ink',
              !pill && active && 'bg-canal-deep',
            )}
          >
            <span className="relative">{o.label}</span>
          </button>
        )
      })}
    </div>
  )
}

// ------------------------------------------------------------------ motion helpers
/** Fades and lifts content into view once (skipped when the user prefers less motion). */
export function Reveal({ children, delay = 0, className, y = 18, as = 'div' }) {
  const reduce = useReducedMotion()
  const M = motion[as]
  if (reduce) return <M className={className}>{children}</M>
  return (
    <M
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </M>
  )
}

/** Tilts gently toward the pointer, like a card lifted off the table. */
export function Tilt({ children, className, max = 6 }) {
  const reduce = useReducedMotion()
  const ref = useRef(null)
  const x = useMotionValue(0.5)
  const y = useMotionValue(0.5)
  const rx = useSpring(useTransform(y, [0, 1], [max, -max]), { stiffness: 180, damping: 18 })
  const ry = useSpring(useTransform(x, [0, 1], [-max, max]), { stiffness: 180, damping: 18 })
  const glow = useTransform(
    [x, y],
    ([gx, gy]) => `radial-gradient(420px circle at ${gx * 100}% ${gy * 100}%, rgb(95 183 204 / 0.16), transparent 45%)`,
  )
  if (reduce) return <div className={className}>{children}</div>
  return (
    <motion.div
      ref={ref}
      className={clsx('group relative [transform-style:preserve-3d]', className)}
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 900 }}
      onPointerMove={(e) => {
        const r = ref.current.getBoundingClientRect()
        x.set((e.clientX - r.left) / r.width)
        y.set((e.clientY - r.top) / r.height)
      }}
      onPointerLeave={() => {
        x.set(0.5)
        y.set(0.5)
      }}
      whileHover={{ y: -4 }}
      transition={{ type: 'spring', stiffness: 260, damping: 22 }}
    >
      {children}
      <motion.span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: glow }}
      />
    </motion.div>
  )
}

/** Counts up to a number once when it first appears. */
export function CountUp({ value, digits = 0, className }) {
  const { fmt } = useI18n()
  const reduce = useReducedMotion()
  const [shown, setShown] = useState(reduce ? value : 0)
  const from = useRef(0)
  useEffect(() => {
    if (value === null || value === undefined) return
    if (reduce) {
      setShown(value)
      return
    }
    // first time: count up from zero; later: glide from the last value to the new one
    const a = from.current
    const start = performance.now()
    const dur = a === 0 ? 900 : 600
    let raf
    const step = (now) => {
      const p = Math.min(1, (now - start) / dur)
      const v = a + (value - a) * (1 - Math.pow(1 - p, 3))
      setShown(v)
      from.current = v
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value, reduce])
  if (value === null || value === undefined) return <span className={className}>–</span>
  return <span className={clsx('num', className)}>{fmt.num(shown, digits)}</span>
}

// ------------------------------------------------------------------ toasts
const ToastContext = createContext(null)

export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const push = useCallback((text, tone = 'good') => {
    const id = Math.random().toString(36).slice(2)
    setItems((list) => [...list, { id, text, tone }])
    setTimeout(() => setItems((list) => list.filter((i) => i.id !== id)), 4800)
  }, [])
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
        <AnimatePresence>
          {items.map((i) => (
            <motion.div
              key={i.id}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              className={clsx(
                'pointer-events-auto flex max-w-md items-center gap-2.5 rounded-2xl px-4 py-3 text-sm font-medium shadow-lift',
                i.tone === 'bad' ? 'bg-bad-ink text-white' : 'bg-ink text-white',
              )}
            >
              {i.tone === 'bad' ? (
                <AlertOctagon className="size-4 shrink-0" aria-hidden />
              ) : (
                <CheckCircle2 className="size-4 shrink-0 text-good" aria-hidden />
              )}
              <span className="min-w-0 flex-1">{i.text}</span>
              <button className="opacity-70 hover:opacity-100" onClick={() => setItems((l) => l.filter((x) => x.id !== i.id))} aria-label="Close">
                <X className="size-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>')
  return ctx
}

// ------------------------------------------------------------------ modal / sheet
export function Modal({ open, onClose, title, children, wide }) {
  const { t } = useI18n()
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: 'none' }}
        >
          <div className="absolute inset-0 bg-night/45 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={clsx(
              'relative max-h-[92dvh] w-full overflow-y-auto rounded-t-[1.75rem] bg-surface p-6 shadow-lift sm:rounded-[1.75rem]',
              wide ? 'sm:max-w-2xl' : 'sm:max-w-lg',
            )}
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 30, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 30 }}
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <h2 className="text-xl font-semibold">{title}</h2>
              <button onClick={onClose} className="rounded-full p-1.5 text-ink-2 hover:bg-ink/5 hover:text-ink" aria-label={t('common.close')}>
                <X className="size-5" />
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

// ------------------------------------------------------------------ a labelled value (in a <dl>)
export function Fact({ label, children, className }) {
  return (
    <div className={clsx('min-w-0', className)}>
      <dt className="text-[0.78rem] text-ink-3">{label}</dt>
      <dd className="mt-0.5 font-medium text-ink">{children}</dd>
    </div>
  )
}

// ------------------------------------------------------------------ form field
export function Field({ label, hint, error, children, className }) {
  return (
    <label className={clsx('flex flex-col gap-1.5', className)}>
      <span className="text-sm font-semibold text-ink">{label}</span>
      {children}
      {hint && !error && <span className="text-[0.8rem] text-ink-3">{hint}</span>}
      {error && <span className="text-[0.8rem] font-medium text-bad-ink">{error}</span>}
    </label>
  )
}

export const inputCls =
  'h-11 w-full rounded-xl border border-line bg-paper px-3.5 text-ink outline-none transition placeholder:text-ink-3 focus:border-canal focus:bg-surface focus:ring-4 focus:ring-canal/15'
