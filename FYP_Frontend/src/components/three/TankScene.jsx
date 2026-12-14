// The water tank on its own, for calibrating the ultrasonic sensor: the HC-SR04 on the lid sends
// pulses down to the water, and the "full" and "empty" distances from the form show as lines in the
// tank, moving as the farmer types. The water level follows the latest measured distance.
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { Tank, TANK, TANK_INNER } from './parts.jsx'
import { Stage } from './studio.jsx'

const BOTTOM = 0.014
const SENSOR_Y = TANK.h - 0.075 // faces of the two transducers, under the lid
const SENSOR_X = 0.05
const SENSOR_Z = 0.12

/** Height in the model for a distance (cm) measured down from the sensor. */
const yForCm = (cm, emptyCm) => SENSOR_Y - (Math.max(0, cm) / emptyCm) * (SENSOR_Y - BOTTOM)

const beamVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const beamFragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    // pulses travelling down from the sensor to the water
    float s = fract(vUv.y * 3.0 + uTime * 0.9);
    float pulse = smoothstep(0.82, 0.97, s) * (1.0 - smoothstep(0.97, 1.0, s));
    float a = 0.12 + 0.7 * pulse;
    a *= smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
    gl_FragColor = vec4(uColor * (1.0 + 1.6 * pulse), a);
    #include <colorspace_fragment>
  }
`

function Beam({ top, bottom, reduceMotion }) {
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uColor: { value: new THREE.Color('#5cd0f0') } }), [])
  useFrame(({ clock }) => {
    if (!reduceMotion) uniforms.uTime.value = clock.elapsedTime
  })
  const h = Math.max(0.02, top - bottom)
  return (
    <mesh position={[SENSOR_X, bottom + h / 2, SENSOR_Z]} renderOrder={5}>
      <cylinderGeometry args={[0.05, 0.16, h, 40, 1, true]} />
      <shaderMaterial
        vertexShader={beamVertex}
        fragmentShader={beamFragment}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        side={THREE.DoubleSide}
        toneMapped={false}
      />
    </mesh>
  )
}

const DARK = { top: '#0d1720', horizon: '#1b2933', floor: '#141f28' }

/** A line all the way round inside the tank at a height, with its label inside the tank. */
function Mark({ y, color, label, dashed = false }) {
  return (
    <group position-y={y}>
      <mesh rotation-x={Math.PI / 2} renderOrder={6}>
        <torusGeometry args={[TANK.r - 0.02, 0.006, 6, 96]} />
        <meshBasicMaterial color={color} transparent opacity={dashed ? 0.55 : 0.9} toneMapped={false} depthWrite={false} />
      </mesh>
      {label && (
        <Html position={[0.1, 0, TANK.r]} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <div className="-translate-y-[130%] whitespace-nowrap" dir="auto">
            <span className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-white shadow-sm" style={{ background: color }}>
              {label}
            </span>
          </div>
        </Html>
      )}
    </group>
  )
}

export default function TankScene({
  distanceCm = null,
  emptyCm = 30,
  fullCm = 5,
  capacity = 20,
  low = 25,
  critical = 10,
  pumping = false,
  labels = {},
  reduceMotion = false,
  onReady,
  className,
}) {
  const empty = Number(emptyCm) > 0 ? Number(emptyCm) : 30
  const full = Number(fullCm) >= 0 && Number(fullCm) < empty ? Number(fullCm) : Math.min(5, empty * 0.2)
  const known = distanceCm !== null && distanceCm !== undefined && Number.isFinite(Number(distanceCm))
  const waterY = known ? Math.min(SENSOR_Y - 0.02, Math.max(BOTTOM, yForCm(Number(distanceCm), empty))) : BOTTOM + TANK_INNER * 0.5
  const level = (waterY - BOTTOM) / TANK_INNER
  const fullY = yForCm(full, empty)
  const h = TANK.h + 0.25
  return (
    <Stage
      className={className}
      camera={{ position: [1.5, 1.65, 4.6], fov: 30 }}
      target={[0, h * 0.47, 0]}
      look={DARK}
      fog={[9, 24]}
      env={0.32}
      keyIntensity={1.5}
      bloom={0.35}
      autoRotate={false}
      azimuth={[-0.9, 0.9]}
      polar={[0.75, 1.45]}
      reduceMotion={reduceMotion}
      onReady={onReady}
      shadowSize={2}
      contactScale={4}
      keyPosition={[-2.4, 5.4, 3.6]}
    >
      <group position={[-TANK.x, 0, -TANK.z]}>
        <Tank level={level} low={low} critical={critical} capacity={capacity} pumping={pumping} unknown={false} />
      </group>
      {known && <Beam top={SENSOR_Y} bottom={waterY} reduceMotion={reduceMotion} />}
      <Mark y={fullY} color="#1f9d55" label={labels.full} />
      <Mark y={BOTTOM + 0.004} color="#c2410c" label={labels.empty} />
      {known && labels.now && (
        <Html position={[SENSOR_X, (SENSOR_Y + waterY) / 2, SENSOR_Z + 0.2]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <span className="whitespace-nowrap rounded-md bg-[#5cd0f0] px-1.5 py-0.5 text-[11.5px] font-semibold text-[#06323d] shadow" dir="auto">
            {labels.now}
          </span>
        </Html>
      )}
    </Stage>
  )
}
