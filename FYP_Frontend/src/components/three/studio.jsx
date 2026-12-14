// Shared pieces of the 3D "photo studio": quality tiers, the seamless backdrop, post effects,
// tone mapping, the ready signal and on-screen detection. Also <Stage>, a small day-lit studio
// used by the 3D scenes on the field, settings, weather and fertilizer pages.
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, Environment, Lightformer, OrbitControls, PerformanceMonitor, SoftShadows } from '@react-three/drei'
import { Bloom, EffectComposer, N8AO, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import { storage } from '../../lib/storage.js'
import { studioHdri } from './surfaces.js'

// the photographed studio HDRI is much brighter than light panels alone
export const ENV_GAIN = 0.24

// ------------------------------------------------------------------ quality
/** 2 = full (desktop), 1 = light (phones), 0 = basic. A stored 'fyp.3dq' pins it (used for testing). */
export function initialTier() {
  const pinned = storage.get('fyp.3dq')
  if (pinned === 'high') return 2
  if (pinned === 'medium') return 1
  if (pinned === 'low') return 0
  try {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches
    const small = Math.min(window.innerWidth, window.innerHeight) < 700
    return coarse || small ? 1 : 2
  } catch {
    return 1
  }
}

// ------------------------------------------------------------------ backdrop
const backdropVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const backdropFragment = /* glsl */ `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  varying vec3 vDir;
  void main() {
    float h = clamp(vDir.y, 0.0, 1.0);
    gl_FragColor = vec4(mix(uHorizon, uTop, smoothstep(0.0, 0.62, h)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

/** A seamless studio sweep: the backdrop fades into the floor at the horizon, the way a photo studio's paper roll does. */
export function Backdrop({ uniforms, radius = 70 }) {
  return (
    <mesh renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[radius, 48, 24]} />
      <shaderMaterial
        vertexShader={backdropVertex}
        fragmentShader={backdropFragment}
        uniforms={uniforms}
        side={THREE.BackSide}
        depthWrite={false}
        fog={false}
      />
    </mesh>
  )
}

// ------------------------------------------------------------------ post effects and tone mapping
export function Effects({ tier, mode, bloom = 0.6 }) {
  if (tier === 0) return null
  return (
    <EffectComposer multisampling={tier === 2 ? 4 : 0} disableNormalPass>
      {tier === 2 && <N8AO aoRadius={0.38} distanceFalloff={0.55} intensity={2.3} quality="medium" halfRes />}
      <Bloom mipmapBlur luminanceThreshold={1.05} luminanceSmoothing={0.25} intensity={bloom} radius={0.6} />
      {mode === 'landing' && <Vignette offset={0.26} darkness={0.42} />}
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
    </EffectComposer>
  )
}

export function ToneMapper({ tier }) {
  const { gl } = useThree()
  useEffect(() => {
    // with effects on, tone mapping happens in the last effect; otherwise the renderer does it
    gl.toneMapping = tier === 0 ? THREE.NeutralToneMapping : THREE.NoToneMapping
    gl.toneMappingExposure = 1
  }, [gl, tier])
  return null
}

/** Rendered after everything above it has loaded: tells the page the 3D is ready to show. */
export function Ready({ onReady }) {
  const done = useRef(false)
  useFrame(() => {
    if (done.current) return
    done.current = true
    // one frame later, so the first textured image is already on screen
    requestAnimationFrame(() => onReady?.())
  })
  return null
}

export function useOnScreen(ref) {
  const [on, setOn] = useState(true)
  useEffect(() => {
    const el = ref.current
    if (!el || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), {
      rootMargin: '120px',
    })
    io.observe(el)
    return () => io.disconnect()
  }, [ref])
  return on
}

// ------------------------------------------------------------------ a small day-lit studio for page scenes
const DAY = { top: '#cdd4cc', horizon: '#e6ebe3', floor: '#dde2da' }

function DayLights({ tier, shadowSize = 4, keyPosition = [-3.2, 6, 4.2], keyIntensity = 3.2, env = 1.05 }) {
  const { scene } = useThree()
  useLayoutEffect(() => {
    const prev = scene.environmentIntensity
    scene.environmentIntensity = env * ENV_GAIN
    return () => {
      scene.environmentIntensity = prev
    }
  }, [scene, env])
  return (
    <>
      <Environment resolution={tier === 2 ? 512 : 256} frames={1} files={studioHdri}>
        <Lightformer form="rect" intensity={1.6} color="#ffffff" position={[0, 8, 1]} scale={[12, 7, 1]} />
        <Lightformer form="rect" intensity={2.4} color="#fff3e4" position={[-8, 3, 5]} scale={[3, 8, 1]} />
        <Lightformer form="rect" intensity={1.0} color="#eef7ff" position={[8, 2.5, 4]} scale={[3, 7, 1]} />
        <Lightformer form="rect" intensity={1.8} color="#dff3ff" position={[0, 3, -10]} scale={[14, 3, 1]} />
      </Environment>
      <directionalLight
        position={keyPosition}
        intensity={keyIntensity}
        color="#fff3e2"
        castShadow
        shadow-mapSize={tier === 2 ? [2048, 2048] : [1024, 1024]}
        shadow-camera-left={-shadowSize}
        shadow-camera-right={shadowSize}
        shadow-camera-top={shadowSize}
        shadow-camera-bottom={-shadowSize}
        shadow-camera-near={0.5}
        shadow-camera-far={20}
        shadow-bias={-0.00025}
        shadow-normalBias={0.025}
      />
      <spotLight position={[2.5, 5.5, -7]} angle={0.75} penumbra={1} intensity={7} distance={30} decay={1.6} />
      <hemisphereLight args={['#f2f6ff', '#6f6656', 0.25]} />
    </>
  )
}

/**
 * A studio for one page scene: backdrop, floor, lights, soft contact shadows, effects and a turntable.
 *  camera: { position, fov }   target: what the camera looks at and turns around
 */
export function Stage({
  children,
  camera = { position: [3, 2.2, 4], fov: 30 },
  target = [0, 0.6, 0],
  autoRotate = true,
  rotateSpeed = 0.55,
  polar = [0.6, 1.35],
  azimuth = null,
  reduceMotion = false,
  className,
  onReady,
  shadowSize = 4,
  contactScale = 8,
  fog = [12, 30],
  keyPosition,
  keyIntensity,
  env,
  look = DAY,
  bloom,
  controls = true,
  backdrop = true,
  ground = true,
}) {
  const [tier, setTier] = useState(initialTier)
  const pinned = useMemo(() => !!storage.get('fyp.3dq'), [])
  const box = useRef(null)
  const onScreen = useOnScreen(box)
  const uniforms = useMemo(
    () => ({ uTop: { value: new THREE.Color(look.top) }, uHorizon: { value: new THREE.Color(look.horizon) } }),
    [look.top, look.horizon],
  )
  const dpr = tier === 2 ? [1, 1.75] : tier === 1 ? [1, 1.35] : 1
  const cam = useMemo(() => ({ near: 0.05, far: 120, ...camera }), [camera])
  return (
    <div ref={box} className={className}>
      <Canvas
        shadows
        dpr={dpr}
        camera={cam}
        frameloop={!onScreen ? 'never' : reduceMotion ? 'demand' : 'always'}
        gl={{ antialias: tier < 2, powerPreference: 'high-performance', stencil: false }}
        fallback={null}
      >
        <PerformanceMonitor flipflops={2} onDecline={() => !pinned && setTier((t) => Math.max(0, t - 1))} onFallback={() => !pinned && setTier(0)} />
        <ToneMapper tier={tier} />
        {tier === 2 && <SoftShadows size={16} focus={0.6} samples={12} />}
        <fog attach="fog" args={[look.horizon, fog[0], fog[1]]} />
        <Suspense fallback={null}>
          {backdrop && <Backdrop uniforms={uniforms} />}
          <DayLights tier={tier} shadowSize={shadowSize} keyPosition={keyPosition} keyIntensity={keyIntensity} env={env} />
          {ground && (
            <>
              <mesh rotation-x={-Math.PI / 2} receiveShadow>
                <planeGeometry args={[90, 90]} />
                <meshStandardMaterial color={look.floor} roughness={0.94} metalness={0} />
              </mesh>
              <ContactShadows
                position-y={0.002}
                scale={contactScale}
                blur={2.4}
                far={2}
                resolution={512}
                opacity={tier === 2 ? 0.42 : 0.5}
                frames={1}
              />
            </>
          )}
          {children}
          <Effects tier={tier} bloom={bloom} />
          <Ready onReady={onReady} />
        </Suspense>
        {controls && (
          <OrbitControls
            makeDefault
            target={target}
            enablePan={false}
            enableZoom={false}
            enableDamping
            dampingFactor={0.07}
            rotateSpeed={0.6}
            autoRotate={autoRotate && !reduceMotion}
            autoRotateSpeed={rotateSpeed}
            minPolarAngle={polar[0]}
            maxPolarAngle={polar[1]}
            {...(azimuth ? { minAzimuthAngle: azimuth[0], maxAzimuthAngle: azimuth[1] } : {})}
          />
        )}
      </Canvas>
    </div>
  )
}
