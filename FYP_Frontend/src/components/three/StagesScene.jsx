// A crop's season as a row of pots: one pot per growth stage, each showing the crop as it looks in
// the middle of that stage. Today's stage is lifted and lit; fertilizer doses sit above their stage.
import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { cropLook } from '../../lib/twinData.js'
import { plantHeight, Pot, POT_BASE, POT_H, POTS } from './parts.jsx'
import { Stage } from './studio.jsx'

const SCALE = 0.5
const GAP = 0.78

/** Moves the camera so the whole row fits the panel, wide or narrow. */
function FitRow({ width, height, target }) {
  const { camera, size, controls } = useThree()
  const done = useRef(null)
  useFrame(() => {
    const key = `${size.width}x${size.height}x${width}`
    if (done.current === key) return
    done.current = key
    const aspect = size.width / Math.max(1, size.height)
    const v = THREE.MathUtils.degToRad(camera.fov) / 2
    const h = Math.atan(Math.tan(v) * aspect)
    const d = Math.max(width / 2 / Math.tan(h), height / 2 / Math.tan(v)) * 1.12
    const dir = new THREE.Vector3(0, 0.34, 1).normalize()
    camera.position.copy(new THREE.Vector3(...target).addScaledVector(dir, d))
    camera.lookAt(...target)
    controls?.target?.set(...target)
    controls?.update?.()
  })
  return null
}

function StagePot({ x, kind, look, current, done, label, sub, doses, reduceMotion, count }) {
  const lift = useRef()
  // narrow panels: only today's stage keeps its labels, so they never overlap
  const roomy = useThree((st) => st.size.width) / Math.max(1, count) > 118
  const showText = roomy || current
  useFrame(({ clock }) => {
    if (!lift.current) return
    const goal = current ? 0.06 + (reduceMotion ? 0 : Math.sin(clock.elapsedTime * 1.6) * 0.012) : 0
    lift.current.position.y += (goal - lift.current.position.y) * 0.08
  })
  const top = (POT_BASE + POT_H + plantHeight(kind, look.growth)) * SCALE
  return (
    <group position-x={x}>
      {current && (
        <mesh rotation-x={-Math.PI / 2} position-y={0.004}>
          <ringGeometry args={[0.3, 0.33, 64]} />
          <meshBasicMaterial color="#1aa3c0" transparent opacity={0.9} toneMapped={false} depthWrite={false} />
        </mesh>
      )}
      <group ref={lift}>
        <group scale={SCALE} position={[-POTS[0].x * SCALE, 0, -POTS[0].z * SCALE]}>
          <Pot index={0} crop={kind} moisture={done ? 55 : 62} growth={look.growth} ripe={look.ripe} still={reduceMotion} />
        </group>
      </group>
      {showText && doses?.length > 0 && (
        <Html position={[0, top + 0.08, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <div className="flex flex-col items-center gap-1" dir="auto">
            {doses.map((d) => (
              <span
                key={d}
                className="whitespace-nowrap rounded-full border border-wheat/40 bg-wheat-50/95 px-2 py-0.5 text-[10.5px] font-semibold text-wheat-deep shadow-sm"
              >
                {d}
              </span>
            ))}
          </div>
        </Html>
      )}
      {showText && (
        <Html position={[0, -0.02, 0.42]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <div
            className={`flex w-[7.2rem] flex-col items-center text-center leading-tight ${current ? 'text-ink' : done ? 'text-ink-2' : 'text-ink-3'}`}
            dir="auto"
          >
            <span className={`text-[11.5px] ${current ? 'font-semibold' : 'font-medium'}`}>{label}</span>
            <span className="num text-[10.5px] opacity-80">{sub}</span>
          </div>
        </Html>
      )}
    </group>
  )
}

/**
 * stages: [{ id, label, sub, start, end, doses: ['DAP 0.9 g', ...] }] in season order
 * day: days since sowing; total: season length in days
 */
/** The pots in a row. On narrow screens only the stages around today are shown, so the pots stay large. */
function Row({ kind, stages, day, total, reduceMotion, rtl }) {
  const width = useThree((st) => st.size.width)
  const narrow = width < 560
  const now = Math.max(
    0,
    stages.findIndex((s) => day >= s.start && day <= s.end),
  )
  const from = narrow ? Math.max(0, Math.min(now - 1, stages.length - 4)) : 0
  const shown = narrow ? stages.slice(from, from + 4) : stages
  const n = Math.max(1, shown.length)
  const rowWidth = (n - 1) * GAP + 0.9
  const tallest = Math.max(...shown.map((s) => (POT_BASE + POT_H + plantHeight(kind, cropLook((s.start + s.end) / 2, total).growth)) * SCALE), 0.6)
  const target = [0, tallest * 0.42, 0]
  return (
    <>
      {/* leave room at the ends for the stage names */}
      <FitRow width={rowWidth + (narrow ? 1.5 : 0.6)} height={tallest + 0.55} target={target} />
      {shown.map((s, i) => {
        const mid = Math.round((s.start + s.end) / 2)
        const look = cropLook(mid, total)
        return (
          <StagePot
            key={s.id ?? i}
            x={(rtl ? -1 : 1) * (-((n - 1) * GAP) / 2 + i * GAP)}
            kind={kind}
            look={look}
            current={day >= s.start && day <= s.end}
            done={day > s.end}
            count={n}
            label={s.label}
            sub={s.sub}
            doses={s.doses}
            reduceMotion={reduceMotion}
          />
        )
      })}
    </>
  )
}

/**
 * stages: [{ id, label, sub, start, end, doses: ['DAP 0.9 g', ...] }] in season order
 * day: days since sowing; total: season length in days
 */
export default function StagesScene({ kind = 'wheat', stages = [], day = 0, total = 120, rtl = false, reduceMotion = false, onReady, className }) {
  const width = (Math.max(1, stages.length) - 1) * GAP + 0.9
  return (
    <Stage
      className={className}
      camera={{ position: [0, 1.4, 6], fov: 24 }}
      target={[0, 0.4, 0]}
      autoRotate={false}
      azimuth={[-0.5, 0.5]}
      polar={[1.0, 1.38]}
      reduceMotion={reduceMotion}
      onReady={onReady}
      shadowSize={Math.max(3, width / 2 + 1)}
      contactScale={width + 3}
      keyPosition={[-3, 6, 5]}
    >
      <Row kind={kind} stages={stages} day={day} total={total} reduceMotion={reduceMotion} rtl={rtl} />
    </Stage>
  )
}
