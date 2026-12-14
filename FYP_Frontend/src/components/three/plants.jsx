// Crops for the 3D pots: wheat, rice, sugarcane and maize, drawn from real leaf shapes
// (tapered, folded blades that arch under their own weight). The look follows the crop's age:
// young leaves at tillering, ears and panicles later, straw colour at maturity.
import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { rng } from './textures.js'
import { addLeafTranslucency, useSurfaces } from './surfaces.js'

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Point along an arching blade (same maths as the geometry), for placing grains on panicles. */
function arcPoint(length, bend, curl, t, segments = 12) {
  let y = 0
  let z = 0
  const n = Math.max(1, Math.round(t * segments))
  const ds = (length * t) / n
  for (let i = 1; i <= n; i++) {
    const th = bend * Math.pow(((i - 0.5) / n) * t, curl)
    y += Math.cos(th) * ds
    z += Math.sin(th) * ds
  }
  return new THREE.Vector3(0, y, z)
}

/**
 * One leaf blade, 1 unit long, growing up +Y and arching toward +Z.
 * Narrow at the sheath, widest near the base, tapering to a point; folded along the midrib (a soft V),
 * with a slow twist along its length like a real grass leaf. UVs: u across the blade, v along it,
 * so the leaf texture's veins follow the taper. Vertex colours add a paler base and a drying tip.
 */
const ACROSS = [-1, -0.5, 0, 0.5, 1]
export function bladeGeometry({ width = 0.05, bend = 1.2, curl = 1.35, segments = 14, fold = 0.32, taper = 0.8, twist = 0.5 } = {}) {
  const pos = []
  const col = []
  const uv = []
  const idx = []
  const cols = ACROSS.length
  let y = 0
  let z = 0
  const ds = 1 / segments
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    if (i > 0) {
      const th = bend * Math.pow((i - 0.5) / segments, curl)
      y += Math.cos(th) * ds
      z += Math.sin(th) * ds
    }
    const th = bend * Math.pow(t, curl)
    const w = width * Math.pow(Math.max(0, 1 - t), taper) * (0.42 + 0.58 * smoothstep(0, 0.2, t))
    // the blade's own frame: across (x) and its face normal (n), turned by the twist
    const tw = twist * t * t
    const nY = -Math.sin(th)
    const nZ = Math.cos(th)
    const ax = [Math.cos(tw), Math.sin(tw) * nY, Math.sin(tw) * nZ]
    const nx = [-Math.sin(tw), Math.cos(tw) * nY, Math.cos(tw) * nZ]
    const foldHere = fold * (1 - 0.55 * t)
    for (const f of ACROSS) {
      const lift = -foldHere * w * (0.65 * Math.abs(f) + 0.35 * f * f)
      pos.push(ax[0] * f * w + nx[0] * lift, y + ax[1] * f * w + nx[1] * lift, z + ax[2] * f * w + nx[2] * lift)
      // paler base, a touch of straw colour at the very tip
      const k = 1.08 - 0.14 * t
      const tip = smoothstep(0.84, 1, t)
      col.push(k + 0.1 * tip, k + 0.04 * tip, k - 0.2 * tip)
      uv.push((f + 1) / 2, t)
    }
  }
  for (let i = 0; i < segments; i++) {
    const a = i * cols
    const b = a + cols
    for (let c = 0; c < cols - 1; c++) idx.push(a + c, b + c, a + c + 1, a + c + 1, b + c, b + c + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}

/** Leaf material: the leaf texture (veins, midrib, margins), a waxy sheen and light glowing through. */
function useLeafMaterial() {
  const s = useSurfaces()
  return useMemo(
    () =>
      addLeafTranslucency(
        new THREE.MeshStandardMaterial({
          map: s.leafAlbedo,
          normalMap: s.leafNormal,
          normalScale: new THREE.Vector2(0.7, 0.7),
          vertexColors: true,
          side: THREE.DoubleSide,
          roughness: 0.48,
          metalness: 0,
          envMapIntensity: 0.9,
        }),
        0.55,
      ),
    [s.leafAlbedo, s.leafNormal],
  )
}

/** Stems and canes: the same fine lengthwise lines as the leaves, a little glossier. */
function useStalkMaterial(roughness = 0.5) {
  const s = useSurfaces()
  return useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: s.leafAlbedo,
        normalMap: s.leafNormal,
        normalScale: new THREE.Vector2(0.5, 0.5),
        roughness,
        envMapIntensity: 0.9,
      }),
    [s.leafAlbedo, s.leafNormal, roughness],
  )
}

/** Write a list of {p, rot:[x,y,z], s, color} into an instanced mesh. */
function useInstances(items) {
  const ref = useRef()
  useLayoutEffect(() => {
    const m = ref.current
    if (!m) return
    const o = new THREE.Object3D()
    o.rotation.order = 'YXZ'
    items.forEach((it, i) => {
      o.position.copy(it.p)
      o.rotation.set(it.rot[0], it.rot[1], it.rot[2] || 0)
      if (Array.isArray(it.s)) o.scale.set(it.s[0], it.s[1], it.s[2])
      else o.scale.setScalar(it.s)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
      m.setColorAt(i, it.color)
    })
    m.count = items.length
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
  }, [items])
  return ref
}

function Instanced({ geometry, material, items, castShadow = true }) {
  const ref = useInstances(items)
  if (!items.length) return null
  return <instancedMesh ref={ref} args={[geometry, material, items.length]} castShadow={castShadow} />
}

const green = (hex, r, ripeTo, ripe) => {
  const c = new THREE.Color(hex)
  if (ripeTo) c.lerp(new THREE.Color(ripeTo), ripe)
  return c.offsetHSL((r() - 0.5) * 0.025, (r() - 0.5) * 0.08, (r() - 0.5) * 0.06)
}

// ------------------------------------------------------------------ wheat
function Wheat({ g, ripe, seed }) {
  const geos = useMemo(
    () => [
      bladeGeometry({ width: 0.04, bend: 1.0, twist: 0.7 }),
      bladeGeometry({ width: 0.038, bend: 1.55, twist: -0.6 }),
      bladeGeometry({ width: 0.034, bend: 2.1, twist: 0.9 }),
    ],
    [],
  )
  const mat = useLeafMaterial()
  const stemGeo = useMemo(() => new THREE.CylinderGeometry(0.0065, 0.009, 1, 6, 1).translate(0, 0.5, 0), [])
  // the ear is built from its spikelets (two alternating rows) and their awns, not one smooth shape
  const spikeletGeo = useMemo(() => new THREE.SphereGeometry(0.0105, 10, 8).scale(0.78, 1.55, 0.6).translate(0, 0.012, 0), [])
  const awnGeo = useMemo(() => new THREE.CylinderGeometry(0.0009, 0.0012, 1, 3, 1).translate(0, 0.5, 0), [])
  const earMat = useStalkMaterial(0.6)

  const data = useMemo(() => {
    const r = rng(seed * 977 + 3)
    const dry = smoothstep(0.62, 0.95, ripe)
    const leaves = [[], [], []]
    const plants = 12
    for (let pIdx = 0; pIdx < plants; pIdx++) {
      const a = r() * Math.PI * 2
      const d = Math.sqrt(r()) * 0.34
      const base = new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d)
      const plane = r() * Math.PI
      const count = Math.round(4 + g * 3 + r())
      for (let k = 0; k < count; k++) {
        const v = Math.min(2, Math.floor(r() * 3 + (k > 3 ? 0.6 : 0)))
        const len = (0.3 + 0.55 * g) * (0.7 + 0.5 * r()) * (k < 2 ? 0.75 : 1)
        leaves[v].push({
          p: base,
          rot: [0.08 + r() * 0.32, plane + (k % 2 ? Math.PI : 0) + (r() - 0.5) * 0.9, (r() - 0.5) * 0.2],
          s: len,
          color: green('#527f3c', r, '#c8ae66', dry * (0.6 + 0.4 * r())),
        })
      }
    }
    const stems = []
    const spikelets = []
    const awns = []
    if (ripe > 0.45) {
      const n = 16
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2
        const d = Math.sqrt(r()) * 0.3
        const h = (0.85 + 0.3 * r()) * (0.75 + 0.25 * g)
        const tilt = (r() - 0.5) * 0.25
        const yaw = r() * Math.PI * 2
        const base = new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d)
        const stemCol = green('#7fa047', r, '#d7bb72', dry)
        stems.push({ p: base, rot: [tilt, yaw, 0], s: [1, h, 1], color: stemCol })
        const top = new THREE.Vector3(0, h, 0).applyEuler(new THREE.Euler(tilt, yaw, 0, 'YXZ')).add(base)
        const earCol = green('#a3b35c', r, '#dcb563', smoothstep(0.55, 0.9, ripe))
        const e = new THREE.Euler(tilt + 0.15, yaw, 0, 'YXZ')
        const up = new THREE.Vector3(0, 1, 0).applyEuler(e)
        const side = new THREE.Vector3(1, 0, 0).applyEuler(e)
        const n = 14
        for (let k = 0; k < n; k++) {
          const sgn = k % 2 ? 1 : -1
          const sc = 1 - (k / n) * 0.4
          const q = top
            .clone()
            .addScaledVector(up, 0.006 + k * 0.0088)
            .addScaledVector(side, sgn * 0.0068 * sc)
          spikelets.push({ p: q, rot: [tilt + 0.15, yaw, sgn * 0.48], s: sc, color: earCol.clone().offsetHSL(0, 0, (r() - 0.5) * 0.06) })
          awns.push({
            p: q.clone().addScaledVector(up, 0.016 * sc),
            rot: [tilt + 0.15, yaw, sgn * 0.3],
            s: [1, (0.06 + r() * 0.035) * sc, 1],
            color: earCol.clone().offsetHSL(0, -0.04, 0.07),
          })
        }
      }
    }
    return { leaves, stems, spikelets, awns }
  }, [g, ripe, seed])

  return (
    <>
      {data.leaves.map((items, i) => (
        <Instanced key={i} geometry={geos[i]} material={mat} items={items} />
      ))}
      <Instanced geometry={stemGeo} material={earMat} items={data.stems} />
      <Instanced geometry={spikeletGeo} material={earMat} items={data.spikelets} />
      <Instanced geometry={awnGeo} material={earMat} items={data.awns} castShadow={false} />
    </>
  )
}

// ------------------------------------------------------------------ rice (transplanted hills in standing water)
function Rice({ g, ripe, seed }) {
  const geos = useMemo(
    () => [bladeGeometry({ width: 0.028, bend: 0.45, curl: 1.6, twist: 0.4 }), bladeGeometry({ width: 0.028, bend: 0.85, curl: 1.5, twist: -0.5 })],
    [],
  )
  const panicleGeo = useMemo(() => bladeGeometry({ width: 0.012, bend: 2.3, curl: 1.0, fold: 0 }), [])
  const grainGeo = useMemo(() => new THREE.SphereGeometry(0.011, 6, 4).scale(0.7, 1.4, 0.7), [])
  const mat = useLeafMaterial()
  const grainMat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.55 }), [])

  const data = useMemo(() => {
    const r = rng(seed * 613 + 7)
    const dry = smoothstep(0.7, 0.98, ripe)
    const blades = [[], []]
    const panicles = []
    const grains = []
    const hills = [
      [0, 0],
      [0.24, 0.05],
      [-0.2, 0.17],
      [-0.1, -0.23],
      [0.12, -0.21],
    ]
    for (const [hx, hz] of hills) {
      const base = new THREE.Vector3(hx, 0, hz)
      const n = Math.round(14 + g * 10)
      for (let k = 0; k < n; k++) {
        const v = r() > 0.55 ? 1 : 0
        blades[v].push({
          p: base.clone().add(new THREE.Vector3((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.03)),
          rot: [0.04 + r() * 0.26, r() * Math.PI * 2, (r() - 0.5) * 0.15],
          s: (0.38 + 0.62 * g) * (0.75 + 0.45 * r()),
          color: green('#4b8540', r, '#c9b467', dry * (0.5 + 0.5 * r())),
        })
      }
      if (ripe > 0.55) {
        for (let k = 0; k < 4; k++) {
          const yaw = r() * Math.PI * 2
          const len = 0.32 + r() * 0.08
          const stemTop = new THREE.Vector3(0, (0.5 + 0.35 * g) * (0.9 + r() * 0.2), 0)
          const p = base.clone().add(stemTop)
          const col = green('#a9b866', r, '#d9b766', smoothstep(0.6, 0.9, ripe))
          panicles.push({ p, rot: [0.1, yaw, 0], s: len, color: col })
          for (let j = 2; j <= 12; j++) {
            const local = arcPoint(len, 2.3, 1.0, j / 12)
            const q = local.applyEuler(new THREE.Euler(0.1, yaw, 0, 'YXZ')).add(p)
            q.x += (r() - 0.5) * 0.02
            q.z += (r() - 0.5) * 0.02
            grains.push({ p: q, rot: [r(), r() * 6, r()], s: 1, color: col.clone().offsetHSL(0, 0, (r() - 0.5) * 0.08) })
          }
        }
      }
    }
    return { blades, panicles, grains }
  }, [g, ripe, seed])

  return (
    <>
      {data.blades.map((items, i) => (
        <Instanced key={i} geometry={geos[i]} material={mat} items={items} />
      ))}
      <Instanced geometry={panicleGeo} material={mat} items={data.panicles} />
      <Instanced geometry={grainGeo} material={grainMat} items={data.grains} castShadow={false} />
    </>
  )
}

// ------------------------------------------------------------------ sugarcane (jointed stalks with long arching leaves)
function Sugarcane({ g, seed }) {
  const leafGeos = useMemo(
    () => [
      bladeGeometry({ width: 0.056, bend: 1.9, curl: 1.2, twist: 0.8 }),
      bladeGeometry({ width: 0.05, bend: 2.7, curl: 1.1, twist: -0.7 }),
      bladeGeometry({ width: 0.04, bend: 0.3, curl: 1.5, twist: 0.3 }),
    ],
    [],
  )
  const segGeo = useMemo(() => new THREE.CylinderGeometry(0.027, 0.031, 1, 12, 1).translate(0, 0.5, 0), [])
  const nodeGeo = useMemo(() => new THREE.CylinderGeometry(0.032, 0.032, 1, 12, 1), [])
  const mat = useLeafMaterial()
  const stalkMat = useStalkMaterial(0.42)

  const data = useMemo(() => {
    const r = rng(seed * 389 + 11)
    const segs = []
    const nodes = []
    const leaves = [[], [], []]
    const stalks = 5
    for (let s = 0; s < stalks; s++) {
      const a = (s / stalks) * Math.PI * 2 + r() * 0.8
      const d = 0.08 + r() * 0.14
      const base = new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d)
      const lean = new THREE.Euler((r() - 0.5) * 0.18, r() * Math.PI * 2, 0, 'YXZ')
      const H = (0.28 + 0.72 * g) * (0.8 + 0.4 * r())
      const n = Math.max(3, Math.round(H / 0.11))
      const L = H / n
      for (let k = 0; k < n; k++) {
        const y0 = k * L
        const tint = k / n
        // lower joints show the cane; higher up the leaf sheaths wrap it in green
        segs.push({
          p: new THREE.Vector3(0, y0, 0).applyEuler(lean).add(base),
          rot: [lean.x, lean.y, 0],
          s: [1 - tint * 0.15, L * 0.97, 1 - tint * 0.15],
          color: new THREE.Color('#a59a62').lerp(new THREE.Color('#6f9a4a'), smoothstep(0.15, 0.6, tint)).offsetHSL(0, 0, (r() - 0.5) * 0.05),
        })
        nodes.push({
          p: new THREE.Vector3(0, y0 + L * 0.985, 0).applyEuler(lean).add(base),
          rot: [lean.x, lean.y, 0],
          s: [1 - tint * 0.15, 0.01, 1 - tint * 0.15],
          color: new THREE.Color('#8a8152').lerp(new THREE.Color('#6a8c45'), tint),
        })
      }
      // a fountain of long arching leaves from the upper joints, alternating sides
      for (let k = 1; k < n; k++) {
        const p = new THREE.Vector3(0, (k + 1) * L, 0).applyEuler(lean).add(base)
        const yaw = lean.y + (k % 2 ? Math.PI : 0) + (r() - 0.5) * 0.9
        const young = k / n
        leaves[young > 0.6 ? 0 : 1].push({
          p,
          rot: [0.12 + r() * 0.3 + (1 - young) * 0.3, yaw, (r() - 0.5) * 0.3],
          s: (0.62 + 0.7 * g) * (0.85 + 0.35 * r()),
          color: green('#3f7337', r),
        })
      }
      const top = new THREE.Vector3(0, H, 0).applyEuler(lean).add(base)
      leaves[0].push({ p: top, rot: [0.2 + r() * 0.2, r() * 6, 0], s: (0.62 + 0.7 * g) * 0.9, color: green('#4a7f3c', r) })
      leaves[2].push({ p: top, rot: [0.04, r() * 6, 0], s: 0.28 + 0.2 * g, color: green('#5f9e48', r) })
      // one dry lower leaf hanging down
      const low = new THREE.Vector3(0, L * 1.2, 0).applyEuler(lean).add(base)
      leaves[1].push({ p: low, rot: [1.0, r() * 6, 0], s: 0.4 + 0.25 * g, color: green('#b09a68', r) })
    }
    return { segs, nodes, leaves }
  }, [g, seed])

  return (
    <>
      <Instanced geometry={segGeo} material={stalkMat} items={data.segs} />
      <Instanced geometry={nodeGeo} material={stalkMat} items={data.nodes} castShadow={false} />
      {data.leaves.map((items, i) => (
        <Instanced key={i} geometry={leafGeos[i]} material={mat} items={items} />
      ))}
    </>
  )
}

// ------------------------------------------------------------------ maize
function Maize({ g, ripe, seed }) {
  const leafGeo = useMemo(() => bladeGeometry({ width: 0.075, bend: 1.5, curl: 1.3, fold: 0.22 }), [])
  const tasselGeo = useMemo(() => bladeGeometry({ width: 0.008, bend: 0.9, curl: 1.2, fold: 0 }), [])
  const stalkGeo = useMemo(() => new THREE.CylinderGeometry(0.022, 0.034, 1, 12, 1).translate(0, 0.5, 0), [])
  const earGeo = useMemo(() => new THREE.SphereGeometry(0.045, 12, 10).scale(1, 2.6, 1), [])
  const mat = useLeafMaterial()
  const stalkMat = useStalkMaterial(0.5)

  const data = useMemo(() => {
    const r = rng(seed * 211 + 5)
    const dry = smoothstep(0.7, 0.98, ripe)
    const stalks = []
    const leaves = []
    const tassels = []
    const ears = []
    for (let s = 0; s < 2; s++) {
      const base = new THREE.Vector3(s ? 0.13 : -0.12, 0, s ? -0.06 : 0.08)
      const H = (0.5 + 0.95 * g) * (0.9 + 0.2 * r())
      const yaw0 = r() * Math.PI
      stalks.push({ p: base, rot: [0, 0, 0], s: [1, H, 1], color: green('#6c9c42', r, '#c7b071', dry) })
      for (let k = 0; k < 8; k++) {
        const y = H * (0.12 + (k / 8) * 0.8)
        leaves.push({
          p: base.clone().setY(y),
          rot: [0.25 + r() * 0.2, yaw0 + (k % 2 ? Math.PI : 0) + (r() - 0.5) * 0.4, 0],
          s: (0.45 + 0.6 * g) * (k > 5 ? 0.7 : 1),
          color: green('#4b8a3a', r, '#c2a866', dry),
        })
      }
      if (ripe > 0.45) {
        for (let k = 0; k < 7; k++)
          tassels.push({ p: base.clone().setY(H), rot: [0.2 + r() * 0.4, r() * 6, 0], s: 0.18 + r() * 0.06, color: new THREE.Color('#cdb56a') })
        ears.push({
          p: base.clone().add(new THREE.Vector3(0.05, H * 0.5, 0)),
          rot: [0, yaw0, -0.35],
          s: 1,
          color: green('#8fb35e', r, '#d7c07a', dry),
        })
      }
    }
    return { stalks, leaves, tassels, ears }
  }, [g, ripe, seed])

  return (
    <>
      <Instanced geometry={stalkGeo} material={stalkMat} items={data.stalks} />
      <Instanced geometry={leafGeo} material={mat} items={data.leaves} />
      <Instanced geometry={tasselGeo} material={mat} items={data.tassels} castShadow={false} />
      <Instanced geometry={earGeo} material={stalkMat} items={data.ears} />
    </>
  )
}

/** A crop in a pot. growth (0.25..1) and ripe (0..1) come from the field's age (see twinData.cropLook). */
export function Crop({ kind = 'wheat', growth = 0.6, ripe = 0.3, seed = 1, still = false }) {
  const sway = useRef()
  const g = Math.min(1, Math.max(0, (growth - 0.25) / 0.75))
  useFrame(({ clock }) => {
    if (!sway.current || still) return
    const t = clock.elapsedTime
    const amp = kind === 'sugarcane' || kind === 'maize' ? 0.014 : 0.02
    sway.current.rotation.z = Math.sin(t * 0.9 + seed) * amp
    sway.current.rotation.x = Math.cos(t * 0.7 + seed * 1.7) * amp * 0.7
  })
  return (
    <group ref={sway}>
      {kind === 'wheat' && <Wheat g={g} ripe={ripe} seed={seed} />}
      {kind === 'rice' && <Rice g={g} ripe={ripe} seed={seed} />}
      {kind === 'sugarcane' && <Sugarcane g={g} seed={seed} />}
      {kind === 'maize' && <Maize g={g} ripe={ripe} seed={seed} />}
    </group>
  )
}
