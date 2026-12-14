// One field up close: its clay pot on a turntable, the crop as it looks today (from the growth stage),
// the soil as wet as the sensor says, and water running from the tube while the pump is on.
import { useMemo } from 'react'
import * as THREE from 'three'
import { plantHeight, Pot, POT_BASE, POT_H, POTS, Tube } from './parts.jsx'
import { Stage } from './studio.jsx'

export default function FieldScene({ pot, index = 0, reduceMotion = false, onReady, className, wide = true }) {
  const i = Math.min(2, Math.max(0, index))
  const kind = pot?.kind || 'wheat'
  const h = POT_BASE + POT_H + plantHeight(kind, pot?.growth ?? 0.6)
  const fov = 24
  const view = useMemo(() => {
    const target = new THREE.Vector3(0, h * 0.44, 0)
    // fit the pot, saucer and plant top to bottom, with a little room around them
    const d = ((h * 0.5) / Math.tan(THREE.MathUtils.degToRad(fov / 2))) * (wide ? 1.16 : 1.4)
    const pos = target.clone().addScaledVector(new THREE.Vector3(0.62, 0.36, 0.7).normalize(), d)
    return { camera: { position: pos.toArray(), fov }, target: target.toArray() }
  }, [h, wide])
  return (
    <Stage
      className={className}
      camera={view.camera}
      target={view.target}
      reduceMotion={reduceMotion}
      onReady={onReady}
      shadowSize={2.2}
      contactScale={4}
      keyPosition={[-2.6, 5.2, 3.4]}
      fog={[14, 32]}
      env={0.9}
      polar={[0.55, 1.42]}
    >
      <group position={[-POTS[i].x, 0, -POTS[i].z]}>
        <Tube index={i} active={!!pot?.active} />
        <Pot
          index={i}
          crop={kind}
          moisture={pot?.moisture ?? 45}
          growth={pot?.growth ?? 0.6}
          ripe={pot?.ripe ?? 0.3}
          active={!!pot?.active}
          still={reduceMotion}
        />
      </group>
    </Stage>
  )
}
