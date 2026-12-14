import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate, useOutlet } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { LogOut, Menu, Settings, X } from 'lucide-react'
import clsx from 'clsx'
import { useI18n } from '../i18n/index.jsx'
import { useAuth } from '../lib/auth.jsx'
import { useDevices, useDeviceStatus, useUnreadCount } from '../lib/queries.js'
import { DEMO_ONLY } from '../lib/api.js'
import { LogoMark } from './brand.jsx'
import ChatWidget from './ChatWidget.jsx'
import { Loading } from './ui.jsx'

export const NAV = [
  { to: '/app', key: 'dashboard', end: true },
  { to: '/app/fields', key: 'fields' },
  { to: '/app/irrigation', key: 'irrigation' },
  { to: '/app/fertilizer', key: 'fertilizer' },
  { to: '/app/weather', key: 'weather' },
  { to: '/app/analytics', key: 'analytics' },
  { to: '/app/alerts', key: 'alerts' },
]

/** Slow-moving mist behind every app page (off when the user prefers less motion). */
export function Background({ tone = 'day' }) {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className={clsx('absolute -start-[15%] -top-[25%] h-[70vh] w-[70vw] rounded-full blur-3xl animate-drift-a', tone === 'day' ? 'bg-canal-200/35' : 'bg-canal-400/20')} />
      <div className={clsx('absolute -bottom-[30%] -end-[10%] h-[70vh] w-[60vw] rounded-full blur-3xl animate-drift-b', tone === 'day' ? 'bg-wheat-100/45' : 'bg-wheat/10')} />
      <div className="absolute inset-0 opacity-[0.35] [background-image:repeating-linear-gradient(-12deg,transparent_0_46px,rgb(19_38_31/0.035)_46px_47px)]" />
    </div>
  )
}

export function LanguageToggle({ dark = false }) {
  const { lang, setLang, t } = useI18n()
  return (
    <div role="radiogroup" aria-label={t('lang.label')} className={clsx('inline-flex rounded-full p-0.5', dark ? 'bg-white/10 ring-1 ring-white/15' : 'bg-ink/[0.06]')}>
      {['en', 'ur'].map((code) => (
        <button
          key={code}
          role="radio"
          aria-checked={lang === code}
          onClick={() => setLang(code)}
          lang={code}
          className={clsx(
            'relative rounded-full px-3 py-1 text-[0.82rem] font-semibold transition-colors',
            code === 'ur' && 'font-urdu text-[0.9rem] leading-none',
            lang === code ? (dark ? 'text-night' : 'text-white') : dark ? 'text-white/80 hover:text-white' : 'text-ink-2 hover:text-ink',
          )}
        >
          {lang === code && <motion.span layoutId={`lang-${dark ? 'd' : 'l'}`} className={clsx('absolute inset-0 rounded-full', dark ? 'bg-white' : 'bg-canal-deep')} transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
          <span className="relative">{t(`lang.${code}`)}</span>
        </button>
      ))}
    </div>
  )
}

function DevicePill() {
  const { t, fmt } = useI18n()
  const devices = useDevices()
  const first = devices.data?.[0]
  const status = useDeviceStatus(first?.id)
  if (!devices.data) return null
  if (!first) return <span className="hidden text-sm text-ink-3 md:inline">{t('nav.noDevice')}</span>
  const online = status.data?.online
  return (
    <Link
      to="/app/settings"
      className="hidden items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[0.8rem] font-semibold text-ink-2 transition hover:border-canal-300 md:inline-flex"
      title={status.data?.last_seen_at ? fmt.dateTime(status.data.last_seen_at) : undefined}
    >
      <span className={clsx('size-2 rounded-full', online ? 'bg-good animate-pulse-dot' : 'bg-ink-3')} aria-hidden />
      {online ? t('nav.deviceOnline') : t('nav.deviceOffline')}
    </Link>
  )
}

function UserMenu() {
  const { t } = useI18n()
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [open])
  const initials = `${user?.first_name?.[0] || user?.username?.[0] || '?'}${user?.last_name?.[0] || ''}`.toUpperCase()
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex size-10 items-center justify-center rounded-full bg-wheat-100 font-semibold text-wheat-deep ring-2 ring-transparent transition hover:ring-wheat"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('nav.account')}
      >
        {initials}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4 }}
            className="absolute end-0 top-12 z-50 w-60 overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-lift"
          >
            <div className="px-3 py-2">
              <p className="font-semibold text-ink">{[user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.username}</p>
              <p className="text-sm text-ink-3">{user?.location_name || user?.username}</p>
            </div>
            <button role="menuitem" onClick={() => { setOpen(false); navigate('/app/settings') }} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-ink-2 hover:bg-mist hover:text-ink">
              <Settings className="size-4" aria-hidden /> {t('nav.settings')}
            </button>
            {!DEMO_ONLY && (
              <button role="menuitem" onClick={async () => { setOpen(false); await logout(); navigate('/login') }} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-ink-2 hover:bg-mist hover:text-ink">
                <LogOut className="size-4 rtl:-scale-x-100" aria-hidden /> {t('common.signOut')}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function NavItems({ onNavigate, vertical = false }) {
  const { t } = useI18n()
  const unread = useUnreadCount()
  const count = unread.data?.unread || 0
  return NAV.map((item) => (
    <NavLink
      key={item.to}
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        clsx(
          'relative flex items-center gap-2 rounded-full font-semibold transition-colors',
          vertical ? 'px-4 py-3 text-lg' : 'px-3 py-2 text-[0.9rem]',
          isActive ? 'text-ink' : 'text-ink-2 hover:text-ink',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && !vertical && (
            <motion.span layoutId="nav-underline" className="absolute inset-x-3 -bottom-[13px] h-[3px] rounded-full bg-canal" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />
          )}
          {isActive && vertical && <span className="absolute inset-y-2 start-0 w-1 rounded-full bg-canal" />}
          {t(`nav.${item.key}`)}
          {item.key === 'alerts' && count > 0 && (
            <span className="num min-w-5 rounded-full bg-bad px-1.5 text-center text-[0.7rem] leading-5 text-white" aria-label={`${count}`}>
              {count > 99 ? '99+' : count}
            </span>
          )}
        </>
      )}
    </NavLink>
  ))
}

export function TopNav() {
  const { t } = useI18n()
  const { demo } = useAuth()
  const [menu, setMenu] = useState(false)
  const location = useLocation()
  useEffect(() => setMenu(false), [location.pathname])
  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-paper/80 backdrop-blur-xl">
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:start-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">
        {t('common.skipToContent')}
      </a>
      <div className="mx-auto flex h-16 max-w-[1320px] items-center gap-3 px-4 sm:px-6">
        <Link to="/app" className="flex shrink-0 items-center gap-2.5" aria-label={t('app.name')}>
          <LogoMark />
          <span className="hidden max-w-[11rem] font-display text-[0.98rem] font-semibold leading-[1.1] text-ink xl:block">{t('app.name')}</span>
        </Link>
        <nav className="ms-3 hidden items-center lg:flex" aria-label="Main">
          <NavItems />
        </nav>
        <div className="ms-auto flex items-center gap-2 sm:gap-3">
          <DevicePill />
          <LanguageToggle />
          <UserMenu />
          <button className="flex size-10 items-center justify-center rounded-full text-ink hover:bg-ink/5 lg:hidden" onClick={() => setMenu(true)} aria-label={t('common.menu')}>
            <Menu className="size-5" />
          </button>
        </div>
      </div>
      {demo && (
        <div className="border-t border-wheat/30 bg-wheat-50 px-4 py-1.5 text-center text-[0.8rem] font-medium text-wheat-deep">{t('common.demoNote')}</div>
      )}
      <AnimatePresence>
        {menu && (
          <motion.div className="fixed inset-0 z-50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }}>
            <div className="absolute inset-0 bg-night/40" onClick={() => setMenu(false)} aria-hidden />
            <motion.nav
              aria-label="Main"
              className="absolute inset-y-0 end-0 flex w-[min(320px,86vw)] flex-col gap-1 bg-paper p-5 shadow-lift"
              initial={{ x: 40, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 40, opacity: 0 }}
            >
              <div className="mb-3 flex items-center justify-between">
                <LogoMark />
                <button className="rounded-full p-2 hover:bg-ink/5" onClick={() => setMenu(false)} aria-label={t('common.close')}>
                  <X className="size-5" />
                </button>
              </div>
              <NavItems vertical onNavigate={() => setMenu(false)} />
              <NavLink to="/app/settings" className="flex items-center gap-2 px-4 py-3 text-lg font-semibold text-ink-2">
                <Settings className="size-5" aria-hidden /> {t('nav.settings')}
              </NavLink>
            </motion.nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}

export default function AppLayout() {
  const { t } = useI18n()
  const location = useLocation()
  // keep the page that is leaving on screen during its exit animation
  const outlet = useOutlet()
  return (
    <div className="min-h-dvh">
      <Background />
      <TopNav />
      <main id="content" className="mx-auto max-w-[1320px] px-4 pb-28 pt-6 sm:px-6 sm:pt-8">
        <AnimatePresence mode="wait">
          <motion.div key={location.pathname} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
            <Suspense fallback={<Loading className="justify-center pt-16" />}>{outlet}</Suspense>
          </motion.div>
        </AnimatePresence>
      </main>
      <footer className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-2 px-4 pb-24 text-[0.8rem] text-ink-3 sm:px-6">
        <span>{t('app.fullName')}</span>
        <span>{t('landing.credits')}</span>
      </footer>
      <ChatWidget />
    </div>
  )
}
