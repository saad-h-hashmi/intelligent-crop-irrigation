// The pieces of the 3D prototype, modelled like a product shot: clay pots on saucers, soil that darkens
// and shines when wet, a clear 20 L tank with real-looking water, silicone tubes with water flowing
// through them, and the electronics (ESP32, relay board, sensors) on a plywood base.
// 1 unit = 20 cm. Everything is built in code (no downloaded models), so it loads fast and offline.
import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { MeshReflectorMaterial, RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import { breadboardTexture, rng, tankScaleTexture } from './textures.js'
import { latheUVs, useSurfaces } from './surfaces.js'
import { Crop } from './plants.jsx'

// ------------------------------------------------------------------ layout
export const POT_BASE = 0.018 // the pot sits in its saucer
export const POT_H = 0.9
export const POT_R = 0.565
export const SOIL_LOCAL = 0.825 // soil surface inside the pot (local height)
export const SOIL_TOP = POT_BASE + SOIL_LOCAL
export const SOIL_R = 0.49
export const TANK = { x: -2.4, z: -0.25, r: 0.68, h: 1.72 }
export const TANK_INNER = TANK.h - 0.12
export const POTS = [
  { x: -0.62, z: 0.32 },
  { x: 0.84, z: 0.32 },
  { x: 2.3, z: 0.32 },
]
export const ELEC = { x: -1.85, z: 1.55, s: 1.55, rot: -0.18 }

/** Where each tube ends inside its pot (world space). */
export const outletOf = (i) => new THREE.Vector3(POTS[i].x - 0.2, SOIL_TOP + 0.15, POTS[i].z - 0.3)
/** Top of the soil probe in each pot, where its cable starts (world space). */
export const probeTopOf = (i) => new THREE.Vector3(POTS[i].x + 0.27, SOIL_TOP + 0.3, POTS[i].z + 0.2)

/** How tall the crop stands above the soil (model units), from its kind and growth. */
export const plantHeight = (kind, growth = 0.6) => {
  const g = Math.min(1, Math.max(0, (growth - 0.25) / 0.75))
  return kind === 'sugarcane' || kind === 'maize' ? 0.55 + 0.9 * g : 0.3 + 0.45 * g
}

const tmpO = new THREE.Object3D()
const tmpC = new THREE.Color()

/** A point on the electronics plate (local, in plate units) in world space. */
export function elecToWorld(x, y, z) {
  const v = new THREE.Vector3(x, y, z).multiplyScalar(ELEC.s).applyAxisAngle(new THREE.Vector3(0, 1, 0), ELEC.rot)
  return v.add(new THREE.Vector3(ELEC.x, 0, ELEC.z))
}

// ------------------------------------------------------------------ studio floor
export function Floor({ color = '#e4e8e2', reflect = false, floorRef }) {
  return (
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[90, 90]} />
      {reflect ? (
        <MeshReflectorMaterial
          ref={floorRef}
          color={color}
          blur={[400, 110]}
          resolution={1024}
          mixBlur={1}
          mixStrength={2.2}
          mixContrast={1}
          mirror={0.6}
          depthScale={0.9}
          minDepthThreshold={0.35}
          maxDepthThreshold={1.3}
          roughness={0.9}
          metalness={0.1}
        />
      ) : (
        <meshStandardMaterial ref={floorRef} color={color} roughness={0.94} metalness={0} />
      )}
    </mesh>
  )
}

/** A soft ring on the floor around a pot, shown while the pointer is over it. */
function Halo({ show }) {
  const ref = useRef()
  useFrame((_, dt) => {
    if (!ref.current) return
    const m = ref.current.material
    m.opacity += ((show ? 0.9 : 0) - m.opacity) * Math.min(1, dt * 8)
    ref.current.visible = m.opacity > 0.01
  })
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} position-y={0.004} visible={false}>
      <ringGeometry args={[0.64, 0.665, 96]} />
      <meshBasicMaterial color="#1aa3c0" transparent opacity={0} toneMapped={false} depthWrite={false} />
    </mesh>
  )
}

// ------------------------------------------------------------------ clay pot, saucer, soil, probe, crop
const potProfile = () =>
  [
    [0, 0],
    [0.36, 0],
    [0.376, 0.008],
    [0.386, 0.03],
    [0.5, 0.7],
    [0.507, 0.716],
    [0.55, 0.726],
    [0.562, 0.742],
    [0.566, 0.87],
    [0.561, 0.89],
    [0.549, 0.9],
    [0.527, 0.898],
    [0.516, 0.885],
    [0.506, 0.858],
    [0.481, 0.78],
    [0, 0.78],
  ].map(([r, y]) => new THREE.Vector2(r, y))

const saucerProfile = () =>
  [
    [0, 0],
    [0.43, 0],
    [0.48, 0.01],
    [0.512, 0.05],
    [0.516, 0.064],
    [0.506, 0.066],
    [0.478, 0.03],
    [0.43, 0.02],
    [0, 0.02],
  ].map(([r, y]) => new THREE.Vector2(r, y))

function useClayMaterial() {
  const s = useSurfaces()
  return useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: s.clayAlbedo,
        normalMap: s.clayNormal,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughnessMap: s.clayRough,
        roughness: 1,
        metalness: 0,
        envMapIntensity: 0.85,
      }),
    [s.clayAlbedo, s.clayNormal, s.clayRough],
  )
}

/** A lathe with even texture spacing (see latheUVs). */
const lathe = (profile, segments, opts) => latheUVs(new THREE.LatheGeometry(profile, segments), profile, segments, opts)

function Soil({ wetness, seed }) {
  const s = useSurfaces()
  const mat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        map: s.soilAlbedo,
        normalMap: s.soilNormal,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughnessMap: s.soilRough,
        roughness: 1,
        clearcoat: 0,
        clearcoatRoughness: 0.28,
        envMapIntensity: 0.4,
      }),
    [s.soilAlbedo, s.soilNormal, s.soilRough],
  )
  const clodMat = useMemo(() => new THREE.MeshStandardMaterial({ map: s.soilAlbedo, roughness: 0.92, envMapIntensity: 0.45 }), [s.soilAlbedo])
  const geo = useMemo(() => {
    const g = new THREE.RingGeometry(0.002, SOIL_R, 96, 22)
    const p = g.attributes.position
    const r = rng(seed * 41 + 3)
    const bumps = Array.from({ length: 14 }, () => [(r() - 0.5) * 0.9, (r() - 0.5) * 0.9, 0.04 + r() * 0.1, (r() - 0.5) * 0.012])
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)
      const y = p.getY(i)
      const d = Math.hypot(x, y) / SOIL_R
      let h = 0.018 * (1 - d * d)
      for (const [bx, by, br, bh] of bumps) h += bh * Math.exp(-((x - bx) ** 2 + (y - by) ** 2) / (br * br))
      p.setZ(i, h * (1 - Math.pow(d, 6)))
    }
    g.computeVertexNormals()
    g.rotateX(-Math.PI / 2)
    // finer crumbs, and a different patch of the texture in every pot
    const uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.6 + seed * 0.137, uv.getY(i) * 1.6 + seed * 0.291)
    return g
  }, [seed])
  const clods = useRef()
  useLayoutEffect(() => {
    const m = clods.current
    if (!m) return
    const r = rng(seed * 59 + 1)
    for (let i = 0; i < 140; i++) {
      const a = r() * Math.PI * 2
      const d = Math.sqrt(r()) * (SOIL_R - 0.04)
      const s = 0.006 + Math.pow(r(), 2.2) * 0.02
      tmpO.position.set(Math.cos(a) * d, 0.012 * (1 - (d / SOIL_R) ** 2) + s * 0.35, Math.sin(a) * d)
      tmpO.rotation.set(r() * 6, r() * 6, r() * 6)
      tmpO.scale.set(s, s * (0.6 + r() * 0.4), s)
      tmpO.updateMatrix()
      m.setMatrixAt(i, tmpO.matrix)
      m.setColorAt(i, tmpC.set(r() > 0.85 ? '#f2e6d6' : r() > 0.4 ? '#ffffff' : '#c9b8a8'))
    }
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  }, [seed])
  // wet soil is darker and slightly glossy; dry soil is pale and matt (tints multiply the photo-like texture)
  const dryTint = useMemo(() => new THREE.Color(1.3, 1.16, 1.02), [])
  const wetTint = useMemo(() => new THREE.Color(0.58, 0.48, 0.4), [])
  const target = useMemo(() => new THREE.Color(), [])
  useFrame((_, dt) => {
    const k = Math.min(1, dt * 2.5)
    target.copy(dryTint).lerp(wetTint, wetness)
    mat.color.lerp(target, k)
    clodMat.color.lerp(target, k)
    // soil stays rough; only near saturation does a thin film of water make it shine
    mat.roughness += (1 - wetness * 0.22 - mat.roughness) * k
    mat.clearcoat += (Math.max(0, wetness - 0.82) * 2.2 - mat.clearcoat) * k
  })
  return (
    <group position-y={SOIL_LOCAL}>
      <mesh geometry={geo} material={mat} receiveShadow />
      <instancedMesh ref={clods} args={[undefined, clodMat, 140]} castShadow receiveShadow>
        <dodecahedronGeometry args={[1, 0]} />
      </instancedMesh>
    </group>
  )
}

/** Capacitive soil moisture sensor pushed into the soil, with its connector. */
function Probe() {
  return (
    <group position={[0.27, SOIL_LOCAL - 0.2, 0.2]} rotation={[0.08, -0.6, -0.05]}>
      <mesh position-y={0.25} castShadow>
        <boxGeometry args={[0.115, 0.49, 0.009]} />
        <meshPhysicalMaterial color="#17191b" roughness={0.42} clearcoat={0.6} clearcoatRoughness={0.25} />
      </mesh>
      <mesh position={[0, 0.25, 0.0048]}>
        <planeGeometry args={[0.1, 0.47]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.08} />
      </mesh>
      <mesh position={[0.012, 0.4, 0.007]} castShadow>
        <boxGeometry args={[0.04, 0.04, 0.008]} />
        <meshStandardMaterial color="#0d0e0f" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.505, 0.0]} castShadow>
        <boxGeometry args={[0.06, 0.03, 0.035]} />
        <meshStandardMaterial color="#efeee8" roughness={0.55} />
      </mesh>
    </group>
  )
}

/** Water falling from the tube outlet onto the soil, with rings where it lands. */
function Watering({ index, active }) {
  const out = outletOf(index)
  const pot = POTS[index]
  const local = useMemo(() => new THREE.Vector3(out.x - pot.x, out.y, out.z - pot.z), [out.x, out.y, out.z, pot.x, pot.z])
  const drops = useRef()
  const rings = useRef()
  const stream = useRef()
  const fall = local.y - SOIL_TOP - 0.01
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    if (stream.current) {
      stream.current.visible = active
      stream.current.material.opacity = 0.42 + Math.sin(t * 30) * 0.05
    }
    if (drops.current) {
      for (let i = 0; i < 14; i++) {
        const u = (t * 1.9 + i / 14) % 1
        tmpO.position.set(local.x + Math.sin(i * 12.9) * 0.008, local.y - u * fall, local.z + Math.cos(i * 7.3) * 0.008)
        tmpO.scale.setScalar(active ? 0.9 - u * 0.3 : 0.0001)
        tmpO.updateMatrix()
        drops.current.setMatrixAt(i, tmpO.matrix)
      }
      drops.current.instanceMatrix.needsUpdate = true
    }
    if (rings.current) {
      rings.current.children.forEach((ring, i) => {
        const u = (t * 0.9 + i / 3) % 1
        ring.scale.setScalar(0.3 + u * 1.6)
        ring.material.opacity = active ? (1 - u) * 0.55 : 0
        ring.visible = active
      })
    }
  })
  return (
    <group>
      <mesh ref={stream} position={[local.x, local.y - fall / 2, local.z]} visible={false}>
        <cylinderGeometry args={[0.006, 0.01, fall, 8, 1, true]} />
        <meshPhysicalMaterial color="#d9f2f8" transparent opacity={0.45} roughness={0.05} envMapIntensity={2} depthWrite={false} />
      </mesh>
      <instancedMesh ref={drops} args={[undefined, undefined, 14]}>
        <sphereGeometry args={[0.012, 10, 8]} />
        <meshPhysicalMaterial color="#e6f7fb" roughness={0.02} envMapIntensity={2.2} transparent opacity={0.85} />
      </instancedMesh>
      <group ref={rings} position={[local.x, SOIL_TOP + 0.012, local.z]}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} rotation-x={-Math.PI / 2} visible={false}>
            <ringGeometry args={[0.035, 0.042, 40]} />
            <meshBasicMaterial color="#d8f3fa" transparent opacity={0} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

export function Pot({
  index,
  crop = 'wheat',
  moisture = 50,
  growth = 0.6,
  ripe = 0,
  active = false,
  hover = false,
  onSelect,
  onHover,
  still = false,
  children,
}) {
  const p = POTS[index]
  const clay = useClayMaterial()
  const waterN = useSurfaces().waterNormal
  const potGeo = useMemo(() => lathe(potProfile(), 128, { around: 2, perUnit: 1.33 }), [])
  const saucerGeo = useMemo(() => lathe(saucerProfile(), 128, { around: 2, perUnit: 1.33 }), [])
  const wetness = moisture === null || moisture === undefined ? 0.45 : Math.min(1, Math.max(0, moisture / 100))
  const flooded = crop === 'rice' && wetness > 0.78
  const lift = useRef()
  useFrame((_, dt) => {
    if (!lift.current) return
    lift.current.position.y += ((hover ? 0.025 : 0) - lift.current.position.y) * Math.min(1, dt * 8)
  })
  return (
    <group
      position={[p.x, 0, p.z]}
      onClick={(e) => {
        if (!onSelect) return
        e.stopPropagation()
        onSelect()
      }}
      onPointerOver={(e) => {
        if (!onSelect) return
        e.stopPropagation()
        onHover?.(true)
        document.body.style.cursor = 'pointer'
      }}
      onPointerOut={() => {
        if (!onSelect) return
        onHover?.(false)
        document.body.style.cursor = ''
      }}
    >
      <Halo show={hover} />
      <mesh geometry={saucerGeo} material={clay} castShadow receiveShadow />
      <group ref={lift}>
        <group position-y={POT_BASE}>
          <mesh geometry={potGeo} material={clay} castShadow receiveShadow />
          <Soil wetness={wetness} seed={index * 17 + 3} />
          {flooded && (
            <mesh position-y={SOIL_LOCAL + 0.03} rotation-x={-Math.PI / 2}>
              <circleGeometry args={[SOIL_R + 0.005, 64]} />
              <meshPhysicalMaterial
                color="#26352e"
                transparent
                opacity={0.62}
                roughness={0.22}
                metalness={0}
                envMapIntensity={0.08}
                depthWrite={false}
                normalMap={waterN}
                normalScale={[0.3, 0.3]}
              />
            </mesh>
          )}
          <Probe />
          <group position-y={SOIL_LOCAL + 0.01}>
            <Crop kind={crop} growth={growth} ripe={ripe} seed={index * 31 + 5} still={still} />
          </group>
        </group>
        <Watering index={index} active={active} />
      </group>
      {children}
    </group>
  )
}

// ------------------------------------------------------------------ water tank: clear plastic, real water, pumps, ultrasonic sensor
const tankProfile = (r, h) => {
  const pts = [
    [0, 0],
    [r - 0.07, 0],
    [r - 0.02, 0.012],
    [r, 0.055],
  ]
  for (const f of [0.3, 0.55, 0.8]) {
    const y = h * f
    pts.push([r, y - 0.035], [r + 0.009, y - 0.012], [r + 0.009, y + 0.012], [r, y + 0.035])
  }
  pts.push([r, h - 0.1], [r - 0.03, h - 0.035], [r - 0.06, h - 0.015], [r - 0.062, h])
  return pts.map(([a, b]) => new THREE.Vector2(a, b))
}

function Bubbles({ on, topRef }) {
  const ref = useRef()
  const N = 26
  const seeds = useMemo(() => Array.from({ length: N }, (_, i) => rng(i * 7 + 3)()), [])
  useFrame(({ clock }) => {
    const m = ref.current
    if (!m) return
    const t = clock.elapsedTime
    const top = topRef.current
    for (let i = 0; i < N; i++) {
      const pump = i % 3
      const u = (t * (0.35 + seeds[i] * 0.3) + seeds[i]) % 1
      tmpO.position.set(-0.24 + pump * 0.26 + Math.sin(t * 3 + i) * 0.015, 0.14 + u * Math.max(0, top - 0.14), 0.18 + Math.cos(t * 2 + i) * 0.015)
      tmpO.scale.setScalar(on && top > 0.2 ? 0.6 + seeds[i] * 0.8 : 0.0001)
      tmpO.updateMatrix()
      m.setMatrixAt(i, tmpO.matrix)
    }
    m.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, N]}>
      <sphereGeometry args={[0.012, 8, 6]} />
      <meshPhysicalMaterial color="#ffffff" transparent opacity={0.55} roughness={0} envMapIntensity={2.5} depthWrite={false} />
    </instancedMesh>
  )
}

export function Tank({ level = 0.5, low = 25, critical = 10, unknown = false, capacity = 20, pumping = false }) {
  const water = useRef()
  const surface = useRef()
  const waterTop = useRef(0.5)
  const shown = useRef(level)
  const waterGeo = useMemo(() => new THREE.CylinderGeometry(TANK.r - 0.014, TANK.r - 0.014, 1, 72, 1).translate(0, 0.5, 0), [])
  const bodyGeo = useMemo(() => lathe(tankProfile(TANK.r, TANK.h), 128, { around: 4, perUnit: 1 }), [])
  const surf = useSurfaces()
  const lidGeo = useMemo(
    () =>
      new THREE.LatheGeometry(
        [
          [TANK.r - 0.036, 0],
          [TANK.r - 0.04, 0.045],
          [TANK.r - 0.055, 0.062],
          [TANK.r - 0.09, 0.07],
          [0, 0.07],
        ].map(([a, b]) => new THREE.Vector2(a, b)),
        96,
      ),
    [],
  )
  const scale = useMemo(() => tankScaleTexture(capacity), [capacity])
  const yb = 0.014
  const stickerH = TANK_INNER * (1024 / (1024 - 40))
  const stickerY = yb - (20 / 1024) * stickerH
  useFrame((_, dt) => {
    shown.current += (level - shown.current) * Math.min(1, dt * 2)
    const h = Math.max(0.012, shown.current * TANK_INNER)
    if (water.current) water.current.scale.y = h
    if (surface.current) surface.current.position.y = yb + h
    waterTop.current = yb + h - 0.02
    surf.waterNormal.offset.x = (surf.waterNormal.offset.x + dt * 0.012) % 1
    surf.waterNormal.offset.y = (surf.waterNormal.offset.y + dt * 0.007) % 1
  })
  return (
    <group position={[TANK.x, 0, TANK.z]}>
      {/* clear plastic body */}
      <mesh geometry={bodyGeo} renderOrder={3}>
        <meshPhysicalMaterial
          color="#ffffff"
          transparent
          opacity={0.16}
          roughness={1}
          roughnessMap={surf.scratchRough}
          metalness={0}
          clearcoat={1}
          clearcoatRoughness={0.7}
          clearcoatRoughnessMap={surf.scratchRough}
          envMapIntensity={2.2}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      {/* water: a clear, faintly blue body with a bright surface and a meniscus line on the wall */}
      {!unknown && (
        <group>
          <mesh ref={water} geometry={waterGeo} position-y={yb} renderOrder={1}>
            <meshPhysicalMaterial color="#6fb9cc" transparent opacity={0.46} roughness={0.08} envMapIntensity={0.9} depthWrite={false} />
          </mesh>
          <group ref={surface}>
            <mesh rotation-x={-Math.PI / 2} renderOrder={2}>
              <circleGeometry args={[TANK.r - 0.014, 72]} />
              <meshPhysicalMaterial
                color="#c7ecf3"
                transparent
                opacity={0.55}
                roughness={0.02}
                clearcoat={1}
                clearcoatRoughness={0.02}
                envMapIntensity={2.2}
                depthWrite={false}
                normalMap={surf.waterNormal}
                normalScale={[0.35, 0.35]}
              />
            </mesh>
            <mesh rotation-x={Math.PI / 2} renderOrder={2}>
              <torusGeometry args={[TANK.r - 0.012, 0.006, 6, 96]} />
              <meshStandardMaterial color="#eefafc" transparent opacity={0.7} roughness={0.1} depthWrite={false} />
            </mesh>
          </group>
        </group>
      )}
      {/* printed litre scale */}
      <mesh position-y={stickerY + stickerH / 2} renderOrder={4}>
        <cylinderGeometry args={[TANK.r + 0.002, TANK.r + 0.002, stickerH, 24, 1, true, 0.12, 0.5]} />
        <meshStandardMaterial map={scale} transparent depthWrite={false} roughness={0.5} />
      </mesh>
      {/* low and critical marks, printed beside the litre scale */}
      {[
        [low, '#f0a81c'],
        [critical, '#e0463f'],
      ].map(([pct, color]) => (
        <mesh key={color} position-y={yb + (pct / 100) * TANK_INNER} renderOrder={4}>
          <cylinderGeometry args={[TANK.r + 0.003, TANK.r + 0.003, 0.014, 16, 1, true, 0.66, 0.2]} />
          <meshBasicMaterial color={color} transparent opacity={0.95} toneMapped={false} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      ))}
      {/* three submersible pumps on the bottom */}
      {[-0.26, 0, 0.26].map((x) => (
        <group key={x} position={[x, 0.07, 0.18]}>
          <mesh rotation-z={Math.PI / 2} castShadow>
            <cylinderGeometry args={[0.058, 0.058, 0.2, 24]} />
            <meshPhysicalMaterial color="#1b1e21" roughness={0.38} clearcoat={0.4} />
          </mesh>
          <mesh position={[0.02, 0.07, 0]}>
            <cylinderGeometry args={[0.016, 0.016, 0.08, 12]} />
            <meshStandardMaterial color="#2a2e32" roughness={0.4} />
          </mesh>
        </group>
      ))}
      <Bubbles on={pumping && !unknown} topRef={waterTop} />
      {/* screw lid with ribbed edge */}
      <group position-y={TANK.h - 0.012}>
        <mesh geometry={lidGeo} castShadow receiveShadow>
          <meshStandardMaterial color="#f1f2ee" roughness={0.5} envMapIntensity={0.9} />
        </mesh>
        <LidRibs />
        <Ultrasonic />
      </group>
    </group>
  )
}

function LidRibs() {
  const ref = useRef()
  useLayoutEffect(() => {
    const m = ref.current
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2
      tmpO.position.set(Math.cos(a) * (TANK.r - 0.034), 0.022, Math.sin(a) * (TANK.r - 0.034))
      tmpO.rotation.set(0, -a, 0)
      tmpO.scale.set(1, 1, 1)
      tmpO.updateMatrix()
      m.setMatrixAt(i, tmpO.matrix)
    }
    m.instanceMatrix.needsUpdate = true
  }, [])
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, 72]}>
      <boxGeometry args={[0.008, 0.036, 0.012]} />
      <meshStandardMaterial color="#e6e8e3" roughness={0.55} />
    </instancedMesh>
  )
}

/** HC-SR04 on the lid, its two transducers looking down at the water. */
function Ultrasonic() {
  return (
    <group position={[0.05, 0.07, 0.12]}>
      <mesh position-y={0.006} castShadow>
        <boxGeometry args={[0.225, 0.009, 0.1]} />
        <meshPhysicalMaterial color="#1d5aa6" roughness={0.38} clearcoat={0.5} />
      </mesh>
      <mesh position={[0, 0.014, -0.028]}>
        <boxGeometry args={[0.05, 0.012, 0.022]} />
        <meshStandardMaterial color="#b8bcc0" metalness={0.9} roughness={0.25} />
      </mesh>
      {[-0.015, 0.015].map((x) => (
        <mesh key={x} position={[x, 0.016, 0.03]}>
          <boxGeometry args={[0.016, 0.012, 0.016]} />
          <meshStandardMaterial color="#111" roughness={0.5} />
        </mesh>
      ))}
      {/* four header pins at the back edge */}
      {[-0.03, -0.01, 0.01, 0.03].map((x) => (
        <mesh key={x} position={[x, 0.03, -0.045]}>
          <boxGeometry args={[0.005, 0.045, 0.005]} />
          <meshStandardMaterial color="#d4b15a" metalness={1} roughness={0.3} />
        </mesh>
      ))}
      {/* the transducers hang under the lid, inside the tank */}
      {[-0.068, 0.068].map((x) => (
        <group key={x} position={[x, -0.1, 0]}>
          <mesh>
            <cylinderGeometry args={[0.04, 0.04, 0.06, 32]} />
            <meshStandardMaterial color="#c9cdd1" metalness={0.95} roughness={0.28} />
          </mesh>
          <mesh position-y={-0.031} rotation-x={Math.PI / 2}>
            <circleGeometry args={[0.034, 32]} />
            <meshStandardMaterial color="#202326" roughness={0.8} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

// ------------------------------------------------------------------ silicone tube from a pump to its pot, with water flowing inside
export function tubeCurve(index) {
  const pumpX = TANK.x - 0.26 + index * 0.26
  const pot = POTS[index]
  const out = outletOf(index)
  const lidY = TANK.h + 0.06
  const exitX = TANK.x - 0.2 + index * 0.2
  const exitZ = TANK.z - 0.05
  const floorY = 0.03
  const laneZ = pot.z - 0.8 - index * 0.07
  const backZ = TANK.z - TANK.r - 0.12 - index * 0.06
  return new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(pumpX + 0.02, 0.15, TANK.z + 0.18),
      new THREE.Vector3(pumpX + 0.02, 0.55, TANK.z + 0.12),
      new THREE.Vector3(exitX, TANK.h - 0.3, exitZ),
      new THREE.Vector3(exitX, lidY + 0.05, exitZ),
      new THREE.Vector3(exitX + 0.02, lidY + 0.2 + index * 0.03, exitZ - 0.32),
      new THREE.Vector3(exitX + 0.08, TANK.h * 0.55, backZ),
      new THREE.Vector3(exitX + 0.3, floorY, backZ - 0.18),
      new THREE.Vector3(TANK.x + 1.05, floorY, laneZ),
      new THREE.Vector3(pot.x - 0.3, floorY, laneZ),
      new THREE.Vector3(pot.x - 0.2, 0.05, pot.z - 0.66),
      new THREE.Vector3(pot.x - 0.21, POT_BASE + POT_H * 0.6, pot.z - 0.58),
      new THREE.Vector3(pot.x - 0.22, POT_BASE + POT_H + 0.09, pot.z - 0.53),
      new THREE.Vector3(out.x - 0.01, out.y + 0.08, out.z - 0.1),
      out,
    ],
    false,
    'centripetal',
  )
}

const flowVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const flowFragment = /* glsl */ `
  uniform float uTime;
  uniform float uFill;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float s = fract(vUv.x * 26.0 - uTime * 2.2);
    float band = smoothstep(0.0, 0.3, s) * (1.0 - smoothstep(0.55, 1.0, s));
    float front = 1.0 - smoothstep(uFill - 0.02, uFill, vUv.x);
    float a = front * (0.5 + 0.4 * band);
    if (a < 0.01) discard;
    gl_FragColor = vec4(uColor * (0.85 + 0.5 * band), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function Tube({ index, active }) {
  const curve = useMemo(() => tubeCurve(index), [index])
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uFill: { value: 0 }, uColor: { value: new THREE.Color('#7fd6ea') } }), [])
  useFrame(({ clock }, dt) => {
    uniforms.uTime.value = clock.elapsedTime
    const goal = active ? 1.05 : 0
    // water runs along the tube when the pump starts, and drains back when it stops
    uniforms.uFill.value += Math.sign(goal - uniforms.uFill.value) * Math.min(Math.abs(goal - uniforms.uFill.value), dt * (active ? 0.9 : 1.6))
  })
  const end = curve.getPointAt(1)
  const clipAt = curve.points[curve.points.length - 3]
  return (
    <group>
      <mesh castShadow renderOrder={2}>
        <tubeGeometry args={[curve, 220, 0.026, 14, false]} />
        <meshPhysicalMaterial
          color="#f4fbfb"
          transparent
          opacity={0.34}
          roughness={0.18}
          clearcoat={0.8}
          clearcoatRoughness={0.1}
          envMapIntensity={1.8}
          depthWrite={false}
        />
      </mesh>
      <mesh renderOrder={1}>
        <tubeGeometry args={[curve, 220, 0.017, 10, false]} />
        <shaderMaterial vertexShader={flowVertex} fragmentShader={flowFragment} uniforms={uniforms} transparent depthWrite={false} />
      </mesh>
      {/* clip that holds the tube on the pot rim, and the nozzle */}
      <mesh position={clipAt} castShadow>
        <boxGeometry args={[0.05, 0.05, 0.07]} />
        <meshStandardMaterial color="#25292d" roughness={0.45} />
      </mesh>
      <mesh position={end} castShadow>
        <sphereGeometry args={[0.03, 16, 12]} />
        <meshStandardMaterial color="#25292d" roughness={0.45} />
      </mesh>
    </group>
  )
}

// ------------------------------------------------------------------ electronics on a plywood base
function Pins({ count, from, step, y = 0.02, size = [0.006, 0.02, 0.006], color = '#d3b25e' }) {
  const ref = useRef()
  useLayoutEffect(() => {
    const m = ref.current
    for (let i = 0; i < count; i++) {
      tmpO.position.set(from[0] + step[0] * i, y, from[2] + step[2] * i)
      tmpO.rotation.set(0, 0, 0)
      tmpO.scale.set(1, 1, 1)
      tmpO.updateMatrix()
      m.setMatrixAt(i, tmpO.matrix)
    }
    m.instanceMatrix.needsUpdate = true
  }, [count, from, step, y])
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} metalness={1} roughness={0.32} />
    </instancedMesh>
  )
}

function Esp32({ online }) {
  const blue = useRef()
  useFrame(({ clock }) => {
    if (!blue.current) return
    // a short blink every 3 s: the board sending its readings
    const t = clock.elapsedTime % 3
    blue.current.material.emissiveIntensity = online ? (t < 0.18 ? 9 : 0.15) : 0
  })
  return (
    <group>
      <mesh position-y={0.006} castShadow receiveShadow>
        <boxGeometry args={[0.255, 0.012, 0.14]} />
        <meshPhysicalMaterial color="#141618" roughness={0.4} clearcoat={0.7} clearcoatRoughness={0.2} />
      </mesh>
      {/* black header strips along both long edges */}
      {[-0.058, 0.058].map((z) => (
        <mesh key={z} position={[0, -0.008, z]}>
          <boxGeometry args={[0.24, 0.016, 0.014]} />
          <meshStandardMaterial color="#0c0c0d" roughness={0.6} />
        </mesh>
      ))}
      {/* the ESP32 module: metal shield and antenna */}
      <group position={[0.06, 0.012, 0]}>
        <mesh position={[-0.012, 0.004, 0]}>
          <boxGeometry args={[0.13, 0.004, 0.09]} />
          <meshStandardMaterial color="#1d2023" roughness={0.5} />
        </mesh>
        <mesh position={[-0.028, 0.014, 0]} castShadow>
          <boxGeometry args={[0.088, 0.016, 0.082]} />
          <meshStandardMaterial color="#cfd3d7" metalness={1} roughness={0.32} />
        </mesh>
        <mesh position={[0.045, 0.0065, 0]}>
          <boxGeometry args={[0.028, 0.002, 0.07]} />
          <meshStandardMaterial color="#b08a3a" metalness={1} roughness={0.35} />
        </mesh>
      </group>
      {/* micro-USB, buttons, chips */}
      <mesh position={[-0.118, 0.018, 0]} castShadow>
        <boxGeometry args={[0.03, 0.016, 0.04]} />
        <meshStandardMaterial color="#c4c8cc" metalness={1} roughness={0.25} />
      </mesh>
      {[-0.05, 0.05].map((z) => (
        <mesh key={z} position={[-0.09, 0.017, z]}>
          <boxGeometry args={[0.022, 0.01, 0.022]} />
          <meshStandardMaterial color="#d9dcdf" metalness={0.8} roughness={0.3} />
        </mesh>
      ))}
      <mesh position={[-0.06, 0.016, 0.02]}>
        <boxGeometry args={[0.025, 0.007, 0.025]} />
        <meshStandardMaterial color="#0b0b0c" roughness={0.45} />
      </mesh>
      <mesh position={[-0.06, 0.016, -0.03]}>
        <boxGeometry args={[0.03, 0.009, 0.016]} />
        <meshStandardMaterial color="#0b0b0c" roughness={0.45} />
      </mesh>
      {/* power LED (red) and the blue LED that blinks when it sends */}
      <mesh position={[-0.095, 0.015, 0.025]}>
        <boxGeometry args={[0.008, 0.005, 0.005]} />
        <meshStandardMaterial color="#ff5a4e" emissive="#ff3a2e" emissiveIntensity={online ? 4 : 0.2} toneMapped={false} />
      </mesh>
      <mesh ref={blue} position={[-0.095, 0.015, -0.025]}>
        <boxGeometry args={[0.008, 0.005, 0.005]} />
        <meshStandardMaterial color="#5aa7ff" emissive="#3d8bff" emissiveIntensity={0.15} toneMapped={false} />
      </mesh>
    </group>
  )
}

function RelayBoard({ channels = [false, false, false] }) {
  return (
    <group>
      <mesh position-y={0.008} castShadow receiveShadow>
        <boxGeometry args={[0.375, 0.016, 0.275]} />
        <meshPhysicalMaterial color="#123e78" roughness={0.42} clearcoat={0.6} clearcoatRoughness={0.25} />
      </mesh>
      {[-0.135, -0.045, 0.045, 0.135].map((x, i) => (
        <group key={x} position={[x, 0.016, 0]}>
          {/* relay */}
          <mesh position={[0, 0.038, 0.0]} castShadow>
            <boxGeometry args={[0.0775, 0.0765, 0.095]} />
            <meshPhysicalMaterial color="#2a62d2" roughness={0.3} clearcoat={0.5} clearcoatRoughness={0.2} />
          </mesh>
          {/* screw terminal at the back edge */}
          <mesh position={[0, 0.022, -0.105]} castShadow>
            <boxGeometry args={[0.075, 0.044, 0.05]} />
            <meshStandardMaterial color="#2d6bc4" roughness={0.45} />
          </mesh>
          {[-0.025, 0, 0.025].map((dx) => (
            <mesh key={dx} position={[dx, 0.046, -0.105]}>
              <cylinderGeometry args={[0.009, 0.009, 0.004, 16]} />
              <meshStandardMaterial color="#c9ccd0" metalness={1} roughness={0.28} />
            </mesh>
          ))}
          {/* channel LED, on while its pump runs */}
          <mesh position={[0, 0.006, 0.105]}>
            <boxGeometry args={[0.009, 0.006, 0.006]} />
            <meshStandardMaterial color="#ff5c4f" emissive="#ff3b2f" emissiveIntensity={i < 3 && channels[i] ? 8 : 0} toneMapped={false} />
          </mesh>
          {/* optocoupler */}
          <mesh position={[0, 0.006, 0.078]}>
            <boxGeometry args={[0.025, 0.008, 0.018]} />
            <meshStandardMaterial color="#0d0d0e" roughness={0.5} />
          </mesh>
        </group>
      ))}
      {/* input header and the JD-VCC header (jumper removed) */}
      <Pins count={6} from={[-0.05, 0, 0.125]} step={[0.02, 0, 0]} y={0.03} size={[0.005, 0.03, 0.005]} />
      <Pins count={2} from={[0.13, 0, 0.125]} step={[0.02, 0, 0]} y={0.03} size={[0.005, 0.03, 0.005]} />
    </group>
  )
}

function Dht22() {
  return (
    <group>
      <mesh position-y={0.065} castShadow>
        <boxGeometry args={[0.076, 0.12, 0.038]} />
        <meshStandardMaterial color="#f3f3ef" roughness={0.65} />
      </mesh>
      {[0, 1, 2, 3, 4].map((r) =>
        [0, 1, 2].map((c) => (
          <mesh key={`${r}${c}`} position={[-0.022 + c * 0.022, 0.03 + r * 0.018, 0.0195]}>
            <boxGeometry args={[0.014, 0.008, 0.002]} />
            <meshStandardMaterial color="#9a9c99" roughness={0.8} />
          </mesh>
        )),
      )}
      <Pins count={4} from={[-0.03, 0, 0]} step={[0.02, 0, 0]} y={0.0} size={[0.005, 0.02, 0.005]} color="#c9ccd0" />
    </group>
  )
}

function Bh1750() {
  return (
    <group position-y={0.03}>
      <mesh castShadow>
        <boxGeometry args={[0.095, 0.008, 0.07]} />
        <meshPhysicalMaterial color="#2b3f9e" roughness={0.42} clearcoat={0.5} />
      </mesh>
      <mesh position={[0.012, 0.008, 0]}>
        <boxGeometry args={[0.022, 0.008, 0.018]} />
        <meshStandardMaterial color="#111" roughness={0.3} />
      </mesh>
      <mesh position={[0.012, 0.0125, 0]}>
        <boxGeometry args={[0.01, 0.001, 0.008]} />
        <meshPhysicalMaterial color="#cfe3ff" roughness={0.05} transmission={0} />
      </mesh>
      <Pins count={5} from={[-0.04, 0, -0.03]} step={[0.02, 0, 0]} y={-0.012} size={[0.005, 0.02, 0.005]} />
    </group>
  )
}

/** Short jumper wires on the board (colours as on the real wiring). */
function Jumpers() {
  const wires = useMemo(() => {
    const W = (pts, color) => ({ curve: new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), color })
    return [
      W(
        [
          [-0.12, 0.085, -0.075],
          [-0.02, 0.15, 0.0],
          [0.12, 0.11, 0.12],
          [0.17, 0.05, 0.285],
        ],
        '#e8c33a',
      ),
      W(
        [
          [-0.1, 0.085, -0.075],
          [0.0, 0.16, 0.01],
          [0.14, 0.12, 0.13],
          [0.19, 0.05, 0.285],
        ],
        '#3fae6a',
      ),
      W(
        [
          [-0.08, 0.085, -0.075],
          [0.02, 0.17, 0.02],
          [0.16, 0.13, 0.14],
          [0.21, 0.05, 0.285],
        ],
        '#3d7fe0',
      ),
      W(
        [
          [-0.3, 0.085, -0.075],
          [-0.26, 0.14, 0.03],
          [-0.02, 0.12, 0.2],
          [0.13, 0.05, 0.285],
        ],
        '#2a2a2a',
      ),
      W(
        [
          [0.16, 0.085, -0.2],
          [0.2, 0.13, -0.16],
          [0.24, 0.11, -0.12],
          [0.27, 0.085, -0.1],
        ],
        '#e9e9e4',
      ),
      W(
        [
          [0.18, 0.085, -0.2],
          [0.24, 0.14, -0.24],
          [0.3, 0.12, -0.2],
          [0.31, 0.085, -0.13],
        ],
        '#d9453d',
      ),
    ]
  }, [])
  return wires.map((w, i) => (
    <mesh key={i} castShadow>
      <tubeGeometry args={[w.curve, 48, 0.0042, 6, false]} />
      <meshStandardMaterial color={w.color} roughness={0.5} />
    </mesh>
  ))
}

export function Electronics({ online = true, channels = [false, false, false] }) {
  const surf = useSurfaces()
  const bb = useMemo(() => breadboardTexture(), [])
  return (
    <group position={[ELEC.x, 0, ELEC.z]} rotation-y={ELEC.rot} scale={ELEC.s}>
      {/* plywood base on four little rubber feet */}
      <RoundedBox args={[1.0, 0.028, 0.66]} radius={0.012} smoothness={4} position-y={0.024} castShadow receiveShadow>
        <meshStandardMaterial map={surf.woodAlbedo} normalMap={surf.woodNormal} normalScale={[0.6, 0.6]} roughness={0.62} envMapIntensity={0.7} />
      </RoundedBox>
      {[
        [-0.45, -0.28],
        [0.45, -0.28],
        [-0.45, 0.28],
        [0.45, 0.28],
      ].map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, 0.005, z]}>
          <cylinderGeometry args={[0.025, 0.025, 0.01, 16]} />
          <meshStandardMaterial color="#1a1a1a" roughness={0.9} />
        </mesh>
      ))}
      {/* breadboard */}
      <group position={[-0.05, 0.038, -0.14]}>
        <mesh position-y={0.024} castShadow receiveShadow>
          <boxGeometry args={[0.825, 0.048, 0.275]} />
          <meshStandardMaterial color="#efeee7" roughness={0.6} />
        </mesh>
        <mesh position-y={0.0485} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.825, 0.275]} />
          <meshStandardMaterial map={bb} roughness={0.55} />
        </mesh>
        <group position={[-0.17, 0.066, 0]}>
          <Esp32 online={online} />
        </group>
        <group position={[0.22, 0.048, -0.06]}>
          <Dht22 />
        </group>
        <group position={[0.31, 0.048, 0.055]}>
          <Bh1750 />
        </group>
      </group>
      <group position={[0.24, 0.038, 0.16]}>
        <RelayBoard channels={channels} />
      </group>
      <group position={[-0.05, 0.0, -0.14]}>
        <Jumpers />
      </group>
    </group>
  )
}

/** Sensor cables from the board to each soil probe and the tank sensor; the pump cable to the tank; USB power. */
export function Cables() {
  const curves = useMemo(() => {
    const list = []
    const floorY = 0.012
    const V = (x, y, z) => new THREE.Vector3(x, y, z)
    POTS.forEach((p, i) => {
      const top = probeTopOf(i)
      const d = [Math.cos(0.62), Math.sin(0.62)]
      const at = (r, y) => V(p.x + d[0] * r, y, p.z + d[1] * r)
      const laneZ = 1.18 + i * 0.055
      const board = elecToWorld(0.505, 0.04, -0.2 + i * 0.05)
      list.push({
        curve: new THREE.CatmullRomCurve3(
          [
            top,
            top.clone().add(V(0.06, 0.1, 0.04)),
            at(0.53, POT_BASE + POT_H + 0.07),
            at(0.6, POT_BASE + POT_H - 0.04),
            at(0.52, 0.45),
            at(0.58, 0.05),
            at(0.68, floorY),
            V(at(0.68, 0).x - 0.12, floorY, laneZ),
            V(board.x + 0.35, floorY, laneZ),
            V(board.x + 0.08, floorY, board.z + 0.02),
            board,
          ],
          false,
          'centripetal',
        ),
        r: 0.011,
        color: '#232629',
      })
    })
    // tank level sensor: from the lid down the right side of the tank to the back of the board
    const sTop = V(TANK.x + 0.12, TANK.h + 0.11, TANK.z + 0.06)
    const sBoard = elecToWorld(-0.34, 0.06, -0.33)
    const R = TANK.r
    list.push({
      curve: new THREE.CatmullRomCurve3(
        [
          sTop,
          sTop.clone().add(V(0.14, 0.14, 0.02)),
          V(TANK.x + R + 0.05, TANK.h - 0.06, TANK.z + 0.12),
          V(TANK.x + R + 0.035, 0.7, TANK.z + 0.2),
          V(TANK.x + R + 0.1, floorY, TANK.z + 0.42),
          V(sBoard.x + 0.1, floorY, sBoard.z - 0.12),
          sBoard,
        ],
        false,
        'centripetal',
      ),
      r: 0.011,
      color: '#232629',
    })
    // pump power: from the relay terminals back to the tank, up its right side and in through the lid
    const pStart = elecToWorld(0.24, 0.1, 0.05)
    list.push({
      curve: new THREE.CatmullRomCurve3(
        [
          pStart,
          elecToWorld(0.24, 0.16, -0.12),
          elecToWorld(0.2, 0.06, -0.36),
          V(TANK.x + R + 0.3, floorY, TANK.z + 0.12),
          V(TANK.x + R + 0.05, 0.55, TANK.z - 0.12),
          V(TANK.x + R - 0.02, TANK.h + 0.16, TANK.z - 0.2),
          V(TANK.x + 0.32, TANK.h + 0.07, TANK.z - 0.18),
        ],
        false,
        'centripetal',
      ),
      r: 0.016,
      color: '#1b1d20',
    })
    // USB power for the ESP32, running off to the back
    const uStart = elecToWorld(-0.38, 0.115, -0.14)
    list.push({
      curve: new THREE.CatmullRomCurve3(
        [
          uStart,
          elecToWorld(-0.5, 0.1, -0.14),
          elecToWorld(-0.6, floorY / ELEC.s, -0.12),
          V(ELEC.x - 1.5, floorY, ELEC.z - 0.5),
          V(ELEC.x - 3.4, floorY, ELEC.z - 2.6),
        ],
        false,
        'centripetal',
      ),
      r: 0.014,
      color: '#2a2d31',
    })
    return list
  }, [])
  return curves.map((c, i) => (
    <mesh key={i} castShadow>
      <tubeGeometry args={[c.curve, 200, c.r, 8, false]} />
      <meshStandardMaterial color={c.color} roughness={0.55} envMapIntensity={0.6} />
    </mesh>
  ))
}
