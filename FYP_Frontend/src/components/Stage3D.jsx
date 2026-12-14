// A 3D scene on a page (field close-up, tank cut-away, weather sky, growth stages). Loads only when
// 3D is on; shows the given 2D picture while it loads, on slow devices, or if WebGL fails.
import { lazy, Suspense, useState } from 'react'
import { useReducedMotion } from 'framer-motion'
import { SceneBoundary, use3DSetting } from './Twin.jsx'

const SCENES = {
  field: lazy(() => import('./three/FieldScene.jsx')),
  tank: lazy(() => import('./three/TankScene.jsx')),
  sky: lazy(() => import('./three/SkyScene.jsx')),
  stages: lazy(() => import('./three/StagesScene.jsx')),
}

export default function Stage3D({ scene, fallback = null, className = '', hideWhenOff = false, caption = null, ...props }) {
  const setting = use3DSetting()
  const reduce = useReducedMotion()
  const [ready, setReady] = useState(false)
  if (!setting.enabled) return hideWhenOff ? null : <div className={className}>{fallback}</div>
  const Scene = SCENES[scene]
  return (
    <SceneBoundary fallback={<div className={className}>{fallback}</div>}>
      <div className={className}>
        <div className="relative h-full w-full">
          <Suspense fallback={null}>
            <Scene {...props} reduceMotion={!!reduce} onReady={() => setReady(true)} className="absolute inset-0" />
          </Suspense>
          <div
            aria-hidden
            className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ease-out ${ready ? 'opacity-0' : 'opacity-100'}`}
          >
            {fallback}
          </div>
          {caption}
        </div>
      </div>
    </SceneBoundary>
  )
}

/** Is 3D on for this device? (for pages that lay out differently with and without it) */
export function use3DOn() {
  return use3DSetting().enabled
}
