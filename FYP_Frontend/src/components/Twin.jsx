import { Component, lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react'
import { useReducedMotion } from 'framer-motion'
import { useI18n } from '../i18n/index.jsx'
import { storage } from '../lib/storage.js'
import { soilColor } from '../lib/fieldState.js'

const Scene3D = lazy(() => import('./three/Scene3D.jsx'))

function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')))
  } catch {
    return false
  }
}

/** Weak phones, data saver or a stored choice -> start with the light 2D picture. */
function lowPowerDevice() {
  try {
    const nav = navigator
    if (nav.connection?.saveData) return true
    if (nav.deviceMemory && nav.deviceMemory <= 2) return true
    if (nav.hardwareConcurrency && nav.hardwareConcurrency <= 2) return true
  } catch {
    /* ignore */
  }
  return false
}

// One shared 3D on/off choice, so the dashboard caption, the model and the Settings switch always agree.
const listeners = new Set()
let memoryPref = null // used when browser storage is blocked
const readPref = () => storage.get('fyp.3d', memoryPref)
const subscribe = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function use3DSetting() {
  const pref = useSyncExternalStore(subscribe, readPref, readPref)
  const webgl = useState(hasWebGL)[0]
  const enabled = webgl && (pref === 'on' || (pref !== 'off' && !lowPowerDevice()))
  const set = (on) => {
    memoryPref = on ? 'on' : 'off'
    storage.set('fyp.3d', memoryPref)
    listeners.forEach((fn) => fn())
  }
  return { enabled, webgl, set }
}

export class SceneBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false }
  }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {}
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

/** A light 2D drawing of the prototype in the same studio style, used while 3D loads or where 3D is off. */
export function FlatPrototype({ pots = [], tank, className, cover = false, night = false }) {
  const level = tank?.level === null || tank?.level === undefined ? null : Math.max(0, Math.min(100, tank.level))
  const id = night ? 'n' : 'd'
  const leaf = night ? '#4f7f45' : '#5b8f45'
  return (
    <svg
      viewBox="0 0 640 300"
      className={className}
      role="img"
      aria-label="Prototype: water tank and three pots"
      preserveAspectRatio={cover ? 'xMidYMax slice' : 'xMidYMid meet'}
    >
      <defs>
        <linearGradient id={`fp-bg-${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={night ? '#081018' : '#eef1ec'} />
          <stop offset="0.72" stopColor={night ? '#0c161f' : '#e6eae4'} />
          <stop offset="1" stopColor={night ? '#0e1922' : '#dde2db'} />
        </linearGradient>
        <radialGradient id={`fp-sh-${id}`}>
          <stop offset="0" stopColor="#000" stopOpacity={night ? 0.55 : 0.22} />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`fp-clay-${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="#9b5532" />
          <stop offset="0.45" stopColor="#c47a4d" />
          <stop offset="1" stopColor="#8f4c2c" />
        </linearGradient>
        <linearGradient id={`fp-water-${id}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#9fd8e6" stopOpacity="0.9" />
          <stop offset="1" stopColor="#3f9fb8" stopOpacity="0.9" />
        </linearGradient>
      </defs>
      <rect width="640" height="300" fill={`url(#fp-bg-${id})`} />
      {/* soft floor shadows */}
      <ellipse cx="120" cy="262" rx="70" ry="10" fill={`url(#fp-sh-${id})`} />
      {[0, 1, 2].map((i) => (
        <ellipse key={i} cx={308 + i * 118} cy="262" rx="56" ry="8" fill={`url(#fp-sh-${id})`} />
      ))}
      <ellipse cx="190" cy="276" rx="60" ry="6" fill={`url(#fp-sh-${id})`} />
      {/* tubes */}
      {[0, 1, 2].map((i) => (
        <path
          key={i}
          d={`M${108 + i * 10} 92 C ${120 + i * 10} 60, ${200 + i * 40} 70, ${260 + i * 118} 150`}
          stroke={pots[i]?.active ? '#4fb3cc' : night ? '#3b4d58' : '#cdd9dc'}
          strokeWidth="3.2"
          fill="none"
          strokeLinecap="round"
        />
      ))}
      {/* tank */}
      <rect
        x="70"
        y="100"
        width="100"
        height="160"
        rx="12"
        fill={night ? '#ffffff10' : '#ffffff8c'}
        stroke={night ? '#5d7684' : '#b9ccd1'}
        strokeWidth="1.5"
      />
      {level !== null && <rect x="74" y={256 - (level / 100) * 148} width="92" height={(level / 100) * 148} rx="9" fill={`url(#fp-water-${id})`} />}
      <rect x="66" y="92" width="108" height="12" rx="6" fill={night ? '#c9cdc8' : '#f2f3ef'} stroke={night ? '#8a949a' : '#d4d8d2'} />
      <rect x="104" y="84" width="34" height="8" rx="2" fill="#1d5aa6" />
      {/* electronics on its base */}
      <rect x="150" y="262" width="88" height="8" rx="3" fill="#d6b78c" />
      <rect x="160" y="255" width="38" height="7" rx="1.5" fill="#f0efe8" />
      <rect x="166" y="251" width="20" height="5" rx="1" fill="#16181a" />
      <rect x="204" y="254" width="26" height="8" rx="1.5" fill="#123e78" />
      {/* pots */}
      {[0, 1, 2].map((i) => {
        const x = 260 + i * 118
        const pot = pots[i]
        return (
          <g key={i}>
            <ellipse cx={x + 48} cy="258" rx="50" ry="6" fill="#8f4c2c" />
            <path d={`M${x + 6} 170 h84 l-10 86 h-64 z`} fill={`url(#fp-clay-${id})`} />
            <rect x={x - 1} y="160" width="98" height="16" rx="3" fill={`url(#fp-clay-${id})`} />
            <ellipse cx={x + 48} cy="162" rx="44" ry="5" fill={soilColor(pot?.moisture)} />
            {pot &&
              [...Array(11)].map((_, k) => {
                const dx = 14 + k * 6.8
                const dir = k % 2 ? 1 : -1
                const h = 34 + ((k * 37) % 23)
                return (
                  <path
                    key={k}
                    d={`M${x + dx} 161 q ${dir * 6} -${h * 0.7} ${dir * 18} -${h}`}
                    stroke={leaf}
                    strokeWidth="1.8"
                    fill="none"
                    strokeLinecap="round"
                  />
                )
              })}
          </g>
        )
      })}
    </svg>
  )
}

function useSmallScreen() {
  const query = '(max-width: 640px)'
  const [small, setSmall] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches)
  useEffect(() => {
    const mq = window.matchMedia?.(query)
    if (!mq) return
    const on = () => setSmall(mq.matches)
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])
  return small
}

export default function Twin({
  mode = 'dashboard',
  pots,
  tank,
  online,
  progress,
  onSelectPot,
  labels = false,
  className = '',
  showToggle = false,
  centered = false,
}) {
  const { t } = useI18n()
  const reduce = useReducedMotion()
  const setting = use3DSetting()
  const small = useSmallScreen()
  const [ready, setReady] = useState(false)
  const flat = <FlatPrototype pots={pots} tank={tank} cover night={mode === 'landing'} className="h-full w-full" />
  if (!setting.enabled) {
    return (
      <div className={className}>
        <div className="relative h-full w-full">
          {flat}
          {showToggle && setting.webgl && (
            <div className="absolute end-3 top-3 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-x-2 gap-y-0.5 rounded-2xl bg-white/85 px-3 py-1.5 text-[0.8rem] text-ink-2 shadow-sm backdrop-blur">
              <span>{t('dash.twinOff')}</span>
              <button type="button" onClick={() => setting.set(true)} className="font-semibold text-canal-deep underline underline-offset-2">
                {t('dash.twinTurnOn')}
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }
  return (
    <SceneBoundary fallback={<div className={className}>{flat}</div>}>
      <div className={className}>
        <div className="relative h-full w-full">
          <Suspense fallback={null}>
            <Scene3D
              mode={mode}
              pots={pots}
              tank={tank}
              online={online}
              progress={progress}
              onSelectPot={onSelectPot}
              labels={labels}
              compact={small}
              reduceMotion={!!reduce}
              className="absolute inset-0"
              onReady={() => setReady(true)}
              centered={centered}
            />
          </Suspense>
          {/* the light drawing stays on top until the textured 3D model is ready, then fades away */}
          <div
            aria-hidden
            className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ease-out ${ready ? 'opacity-0' : 'opacity-100'}`}
          >
            {flat}
          </div>
        </div>
      </div>
    </SceneBoundary>
  )
}
