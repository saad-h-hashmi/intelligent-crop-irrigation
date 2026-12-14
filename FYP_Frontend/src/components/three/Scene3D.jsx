// The 3D prototype as a studio product shot. Two modes:
//  - "dashboard": a live copy of the farmer's setup (tank level, soil wetness, running pump); drag to turn it
//  - "landing":   the camera follows the scroll around the product while the studio light goes from night to day
// Quality adapts to the device: soft shadows, ambient occlusion, glow and reflections on capable machines,
// lighter settings on phones, and it steps down by itself if the frame rate drops.
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, Environment, Html, Lightformer, OrbitControls, PerformanceMonitor, SoftShadows } from '@react-three/drei'
import * as THREE from 'three'
import { storage } from '../../lib/storage.js'
import { Cables, Electronics, Floor, plantHeight, POT_BASE, POT_H, POTS, Pot, TANK, Tank, Tube } from './parts.jsx'
import { studioHdri, useSurfaces } from './surfaces.js'
import { Backdrop, Effects, ENV_GAIN, initialTier, Ready, ToneMapper, useOnScreen } from './studio.jsx'

// start fetching the surface textures as soon as this module loads
useSurfaces.preload()

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// ------------------------------------------------------------------ studio looks (night -> dawn -> day)
// top/horizon: the studio backdrop, lighter where it meets the floor; floor: the surface the prototype stands on
const LOOKS = {
  night: {
    top: '#04080c',
    horizon: '#0f1a24',
    floor: '#0b141c',
    env: 0.3,
    key: 0.65,
    keyColor: '#a9c1ff',
    rim: 26,
    rimColor: '#52c4ff',
    pool: 14,
    mirror: 2.2,
  },
  dawn: {
    top: '#a99785',
    horizon: '#dccab6',
    floor: '#d2bfab',
    env: 0.8,
    key: 2.4,
    keyColor: '#ffb47e',
    rim: 10,
    rimColor: '#ffd2a8',
    pool: 2,
    mirror: 0.7,
  },
  day: {
    top: '#d5dad2',
    horizon: '#eef1eb',
    floor: '#e4e8e1',
    env: 1.05,
    key: 3.2,
    keyColor: '#fff3e2',
    rim: 7,
    rimColor: '#ffffff',
    pool: 0,
    mirror: 0,
  },
}
const C = (hex) => new THREE.Color(hex)
const LOOK_COLORS = Object.fromEntries(
  Object.entries(LOOKS).map(([k, v]) => [
    k,
    { top: C(v.top), horizon: C(v.horizon), floor: C(v.floor), keyColor: C(v.keyColor), rimColor: C(v.rimColor) },
  ]),
)

/** Time of day for the landing page: 0 = night, 1 = full day. */
const dayAmount = (p) => smooth(0.16, 0.64, p)

// camera stops for the landing story (scroll progress 0..1)
const SHOTS = [
  { at: 0.0, pos: [5.0, 3.5, 9.4], look: [-0.15, 0.82, 0.35] },
  { at: 0.2, pos: [1.3, 1.75, 3.25], look: [-0.38, 0.98, 0.55] },
  { at: 0.4, pos: [-0.55, 1.55, 3.55], look: [-2.05, 0.22, 1.35] },
  { at: 0.6, pos: [1.9, 2.5, 4.9], look: [-1.35, 1.0, -0.05] },
  { at: 0.8, pos: [2.4, 4.4, 4.3], look: [0.85, 0.9, 0.3] },
  { at: 1.0, pos: [0.9, 3.9, 10.2], look: [-0.1, 0.65, 0.3] },
]

function shotAt(p) {
  let i = 0
  while (i < SHOTS.length - 2 && p > SHOTS[i + 1].at) i++
  const a = SHOTS[i]
  const b = SHOTS[i + 1]
  const t = smooth(a.at, b.at, p)
  return {
    pos: new THREE.Vector3(...a.pos).lerp(new THREE.Vector3(...b.pos), t),
    look: new THREE.Vector3(...a.look).lerp(new THREE.Vector3(...b.look), t),
  }
}

// ------------------------------------------------------------------ quality

// ------------------------------------------------------------------ light, backdrop, floor
function Studio({ mode, progress, tier }) {
  const { scene } = useThree()
  const key = useRef()
  const rim = useRef()
  const pool = useRef()
  const floor = useRef()
  const uniforms = useMemo(() => ({ uTop: { value: C(LOOKS.day.top) }, uHorizon: { value: C(LOOKS.day.horizon) } }), [])
  const landing = mode === 'landing'

  useLayoutEffect(() => {
    scene.fog = new THREE.Fog(LOOKS.day.horizon, landing ? 16 : 14, landing ? 44 : 36)
    return () => {
      scene.fog = null
    }
  }, [scene, landing])

  useFrame(() => {
    const d = landing ? dayAmount(progress?.get?.() ?? 0) : 1
    const [a, b, t] = d < 0.5 ? ['night', 'dawn', d / 0.5] : ['dawn', 'day', (d - 0.5) / 0.5]
    const A = LOOKS[a]
    const B = LOOKS[b]
    const ca = LOOK_COLORS[a]
    const cb = LOOK_COLORS[b]
    const mix = (x, y) => x + (y - x) * t
    uniforms.uTop.value.copy(ca.top).lerp(cb.top, t)
    uniforms.uHorizon.value.copy(ca.horizon).lerp(cb.horizon, t)
    scene.fog.color.copy(uniforms.uHorizon.value)
    scene.environmentIntensity = mix(A.env, B.env) * ENV_GAIN
    if (key.current) {
      key.current.intensity = mix(A.key, B.key)
      key.current.color.copy(ca.keyColor).lerp(cb.keyColor, t)
    }
    if (rim.current) {
      rim.current.intensity = mix(A.rim, B.rim)
      rim.current.color.copy(ca.rimColor).lerp(cb.rimColor, t)
    }
    if (pool.current) pool.current.intensity = mix(A.pool, B.pool)
    if (floor.current) {
      floor.current.color.copy(ca.floor).lerp(cb.floor, t)
      // the glossy floor only shows reflections in the dark opening; by daylight it is plain and matt
      if ('mixStrength' in floor.current) floor.current.mixStrength = mix(A.mirror, B.mirror)
    }
  })

  return (
    <>
      <Backdrop uniforms={uniforms} />
      {/* reflections: a real photographed studio (small CC0 HDRI) plus softbox panels for clean highlights */}
      <Environment resolution={tier === 2 ? 512 : 256} frames={1} files={studioHdri}>
        <Lightformer form="rect" intensity={1.6} color="#ffffff" position={[0, 8, 1]} scale={[12, 7, 1]} />
        <Lightformer form="rect" intensity={2.4} color="#fff3e4" position={[-8, 3, 5]} scale={[3, 8, 1]} />
        <Lightformer form="rect" intensity={1.0} color="#eef7ff" position={[8, 2.5, 4]} scale={[3, 7, 1]} />
        <Lightformer form="rect" intensity={1.8} color="#dff3ff" position={[0, 3, -10]} scale={[14, 3, 1]} />
      </Environment>

      <directionalLight
        ref={key}
        position={[-4.5, 7.5, 5.5]}
        intensity={2.6}
        castShadow
        shadow-mapSize={tier === 2 ? [2048, 2048] : [1024, 1024]}
        shadow-camera-left={-5.5}
        shadow-camera-right={5.5}
        shadow-camera-top={5}
        shadow-camera-bottom={-5}
        shadow-camera-near={1}
        shadow-camera-far={24}
        shadow-bias={-0.00025}
        shadow-normalBias={0.025}
      />
      {/* rim light from behind: the bright edge on leaves, tubes and the tank */}
      <spotLight ref={rim} position={[2.5, 5.5, -7]} angle={0.75} penumbra={1} intensity={6} distance={30} decay={1.6} />
      {/* a pool of light from above for the dark opening shot */}
      {landing && (
        <spotLight ref={pool} position={[-0.4, 8, 2.6]} angle={0.62} penumbra={0.9} intensity={14} distance={20} decay={1.4} color="#cfe3ff" />
      )}
      <hemisphereLight args={['#f2f6ff', '#6f6656', 0.25]} />

      <Floor color={LOOKS.day.floor} reflect={landing && tier === 2} floorRef={floor} />
      <ContactShadows position-y={0.002} scale={15} blur={2.6} far={2.2} resolution={512} opacity={tier === 2 ? 0.42 : 0.5} frames={1} />
    </>
  )
}

// ------------------------------------------------------------------ labels with thin pointer lines

function Callout({ position, value, title, sub, active, emphasis, compact, onClick, onHover }) {
  return (
    <Html position={position} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
      <div className="flex -translate-x-1/2 -translate-y-full flex-col items-center" dir="auto">
        <button
          type="button"
          aria-label={[title, value, sub].filter(Boolean).join(', ')}
          onClick={onClick}
          onPointerEnter={() => onHover?.(true)}
          onPointerLeave={() => onHover?.(false)}
          className={`pointer-events-auto flex items-center gap-2.5 whitespace-nowrap rounded-[11px] border px-2.5 py-1.5 text-start backdrop-blur-md transition duration-200 ${
            emphasis
              ? 'border-canal/40 bg-white shadow-[0_10px_30px_-12px_rgb(8_48_59/0.55)]'
              : 'border-white/70 bg-white/80 shadow-[0_8px_22px_-14px_rgb(8_48_59/0.45)]'
          } ${onClick ? 'cursor-pointer hover:bg-white' : 'cursor-default'}`}
        >
          <span className="num flex items-center gap-1.5 text-[15px] font-semibold leading-none text-ink">
            {active && <span className="size-1.5 animate-pulse rounded-full bg-canal" aria-hidden />}
            {value}
          </span>
          {(!compact || !onClick) && (
            <span className="flex flex-col leading-[1.2]">
              <span className="callout-title text-[11.5px] font-semibold text-ink">{title}</span>
              {sub && !compact && <span className="callout-sub text-[10.5px] text-ink-3">{sub}</span>}
            </span>
          )}
        </button>
        <span className={`h-6 w-px ${emphasis ? 'bg-canal/70' : 'bg-ink/30'}`} />
        <span className={`size-[7px] rounded-full ring-2 ring-white/80 ${emphasis ? 'bg-canal' : 'bg-ink/55'}`} />
      </div>
    </Html>
  )
}

// ------------------------------------------------------------------ the model
function Model({ mode, pots, tank, online, onSelectPot, labels, compact, tier, reduceMotion }) {
  const [hover, setHover] = useState(-1)
  const group = useRef()
  const intro = mode === 'dashboard' && !reduceMotion
  useFrame((_, dt) => {
    if (!group.current || !intro) return
    group.current.rotation.y += (0 - group.current.rotation.y) * Math.min(1, dt * 1.8)
  })
  const channels = [0, 1, 2].map((i) => !!pots[i]?.active)
  return (
    <group ref={group} rotation-y={intro ? -0.32 : 0}>
      <Tank
        level={tank.level == null ? 0 : tank.level / 100}
        low={tank.low}
        critical={tank.critical}
        unknown={tank.level == null}
        capacity={tank.capacity || 20}
        pumping={channels.some(Boolean)}
      />
      <Electronics online={online} channels={channels} />
      <Cables />
      {POTS.map((p, i) => {
        const pot = pots[i]
        const select = pot && onSelectPot ? () => onSelectPot(pot) : undefined
        const hoverPot = (on) => setHover(on ? i : -1)
        return (
          <group key={i}>
            <Tube index={i} active={!!pot?.active} />
            <Pot
              index={i}
              crop={pot ? pot.kind : null}
              moisture={pot ? pot.moisture : 30}
              growth={pot?.growth ?? 0.6}
              ripe={pot?.ripe ?? 0.3}
              active={!!pot?.active}
              hover={hover === i}
              onHover={select ? hoverPot : undefined}
              onSelect={select}
              still={reduceMotion}
            />
            {labels && pot && (
              <Callout
                position={[p.x, POT_BASE + POT_H + 0.16 + plantHeight(pot.kind, pot.growth) + (i % 2) * 0.42, p.z]}
                value={pot.moisture === null || pot.moisture === undefined ? '–' : `${Math.round(pot.moisture)}%`}
                title={compact ? pot.cropName : pot.title}
                sub={pot.statusText || pot.subtitle}
                active={pot.active}
                emphasis={hover === i}
                compact={compact}
                onClick={select}
                onHover={select ? hoverPot : undefined}
              />
            )}
          </group>
        )
      })}
      {labels && (
        <Callout
          position={[TANK.x, TANK.h + 0.32, TANK.z]}
          value={tank.level === null || tank.level === undefined ? '–' : `${Math.round(tank.level)}%`}
          title={tank.title}
          sub={tank.subtitle}
          compact={compact}
        />
      )}
    </group>
  )
}

// ------------------------------------------------------------------ cameras
function LandingRig({ progress, centered = false }) {
  const { camera, size } = useThree()
  const look = useRef(new THREE.Vector3(...SHOTS[0].look))
  const pointer = useRef({ x: 0, y: 0 })
  const shift = useRef(null)
  useEffect(() => () => camera.clearViewOffset(), [camera])
  useFrame((state, dt) => {
    pointer.current.x += (state.pointer.x - pointer.current.x) * Math.min(1, dt * 2)
    pointer.current.y += (state.pointer.y - pointer.current.y) * Math.min(1, dt * 2)
    const p = progress?.get?.() ?? 0
    const shot = shotAt(p)
    const aspect = size.width / Math.max(1, size.height)
    // phones: step back so the whole product still fits
    if (aspect < 1.2)
      shot.pos
        .sub(shot.look)
        .multiplyScalar(1 + (1.2 - aspect) * 0.9)
        .add(shot.look)
    shot.pos.x += pointer.current.x * 0.28
    shot.pos.y += pointer.current.y * 0.16
    const k = Math.min(1, dt * 3)
    camera.position.lerp(shot.pos, k)
    look.current.lerp(shot.look, k)
    camera.lookAt(look.current)
    // wide screens: frame the product on the right, beside the text
    const want = aspect >= 1.2 && !centered ? 0.17 * (1 - smooth(0.9, 1, p)) : 0
    shift.current = shift.current === null ? want : shift.current + (want - shift.current) * k
    camera.setViewOffset(size.width, size.height, -shift.current * size.width, 0, size.width, size.height)
  })
  return null
}

const DASH_TARGET = [-0.1, 0.82, 0.3]
const DASH_DIR = new THREE.Vector3(0.39, 0.5, 0.77).normalize()

/** Keeps the whole model in view whatever the panel's shape: wide panels come closer, tall ones step back. */
function FitDashboard() {
  const { camera, size, controls } = useThree()
  useLayoutEffect(() => {
    const aspect = size.width / Math.max(1, size.height)
    const v = THREE.MathUtils.degToRad(camera.fov) / 2
    const h = Math.atan(Math.tan(v) * aspect)
    const d = Math.max(3.9 / Math.tan(h), 2.35 / Math.tan(v)) * 1.04
    camera.position.copy(new THREE.Vector3(...DASH_TARGET).addScaledVector(DASH_DIR, d))
    camera.lookAt(...DASH_TARGET)
    controls?.update?.()
  }, [camera, size.width, size.height, controls])
  return null
}

export default function Scene3D({
  mode = 'dashboard',
  pots = [],
  tank = { level: null, low: 25, critical: 10 },
  online = true,
  progress,
  onSelectPot,
  labels = false,
  compact = false,
  reduceMotion = false,
  className,
  onReady,
  centered = false,
}) {
  const [tier, setTier] = useState(initialTier)
  const pinned = useMemo(() => !!storage.get('fyp.3dq'), [])
  const box = useRef(null)
  const onScreen = useOnScreen(box)
  const camera = useMemo(() => {
    if (mode === 'landing') return { position: SHOTS[0].pos, fov: 34, near: 0.1, far: 120 }
    return {
      position: new THREE.Vector3(...DASH_TARGET).addScaledVector(DASH_DIR, compact ? 15.5 : 12.6).toArray(),
      fov: 30,
      near: 0.1,
      far: 120,
    }
  }, [mode, compact])
  const dpr = tier === 2 ? [1, 1.75] : tier === 1 ? [1, 1.35] : 1
  return (
    <div ref={box} className={className}>
      <Canvas
        shadows
        dpr={dpr}
        camera={camera}
        frameloop={!onScreen ? 'never' : reduceMotion ? 'demand' : 'always'}
        gl={{
          antialias: tier < 2,
          powerPreference: 'high-performance',
          stencil: false,
        }}
        fallback={null}
      >
        <PerformanceMonitor flipflops={2} onDecline={() => !pinned && setTier((t) => Math.max(0, t - 1))} onFallback={() => !pinned && setTier(0)} />
        <ToneMapper tier={tier} />
        {tier === 2 && <SoftShadows size={16} focus={0.6} samples={12} />}
        <Suspense fallback={null}>
          <Studio mode={mode} progress={progress} tier={tier} />
          <Model
            mode={mode}
            pots={pots}
            tank={tank}
            online={online}
            onSelectPot={onSelectPot}
            labels={labels}
            compact={compact}
            tier={tier}
            reduceMotion={reduceMotion}
          />
          <Effects tier={tier} mode={mode} />
          <Ready onReady={onReady} />
        </Suspense>
        {mode === 'landing' ? (
          <LandingRig progress={progress} centered={centered} />
        ) : (
          <>
            <FitDashboard />
            <OrbitControls
              makeDefault
              target={DASH_TARGET}
              enablePan={false}
              enableZoom={false}
              enableDamping
              dampingFactor={0.07}
              rotateSpeed={0.6}
              minPolarAngle={0.45}
              maxPolarAngle={1.32}
              minAzimuthAngle={-1.35}
              maxAzimuthAngle={1.35}
            />
          </>
        )}
      </Canvas>
    </div>
  )
}
