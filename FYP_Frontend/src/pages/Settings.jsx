// Settings: the device and its key, water tank calibration, account and location, display, and the
// fixed rules the server works with.
import { useEffect, useState } from 'react'
import { Copy, Eye, EyeOff, KeyRound, MapPin, LocateFixed, Plus, RefreshCw, Wifi } from 'lucide-react'
import clsx from 'clsx'
import { useI18n } from '../i18n/index.jsx'
import { useAuth } from '../lib/auth.jsx'
import { apiMessage } from '../lib/api.js'
import { useAccountUpdate, useDashboard, useDeviceActions, useDevices, useSystemSettings } from '../lib/queries.js'
import { LanguageToggle } from '../components/Layout.jsx'
import { use3DSetting } from '../components/Twin.jsx'
import Stage3D from '../components/Stage3D.jsx'
import { Switch } from '../components/FieldForm.jsx'
import { Button, ErrorBox, Field, Loading, Modal, PageHeader, Panel, StatusPill, inputCls, useToast } from '../components/ui.jsx'

const LAHORE = { location_name: 'Lahore, Punjab', latitude: '31.5204', longitude: '74.3587' }
const SECTIONS = ['device', 'tank', 'account', 'display', 'rules']
const blank = (v) => v === '' || v === null || v === undefined
const errorText = (err, t) => (err?.status === 0 ? t('errors.network') : apiMessage(err?.data) || t('errors.generic'))

function SaveRow({ error, loading, disabled }) {
  const { t } = useI18n()
  return (
    <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-5">
      {error && (
        <p className="me-auto text-sm text-bad-ink" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" loading={loading} disabled={disabled}>
        {t('common.save')}
      </Button>
    </div>
  )
}

// ------------------------------------------------------------------ device and key
function DeviceSection({ device, live }) {
  const { t, fmt } = useI18n()
  const toast = useToast()
  const { create, update, regenerate, resetCounts } = useDeviceActions()
  const [name, setName] = useState(device?.name || 'ESP32 prototype')
  const [show, setShow] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => setName(device?.name || 'ESP32 prototype'), [device?.name])

  if (!device) {
    const add = async (e) => {
      e.preventDefault()
      setError('')
      try {
        await create.mutateAsync({ name: name.trim() || 'ESP32 prototype' })
        toast(t('settings.saved'))
      } catch (err) {
        setError(errorText(err, t))
      }
    }
    return (
      <Panel id="device" title={t('settings.addDevice')}>
        <form onSubmit={add} className="space-y-4">
          <p className="text-ink-2">{t('settings.addDeviceText')}</p>
          <Field label={t('settings.deviceName')} className="max-w-sm">
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
          </Field>
          {error && <p className="text-sm text-bad-ink">{error}</p>}
          <Button type="submit" icon={Plus} loading={create.isPending}>
            {t('settings.addDevice')}
          </Button>
        </form>
      </Panel>
    )
  }

  const saveName = async (e) => {
    e.preventDefault()
    setError('')
    try {
      await update.mutateAsync({ id: device.id, body: { name: name.trim() } })
      toast(t('settings.saved'))
    } catch (err) {
      setError(errorText(err, t))
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(device.api_key)
      toast(t('settings.copied'))
    } catch {
      setShow(true)
    }
  }
  const renew = async () => {
    try {
      await regenerate.mutateAsync(device.id)
      setShow(true)
      toast(t('settings.newKeyDone'))
    } catch (err) {
      toast(errorText(err, t), 'bad')
    }
    setConfirm(false)
  }
  const restartCounting = async () => {
    try {
      await resetCounts.mutateAsync(device.id)
      toast(t('settings.resetDone'))
    } catch (err) {
      toast(errorText(err, t), 'bad')
    }
  }
  const u = device.uploads
  return (
    <Panel
      id="device"
      title={t('settings.sections.device')}
      action={
        live ? <StatusPill tone={live.online ? 'good' : 'neutral'}>{live.online ? t('nav.deviceOnline') : t('nav.deviceOffline')}</StatusPill> : null
      }
    >
      <form onSubmit={saveName} className="space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('settings.deviceName')}>
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
          </Field>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-ink">{t('settings.status')}</span>
            <p className="flex h-11 items-center text-ink-2">
              {live?.last_seen_at ? t('settings.lastSeen', { ago: fmt.relative(live.last_seen_at) }) : t('settings.never')}
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-paper p-4">
          <div className="flex items-center gap-2">
            <KeyRound className="size-4 text-ink-3" aria-hidden />
            <span className="text-sm font-semibold text-ink">{t('settings.key')}</span>
          </div>
          <p className="mt-0.5 text-[0.8rem] text-ink-3">{t('settings.keyHint')}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code
              className="min-w-0 flex-1 truncate rounded-xl border border-line bg-surface px-3.5 py-2.5 font-mono text-[0.85rem] text-ink"
              dir="ltr"
            >
              {show ? device.api_key : '•'.repeat(Math.min(32, device.api_key?.length || 32))}
            </code>
            <Button type="button" size="sm" variant="secondary" icon={show ? EyeOff : Eye} onClick={() => setShow((s) => !s)}>
              {show ? t('settings.hide') : t('settings.show')}
            </Button>
            <Button type="button" size="sm" variant="secondary" icon={Copy} onClick={copy}>
              {t('settings.copy')}
            </Button>
            <Button type="button" size="sm" variant="ghost" icon={RefreshCw} onClick={() => setConfirm(true)}>
              {t('settings.newKey')}
            </Button>
          </div>
        </div>
        <div className="rounded-2xl bg-paper p-4">
          <div className="flex items-center gap-2">
            <Wifi className="size-4 text-ink-3" aria-hidden />
            <span className="text-sm font-semibold text-ink">{t('settings.uploads')}</span>
          </div>
          <p className="mt-0.5 text-[0.8rem] text-ink-3">{t('settings.uploadsText')}</p>
          {u && u.received + u.missed > 0 ? (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="tnum text-[1.1rem] font-semibold text-ink">
                {t('settings.delivered', { pct: fmt.num(u.delivered_pct, 1) })}
              </span>
              <span className="tnum text-sm text-ink-2">
                {t('settings.uploadsLine', { received: fmt.num(u.received), missed: fmt.num(u.missed) })}
                {u.restarts ? ` · ${t('settings.restarts', { n: u.restarts })}` : ''}
              </span>
              {u.since && <span className="text-sm text-ink-3">{t('settings.uploadsSince', { when: fmt.dateTime(u.since) })}</span>}
              <Button type="button" size="sm" variant="ghost" icon={RefreshCw} loading={resetCounts.isPending} onClick={restartCounting} className="ms-auto">
                {t('settings.resetCounts')}
              </Button>
            </div>
          ) : (
            <p className="mt-3 text-sm text-ink-2">{t('settings.uploadsNone')}</p>
          )}
        </div>
        <SaveRow error={error} loading={update.isPending} disabled={!name.trim() || name.trim() === device.name} />
      </form>

      <Modal open={confirm} onClose={() => setConfirm(false)} title={t('settings.newKeyTitle')}>
        <p className="text-ink-2">{t('settings.newKeyText')}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(false)}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" icon={RefreshCw} loading={regenerate.isPending} onClick={renew}>
            {t('settings.newKey')}
          </Button>
        </div>
      </Modal>
    </Panel>
  )
}

// ------------------------------------------------------------------ tank calibration
function TankDiagram() {
  return (
    <svg viewBox="0 0 120 170" className="h-40 w-auto shrink-0 text-ink-3" aria-hidden>
      <rect x="50" y="8" width="22" height="9" rx="2" fill="#1d5aa6" />
      <circle cx="56" cy="20" r="3.5" fill="#c9cdd1" />
      <circle cx="66" cy="20" r="3.5" fill="#c9cdd1" />
      <rect x="24" y="24" width="74" height="136" rx="10" fill="#ffffff" stroke="#bfcabd" strokeWidth="1.5" />
      <rect x="27" y="92" width="68" height="65" rx="8" fill="#9fd6e2" opacity="0.7" />
      <line x1="104" y1="24" x2="104" y2="156" stroke="currentColor" strokeDasharray="3 3" />
      <line x1="112" y1="24" x2="112" y2="44" stroke="#157a91" strokeWidth="2" />
      <line x1="104" y1="156" x2="110" y2="156" stroke="currentColor" />
      <line x1="108" y1="44" x2="116" y2="44" stroke="#157a91" strokeWidth="2" />
      <line x1="14" y1="44" x2="98" y2="44" stroke="#157a91" strokeDasharray="2 3" />
      <line x1="14" y1="156" x2="98" y2="156" stroke="currentColor" strokeDasharray="2 3" />
    </svg>
  )
}

function TankSection({ device, live }) {
  const { t, fmt } = useI18n()
  const toast = useToast()
  const { update } = useDeviceActions()
  const fromDevice = (d) => ({
    empty: blank(d?.reservoir_empty_cm) ? '' : String(d.reservoir_empty_cm),
    full: blank(d?.reservoir_full_cm) ? '' : String(d.reservoir_full_cm),
    capacity: blank(d?.reservoir_capacity_l) ? '' : String(d.reservoir_capacity_l),
    low: String(d?.low_level_pct ?? 25),
    critical: String(d?.critical_level_pct ?? 10),
  })
  const [v, setV] = useState(() => fromDevice(device))
  const [error, setError] = useState('')
  useEffect(() => setV(fromDevice(device)), [device]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!device) return null
  const set = (k) => (e) => setV((s) => ({ ...s, [k]: e.target.value }))
  const distance = live?.latest?.reservoir_distance_cm
  const save = async (e) => {
    e.preventDefault()
    setError('')
    if (!blank(v.empty) && !blank(v.full) && Number(v.full) >= Number(v.empty)) return setError(t('settings.tankError'))
    if (Number(v.critical) >= Number(v.low)) return setError(t('settings.levelError'))
    const num = (x, dp) => (blank(x) ? null : Number(Number(x).toFixed(dp)))
    try {
      await update.mutateAsync({
        id: device.id,
        body: {
          reservoir_empty_cm: num(v.empty, 1),
          reservoir_full_cm: num(v.full, 1),
          reservoir_capacity_l: num(v.capacity, 2),
          low_level_pct: Math.round(Number(v.low)),
          critical_level_pct: Math.round(Number(v.critical)),
        },
      })
      toast(t('settings.saved'))
    } catch (err) {
      setError(errorText(err, t))
    }
  }
  return (
    <Panel id="tank" title={t('settings.sections.tank')}>
      <form onSubmit={save} className="space-y-5">
        <div className="flex flex-wrap items-start gap-6">
          <Stage3D
            scene="tank"
            distanceCm={distance}
            emptyCm={v.empty}
            fullCm={v.full}
            capacity={Number(v.capacity) || 20}
            low={Number(v.low) || 25}
            critical={Number(v.critical) || 10}
            labels={{
              full: blank(v.full) ? '' : t('settings.markFull', { cm: fmt.num(Number(v.full), 1) }),
              empty: blank(v.empty) ? '' : t('settings.markEmpty', { cm: fmt.num(Number(v.empty), 1) }),
              now: distance === null || distance === undefined ? '' : t('settings.markNow', { cm: fmt.num(distance, 1) }),
            }}
            fallback={
              <div className="flex h-full w-full items-center justify-center">
                <TankDiagram />
              </div>
            }
            className="relative h-[340px] w-full shrink-0 overflow-hidden rounded-2xl border border-line bg-[#eceee9] sm:w-[300px]"
          />
          <div className="min-w-0 flex-1 space-y-4">
            <p className="max-w-xl text-ink-2">{t('settings.tankText')}</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label={t('settings.emptyCm')}>
                <input
                  type="number"
                  inputMode="decimal"
                  min="1"
                  step="0.1"
                  className={clsx(inputCls, 'num')}
                  value={v.empty}
                  onChange={set('empty')}
                />
              </Field>
              <Field label={t('settings.fullCm')}>
                <input type="number" inputMode="decimal" min="0" step="0.1" className={clsx(inputCls, 'num')} value={v.full} onChange={set('full')} />
              </Field>
            </div>
            {distance !== null && distance !== undefined && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-paper px-4 py-3 text-[0.88rem] text-ink-2">
                <span className="me-auto">
                  {t('settings.latestDistance', { cm: fmt.num(distance, 1), ago: fmt.relative(live.latest.recorded_at) })}
                </span>
                <Button type="button" size="sm" variant="secondary" onClick={() => setV((s) => ({ ...s, empty: String(distance) }))}>
                  {t('settings.useEmpty')}
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => setV((s) => ({ ...s, full: String(distance) }))}>
                  {t('settings.useFull')}
                </Button>
              </div>
            )}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label={t('settings.capacity')}>
            <input
              type="number"
              inputMode="decimal"
              min="0.1"
              step="0.1"
              className={clsx(inputCls, 'num')}
              value={v.capacity}
              onChange={set('capacity')}
            />
          </Field>
          <Field label={t('settings.lowPct')}>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              max="100"
              step="1"
              className={clsx(inputCls, 'num')}
              value={v.low}
              onChange={set('low')}
              required
            />
          </Field>
          <Field label={t('settings.criticalPct')}>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              max="99"
              step="1"
              className={clsx(inputCls, 'num')}
              value={v.critical}
              onChange={set('critical')}
              required
            />
          </Field>
        </div>
        <SaveRow error={error} loading={update.isPending} />
      </form>
    </Panel>
  )
}

// ------------------------------------------------------------------ account and location
function AccountSection() {
  const { t } = useI18n()
  const toast = useToast()
  const { user, setUser } = useAuth()
  const save = useAccountUpdate()
  const fromUser = (u) => ({
    first_name: u?.first_name || '',
    last_name: u?.last_name || '',
    email: u?.email || '',
    phone: u?.phone || '',
    location_name: u?.location_name || '',
    latitude: blank(u?.latitude) ? '' : String(u.latitude),
    longitude: blank(u?.longitude) ? '' : String(u.longitude),
  })
  const [v, setV] = useState(() => fromUser(user))
  const [error, setError] = useState('')
  const [locating, setLocating] = useState(false)
  useEffect(() => setV(fromUser(user)), [user]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => setV((s) => ({ ...s, [k]: e.target.value }))
  const locate = () => {
    setError('')
    if (!navigator.geolocation) return setError(t('auth.locationFailed'))
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false)
        setV((s) => ({ ...s, latitude: pos.coords.latitude.toFixed(4), longitude: pos.coords.longitude.toFixed(4) }))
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
    setError('')
    const coord = (x) => (blank(x) ? null : Number(Number(x).toFixed(6)))
    try {
      const me = await save.mutateAsync({ ...v, email: v.email.trim(), latitude: coord(v.latitude), longitude: coord(v.longitude) })
      setUser(me)
      toast(t('settings.saved'))
    } catch (err) {
      setError(errorText(err, t))
    }
  }
  return (
    <Panel id="account" title={t('settings.sections.account')}>
      <form onSubmit={submit} className="space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('auth.firstName')}>
            <input className={inputCls} value={v.first_name} onChange={set('first_name')} autoComplete="given-name" />
          </Field>
          <Field label={t('auth.lastName')}>
            <input className={inputCls} value={v.last_name} onChange={set('last_name')} autoComplete="family-name" />
          </Field>
          <Field label={t('auth.email')}>
            <input type="email" className={inputCls} value={v.email} onChange={set('email')} autoComplete="email" dir="ltr" />
          </Field>
          <Field label={t('auth.phone')}>
            <input type="tel" className={inputCls} value={v.phone} onChange={set('phone')} autoComplete="tel" dir="ltr" />
          </Field>
        </div>
        <p className="text-sm text-ink-3">
          {t('settings.username')}: <span className="font-semibold text-ink-2">{user?.username}</span>
        </p>
        <fieldset className="space-y-4 rounded-2xl bg-paper p-4">
          <legend className="sr-only">{t('auth.location')}</legend>
          <p className="text-sm font-semibold text-ink">{t('auth.location')}</p>
          <p className="-mt-3 text-[0.8rem] text-ink-3">{t('settings.accountText')}</p>
          <input
            className={clsx(inputCls, 'bg-surface')}
            placeholder={t('auth.locationPlaceholder')}
            value={v.location_name}
            onChange={set('location_name')}
            aria-label={t('auth.location')}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('auth.latitude')}>
              <input
                type="number"
                step="0.0001"
                min="-90"
                max="90"
                className={clsx(inputCls, 'num bg-surface')}
                value={v.latitude}
                onChange={set('latitude')}
              />
            </Field>
            <Field label={t('auth.longitude')}>
              <input
                type="number"
                step="0.0001"
                min="-180"
                max="180"
                className={clsx(inputCls, 'num bg-surface')}
                value={v.longitude}
                onChange={set('longitude')}
              />
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" icon={LocateFixed} loading={locating} onClick={locate}>
              {t('auth.useMyLocation')}
            </Button>
            <Button type="button" size="sm" variant="secondary" icon={MapPin} onClick={() => setV((s) => ({ ...s, ...LAHORE }))}>
              {t('auth.useLahore')}
            </Button>
          </div>
        </fieldset>
        <SaveRow error={error} loading={save.isPending} />
      </form>
    </Panel>
  )
}

// ------------------------------------------------------------------ display
function DisplaySection() {
  const { t } = useI18n()
  const three = use3DSetting()
  return (
    <Panel id="display" title={t('settings.sections.display')}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-semibold text-ink">{t('settings.language')}</span>
          <LanguageToggle />
        </div>
        <div className="border-t border-line pt-5">
          {three.webgl ? (
            <Switch checked={three.enabled} onChange={three.set} label={t('settings.show3d')} hint={t('settings.show3dText')} />
          ) : (
            <p className="text-ink-3">{t('settings.no3d')}</p>
          )}
        </div>
      </div>
    </Panel>
  )
}

// ------------------------------------------------------------------ system rules (read only)
const UNIT = [
  [/_mm$/, 'units.mm'],
  [/_hours$/, 'units.h'],
  [/_s$/, 'units.s'],
  [/_min$/, 'units.min'],
  [/_raw$|_raw_dry$|_raw_wet$/, 'units.raw'],
  [/_days_before$/, 'units.days'],
]
function RulesSection() {
  const { t, fmt } = useI18n()
  const settings = useSystemSettings()
  const known = (name) => t(`settings.rule.${name}`) !== `settings.rule.${name}`
  return (
    <Panel id="rules" title={t('settings.sections.rules')}>
      <p className="-mt-1 mb-4 text-sm text-ink-3">{t('settings.rulesText')}</p>
      {settings.isLoading ? (
        <Loading />
      ) : settings.error ? (
        <ErrorBox error={settings.error} onRetry={settings.refetch} />
      ) : (
        <dl className="divide-y divide-line">
          {(settings.data || [])
            .filter((x) => known(x.name))
            .map((x) => {
              const unit = UNIT.find(([re]) => re.test(x.name))
              return (
                <div key={x.name} className="flex items-baseline justify-between gap-4 py-3 first:pt-0 last:pb-0">
                  <dt className="text-ink-2">{t(`settings.rule.${x.name}`)}</dt>
                  <dd className="num shrink-0 font-semibold text-ink">
                    {unit && unit[1] === 'units.raw' ? String(Math.round(Number(x.value))) : fmt.num(Number(x.value))}
                    {unit && <span className="ms-1 font-normal text-ink-3">{t(unit[1])}</span>}
                  </dd>
                </div>
              )
            })}
        </dl>
      )}
    </Panel>
  )
}

export default function Settings() {
  const { t } = useI18n()
  const devices = useDevices()
  const dash = useDashboard()
  const device = devices.data?.[0]
  const live = dash.data?.devices?.find((d) => d.id === device?.id)
  const go = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return (
    <div>
      <PageHeader title={t('settings.title')} text={t('settings.text')} />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav className="hidden lg:block" aria-label={t('settings.title')}>
          <ul className="sticky top-28 space-y-1">
            {SECTIONS.map((s) => (
              <li key={s}>
                <button
                  onClick={() => go(s)}
                  className="w-full rounded-xl px-3 py-2 text-start text-sm font-semibold text-ink-2 transition hover:bg-ink/5 hover:text-ink"
                >
                  {t(`settings.sections.${s}`)}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 space-y-6 [&>section]:scroll-mt-28">
          {devices.isLoading ? (
            <Loading />
          ) : devices.error ? (
            <ErrorBox error={devices.error} onRetry={devices.refetch} />
          ) : (
            <DeviceSection device={device} live={live} />
          )}
          <TankSection device={device} live={live} />
          <AccountSection />
          <DisplaySection />
          <RulesSection />
        </div>
      </div>
    </div>
  )
}
