import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { CloudRain, Droplets, LocateFixed, MapPin, Sprout } from 'lucide-react'
import clsx from 'clsx'
import { useI18n } from '../i18n/index.jsx'
import { useAuth } from '../lib/auth.jsx'
import { apiMessage, DEMO_ENABLED, DEMO_ONLY } from '../lib/api.js'
import { LanguageToggle } from '../components/Layout.jsx'
import { LogoMark } from '../components/brand.jsx'
import Twin from '../components/Twin.jsx'
import { Button, Field, inputCls, Segmented } from '../components/ui.jsx'

const LAHORE = { location_name: 'Lahore, Punjab', latitude: '31.5204', longitude: '74.3587' }

function errorText(err, t) {
  if (!err) return ''
  if (err.status === 0) return t('errors.network')
  if (err.status >= 500) return t('errors.server')
  return apiMessage(err.data) || t('errors.generic')
}

function SignInForm() {
  const { t } = useI18n()
  const { login, sessionEnded } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await login(username.trim(), password)
      navigate(location.state?.from || '/app', { replace: true })
    } catch (err) {
      setError(err.status === 400 ? t('auth.wrongLogin') : errorText(err, t))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      {sessionEnded && <p className="rounded-xl bg-warn-50 px-4 py-2.5 text-sm text-warn-ink">{t('errors.sessionEnded')}</p>}
      <Field label={t('auth.username')}>
        <input className={inputCls} autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required dir="ltr" />
      </Field>
      <Field label={t('auth.password')}>
        <input
          className={inputCls}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          dir="ltr"
        />
      </Field>
      {error && (
        <p className="rounded-xl bg-bad-50 px-4 py-2.5 text-sm text-bad-ink" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" loading={busy} disabled={!username || !password}>
        {t('common.signIn')}
      </Button>
    </form>
  )
}

function RegisterForm() {
  const { t } = useI18n()
  const { register } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ first_name: '', last_name: '', username: '', password: '', email: '', ...LAHORE })
  const [busy, setBusy] = useState(false)
  const [locating, setLocating] = useState(false)
  const [errors, setErrors] = useState({})
  const [error, setError] = useState('')
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const locate = () => {
    if (!navigator.geolocation) return setError(t('auth.locationFailed'))
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) => ({
          ...f,
          latitude: pos.coords.latitude.toFixed(4),
          longitude: pos.coords.longitude.toFixed(4),
          location_name: f.location_name === LAHORE.location_name ? '' : f.location_name,
        }))
        setLocating(false)
      },
      () => {
        setLocating(false)
        setError(t('auth.locationFailed'))
      },
      { timeout: 10000 },
    )
  }

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    setErrors({})
    try {
      const body = {
        ...form,
        latitude: form.latitude === '' ? null : Number(form.latitude),
        longitude: form.longitude === '' ? null : Number(form.longitude),
      }
      await register(body)
      navigate('/app', { replace: true })
    } catch (err) {
      if (err.status === 400 && err.data && typeof err.data === 'object') {
        const fe = {}
        for (const [k, v] of Object.entries(err.data)) fe[k] = Array.isArray(v) ? v[0] : String(v)
        setErrors(fe)
        if (fe.non_field_errors || fe.detail) setError(fe.non_field_errors || fe.detail)
      } else setError(errorText(err, t))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label={t('auth.firstName')} error={errors.first_name}>
          <input className={inputCls} autoComplete="given-name" value={form.first_name} onChange={set('first_name')} />
        </Field>
        <Field label={t('auth.lastName')} error={errors.last_name}>
          <input className={inputCls} autoComplete="family-name" value={form.last_name} onChange={set('last_name')} />
        </Field>
      </div>
      <Field label={t('auth.username')} error={errors.username}>
        <input className={inputCls} autoComplete="username" value={form.username} onChange={set('username')} required dir="ltr" />
      </Field>
      <Field label={t('auth.password')} hint={t('auth.passwordHint')} error={errors.password}>
        <input className={inputCls} type="password" autoComplete="new-password" value={form.password} onChange={set('password')} required dir="ltr" />
      </Field>
      <Field label={t('auth.email')} error={errors.email}>
        <input className={inputCls} type="email" autoComplete="email" value={form.email} onChange={set('email')} dir="ltr" />
      </Field>
      <fieldset className="rounded-2xl border border-line p-4">
        <legend className="px-1 text-sm font-semibold text-ink">{t('auth.location')}</legend>
        <p className="mb-3 text-[0.8rem] text-ink-3">{t('auth.createText')}</p>
        <input
          className={inputCls}
          placeholder={t('auth.locationPlaceholder')}
          value={form.location_name}
          onChange={set('location_name')}
          aria-label={t('auth.location')}
        />
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label={t('auth.latitude')} error={errors.latitude}>
            <input className={inputCls} inputMode="decimal" value={form.latitude} onChange={set('latitude')} dir="ltr" />
          </Field>
          <Field label={t('auth.longitude')} error={errors.longitude}>
            <input className={inputCls} inputMode="decimal" value={form.longitude} onChange={set('longitude')} dir="ltr" />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" icon={MapPin} onClick={() => setForm((f) => ({ ...f, ...LAHORE }))}>
            {t('auth.useLahore')}
          </Button>
          <Button type="button" size="sm" variant="secondary" icon={LocateFixed} loading={locating} onClick={locate}>
            {locating ? t('auth.locating') : t('auth.useMyLocation')}
          </Button>
        </div>
      </fieldset>
      {error && (
        <p className="rounded-xl bg-bad-50 px-4 py-2.5 text-sm text-bad-ink" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" loading={busy} disabled={!form.username || !form.password}>
        {t('common.createAccount')}
      </Button>
    </form>
  )
}

// a fixed camera a little closer than the home page's opening shot
const LOGIN_SHOT = { get: () => 0.09 }

const LOGIN_POTS = [
  { kind: 'wheat', moisture: 58, growth: 0.85, ripe: 0.62 },
  { kind: 'rice', moisture: 82, growth: 0.8, ripe: 0.55 },
  { kind: 'sugarcane', moisture: 45, growth: 0.75, ripe: 0.3, active: true },
]

export default function Login() {
  const { t } = useI18n()
  const { status, startDemo } = useAuth()
  const navigate = useNavigate()
  const [tab, setTab] = useState('signin')
  const [demoBusy, setDemoBusy] = useState(false)
  if (status === 'signedIn') return <Navigate to="/app" replace />

  const openDemo = async () => {
    setDemoBusy(true)
    try {
      await startDemo()
      navigate('/app')
    } finally {
      setDemoBusy(false)
    }
  }

  return (
    <div className="grid grid-cols-1 min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      {/* left: the project at a glance */}
      <aside className="relative hidden overflow-hidden bg-night text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="pointer-events-none absolute -start-32 -top-32 size-[34rem] rounded-full bg-canal/30 blur-3xl animate-drift-a" aria-hidden />
        <div className="pointer-events-none absolute -bottom-40 -end-24 size-[30rem] rounded-full bg-wheat/20 blur-3xl animate-drift-b" aria-hidden />
        <Link to="/" className="relative flex items-center gap-3">
          <LogoMark className="size-10" />
          <span className="font-display text-lg font-semibold">{t('app.name')}</span>
        </Link>
        <div className="relative">
          <h1 className="max-w-lg text-[3rem] font-semibold leading-[1.05]">{t('landing.heroTitle')}</h1>
          <ul className="mt-8 space-y-3 text-white/80">
            <li className="flex items-center gap-3">
              <Droplets className="size-5 text-canal-200" aria-hidden /> {t('landing.step3Title')}: {t('landing.step1Facts.2')}
            </li>
            <li className="flex items-center gap-3">
              <CloudRain className="size-5 text-canal-200" aria-hidden /> {t('dash.rainRule', { mm: 10 })}
            </li>
            <li className="flex items-center gap-3">
              <Sprout className="size-5 text-wheat-100" aria-hidden /> {t('landing.step4Source')}
            </li>
          </ul>
        </div>
        <motion.div
          className="relative h-[300px] overflow-hidden rounded-[1.75rem] ring-1 ring-white/10 xl:h-[340px]"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2, duration: 0.7 }}
        >
          {/* an illustration of the prototype (not live data) */}
          <Twin
            mode="landing"
            pots={LOGIN_POTS}
            tank={{ level: 70, low: 25, critical: 10, capacity: 20 }}
            progress={LOGIN_SHOT}
            centered
            className="absolute inset-0"
          />
        </motion.div>
      </aside>

      {/* right: the form */}
      <main className="flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 lg:invisible">
            <LogoMark />
            <span className="font-display font-semibold">{t('app.name')}</span>
          </Link>
          <LanguageToggle />
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          {DEMO_ONLY ? (
            <div>
              <h2 className="text-[2rem] font-semibold">{t('auth.demoOnlyTitle')}</h2>
              <p className="mt-2 text-ink-2">{t('auth.demoOnlyText')}</p>
              <Button size="lg" className="mt-8 w-full" loading={demoBusy} onClick={openDemo}>
                {t('auth.enterDemo')}
              </Button>
            </div>
          ) : (
            <>
              <h2 className="text-[2rem] font-semibold">{tab === 'signin' ? t('auth.signInTitle') : t('auth.createTitle')}</h2>
              <p className="mb-6 mt-1.5 text-ink-2">{tab === 'signin' ? t('auth.signInText') : t('auth.createText')}</p>
              <div className="mb-6">
                <Segmented
                  label="account"
                  value={tab}
                  onChange={setTab}
                  options={[
                    { value: 'signin', label: t('common.signIn') },
                    { value: 'create', label: t('common.createAccount') },
                  ]}
                />
              </div>
              {tab === 'signin' ? <SignInForm /> : <RegisterForm />}
              {DEMO_ENABLED && (
                <div
                  className={clsx(
                    'mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line-strong px-4 py-3',
                  )}
                >
                  <p className="text-sm text-ink-2">{t('auth.demoText')}</p>
                  <Button size="sm" variant="secondary" loading={demoBusy} onClick={openDemo}>
                    {t('common.tryDemo')}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  )
}
