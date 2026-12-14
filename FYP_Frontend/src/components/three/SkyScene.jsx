// The weather as a small 3D landscape: a patch of young crop rows under a sky that matches the
// forecast. Clear: sun and a few fair-weather clouds. Rain expected: heavier grey clouds. Raining now:
// falling rain. The light follows the local time of day. Clouds use a CC0 texture (@pmndrs/assets).
import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Cloud, Clouds, Sky, Stars } from '@react-three/drei'
import * as THREE from 'three'
import cloudUrl from './tex/cloud.webp'
import { bladeGeometry } from './plants.jsx'
import { addLeafTranslucency, useSurfaces } from './surfaces.js'
import { rng } from './textures.js'
import { Stage } from './studio.jsx'

/** Fog and backdrop colours: by time of day, then greyed by cloud. */
function skyLook(hour, cloud) {
  const night = { top: '#0e1d33', horizon: '#3a5470', floor: '#2a3530' }
  const dusk = { top: '#5f74a3', horizon: '#e9c7a4', floor: '#8c8a70' }
  const day = { top: '#6fa8d8', horizon: '#d3e1ea', floor: '#a9b48f' }
  const grey = { top: '#7d8a95', horizon: '#c5cdd2', floor: '#97a089' }
  const h = ((hour % 24) + 24) % 24
  const base = h < 5 || h >= 20 ? night : h < 7 || h >= 18 ? dusk : day
  if (base === night) return { ...night, isNight: true }
  const mix = (a, b) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), Math.min(0.85, cloud)).getHexString()
  return {
    top: mix(base.top, grey.top),
    horizon: mix(base.horizon, grey.horizon),
    floor: mix(base.floor, grey.floor),
    isNight: false,
    isDusk: base === dusk,
  }
}

/** Where the sun is at this hour (rises in the east, +x, and crosses the southern sky). */
function sunAt(hour) {
  const h = ((hour % 24) + 24) % 24
  const a = ((h - 6) / 12) * Math.PI
  return [Math.cos(a) * 60, Math.max(-6, Math.sin(a) * 45), -70]
}

/** Farmland running to the horizon around the crop patch. */
function Land({ night }) {
  const s = useSurfaces()
  const geo = useMemo(() => {
    const g = new THREE.CircleGeometry(110, 64)
    const uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2.5, uv.getY(i) * 2.5)
    return g
  }, [])
  return (
    <mesh geometry={geo} rotation-x={-Math.PI / 2} position-y={-0.004} receiveShadow>
      <meshStandardMaterial map={s.farmland} color={night ? new THREE.Color(0.5, 0.55, 0.62) : new THREE.Color(0.82, 0.86, 0.8)} roughness={1} />
    </mesh>
  )
}

/** Rows of a young crop on dark soil, swaying in the wind. */
function FieldPatch({ wind = 0.4 }) {
  const s = useSurfaces()
  const blade = useMemo(() => bladeGeometry({ width: 0.03, bend: 1.2, twist: 0.6 }), [])
  const leafMat = useMemo(
    () =>
      addLeafTranslucency(
        new THREE.MeshStandardMaterial({
          map: s.leafAlbedo,
          normalMap: s.leafNormal,
          vertexColors: true,
          side: THREE.DoubleSide,
          roughness: 0.5,
          envMapIntensity: 0.8,
        }),
        0.5,
      ),
    [s.leafAlbedo, s.leafNormal],
  )
  const soilMat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: s.soilAlbedo, normalMap: s.soilNormal, roughness: 1, color: new THREE.Color(1.1, 1.0, 0.92) }),
    [s.soilAlbedo, s.soilNormal],
  )
  const soilGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(8, 5.6, 160, 112)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i)
      // ridges along the rows, softened at the edges of the patch
      const ridge = 0.035 * Math.max(0, Math.cos((y / 0.4) * Math.PI))
      const edge = Math.min(1, (4 - Math.abs(p.getX(i))) / 0.3, (2.8 - Math.abs(y)) / 0.3)
      p.setZ(i, ridge * Math.max(0, edge))
    }
    g.computeVertexNormals()
    const uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 8, uv.getY(i) * 5.6)
    return g
  }, [])
  const ref = useRef()
  const ROWS = 13
  const PER = 40
  const N = ROWS * PER * 4
  useLayoutEffect(() => {
    const m = ref.current
    if (!m) return
    const r = rng(77)
    const o = new THREE.Object3D()
    o.rotation.order = 'YXZ'
    const c = new THREE.Color()
    let k = 0
    for (let row = 0; row < ROWS; row++) {
      const z = -2.4 + row * 0.4
      for (let j = 0; j < PER; j++) {
        const x = -3.8 + j * 0.195 + (r() - 0.5) * 0.05
        for (let b = 0; b < 4; b++) {
          o.position.set(x + (r() - 0.5) * 0.03, 0.03, z + (r() - 0.5) * 0.03)
          o.rotation.set(0.1 + r() * 0.35, r() * Math.PI * 2, (r() - 0.5) * 0.2)
          o.scale.setScalar(0.22 + r() * 0.16)
          o.updateMatrix()
          m.setMatrixAt(k, o.matrix)
          m.setColorAt(k, c.set('#4f7e3b').offsetHSL((r() - 0.5) * 0.03, (r() - 0.5) * 0.1, (r() - 0.5) * 0.08))
          k++
        }
      }
    }
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  }, [])
  const sway = useRef()
  useFrame(({ clock }) => {
    if (!sway.current) return
    const t = clock.elapsedTime
    sway.current.rotation.z = Math.sin(t * (0.8 + wind)) * 0.012 * (0.5 + wind)
  })
  return (
    <group>
      <mesh geometry={soilGeo} material={soilMat} rotation-x={-Math.PI / 2} receiveShadow />
      <group ref={sway}>
        <instancedMesh ref={ref} args={[blade, leafMat, N]} castShadow receiveShadow />
      </group>
    </group>
  )
}

/** Falling rain: thin streaks in a box above the field, recycled from top to bottom. */
function Rain({ amount = 0.5, reduceMotion }) {
  const N = Math.round(250 + amount * 1250)
  const ref = useRef()
  const drops = useMemo(() => {
    const r = rng(5)
    return Array.from({ length: N }, () => ({ x: (r() - 0.5) * 6, z: (r() - 0.5) * 4.4, y: r() * 4.5, v: 5 + r() * 2.5 }))
  }, [N])
  const o = useMemo(() => new THREE.Object3D(), [])
  useFrame((_, dt) => {
    const m = ref.current
    if (!m) return
    const step = reduceMotion ? 0 : Math.min(dt, 0.05)
    drops.forEach((d, i) => {
      d.y -= d.v * step
      if (d.y < 0) d.y += 4.5
      o.position.set(d.x + d.y * 0.06, d.y, d.z)
      o.rotation.set(0, 0, 0.06)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    })
    m.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, N]} frustumCulled={false}>
      <boxGeometry args={[0.006, 0.16, 0.006]} />
      <meshBasicMaterial color="#cfe6f2" transparent opacity={0.5} depthWrite={false} />
    </instancedMesh>
  )
}

function Moon() {
  return (
    <mesh position={[-26, 22, -60]}>
      <sphereGeometry args={[1.5, 32, 16]} />
      <meshBasicMaterial color={new THREE.Color('#f1f4ff').multiplyScalar(2.2)} toneMapped={false} fog={false} />
    </mesh>
  )
}

export default function SkyScene({
  rainNextMm = 0,
  threshold = 10,
  rainingNow = false,
  probability = null,
  hour = new Date().getHours(),
  reduceMotion = false,
  onReady,
  className,
}) {
  // how cloudy: from the chance of rain, the amount expected, and whether it is raining now
  const p = probability === null || probability === undefined ? null : Math.min(1, Math.max(0, probability / 100))
  const cloud = Math.min(1, Math.max(p ?? 0, Math.min(1, rainNextMm / Math.max(1, threshold)) * 0.9, rainingNow ? 0.95 : 0.12))
  const look = useMemo(() => skyLook(hour, cloud), [hour, cloud])
  const night = look.isNight
  const cloudColor = night ? '#56677e' : cloud > 0.6 ? '#d3d9de' : '#ffffff'
  const clouds = Math.round(4 + cloud * 10)
  const spots = useMemo(() => {
    const r = rng(17)
    // spread across the sky in a band of height, never stacked into a column
    return Array.from({ length: 14 }, (_, k) => [-19 + k * 2.9 + (r() - 0.5) * 1.5, 5.2 + r() * 1.3, -10 - (k % 3) * 5 - r() * 3, 0.75 + r() * 0.7])
  }, [])
  const sun = useMemo(() => sunAt(hour), [hour])
  return (
    <Stage
      className={className}
      camera={{ position: [3.4, 1.25, 4.1], fov: 38 }}
      target={[0, 1.05, -1.2]}
      rotateSpeed={0.25}
      polar={[1.05, 1.42]}
      reduceMotion={reduceMotion}
      onReady={onReady}
      look={look}
      backdrop={night}
      ground={false}
      fog={[16, 70]}
      shadowSize={4}
      contactScale={10}
      keyIntensity={night ? 0.6 : 3.2 * (1 - cloud * 0.55)}
      keyPosition={night ? [-4, 6, -3] : [sun[0] / 10, Math.max(2, sun[1] / 8), sun[2] / 10 + 6]}
      env={night ? 0.25 : 1.0 - cloud * 0.35}
      bloom={0.8}
    >
      {night ? (
        <Moon />
      ) : (
        <Sky
          distance={100}
          sunPosition={sun}
          turbidity={3 + cloud * 7}
          rayleigh={look.isDusk ? 2.5 : 0.9 + cloud * 1.2}
          mieCoefficient={0.006}
          mieDirectionalG={0.86}
        />
      )}
      <Land night={night} />
      <FieldPatch wind={0.3 + cloud * 0.7} />
      {night && <Stars radius={60} depth={20} count={1800} factor={3} saturation={0} fade speed={reduceMotion ? 0 : 0.4} />}
      <Clouds texture={cloudUrl} material={THREE.MeshBasicMaterial} limit={260}>
        {spots
          .filter((_, k) => k % Math.max(1, Math.floor(14 / clouds)) === 0)
          .slice(0, clouds)
          .map(([x, y, z, s], i) => (
            <Cloud
              key={i}
              seed={i + 1}
              position={[x, y, z]}
              bounds={[4.5 * s, 0.45, 1.8]}
              segments={14}
              volume={2.6 * s * (0.8 + cloud * 0.5)}
              smallestVolume={0.4}
              growth={3}
              color={cloudColor}
              opacity={0.85}
              speed={reduceMotion ? 0 : 0.12}
              fade={30}
            />
          ))}
      </Clouds>
      {/* rain falls only when it is raining now; expected rain shows as heavier cloud */}
      {rainingNow && <Rain amount={0.8} reduceMotion={reduceMotion} />}
    </Stage>
  )
}
