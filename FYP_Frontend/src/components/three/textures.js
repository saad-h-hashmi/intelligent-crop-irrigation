// Small textures painted in code on a canvas the first time they are needed: the breadboard and the
// printed litre scale on the water tank. (The large surface textures are in surfaces.js.)
import * as THREE from 'three'

const cache = new Map()
function once(key, make) {
  if (!cache.has(key)) cache.set(key, make())
  return cache.get(key)
}

/** Seeded random numbers, so every visit paints the same surfaces. */
export function rng(seed) {
  let s = Math.floor(seed) % 2147483647
  if (s <= 0) s += 2147483646
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

function paper(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')]
}

function asTexture(canvas, { color = true, repeat = [1, 1] } = {}) {
  const tex = new THREE.CanvasTexture(canvas)
  if (color) tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeat[0], repeat[1])
  tex.anisotropy = 8
  tex.needsUpdate = true
  return tex
}

/** Top of a full-size solderless breadboard: hole grid, centre channel, red and blue rails. */
export function breadboardTexture() {
  return once('breadboard', () => {
    const W = 1280
    const H = 420
    const [c, g] = paper(W, H)
    g.fillStyle = '#f2f1ea'
    g.fillRect(0, 0, W, H)
    const pitch = 19.4
    const cols = 63
    const x0 = (W - (cols - 1) * pitch) / 2
    const hole = (x, y) => {
      g.fillStyle = '#3a3a37'
      g.fillRect(x - 3.2, y - 3.2, 6.4, 6.4)
      g.fillStyle = 'rgba(0,0,0,0.25)'
      g.fillRect(x - 4.2, y - 4.2, 8.4, 1.2)
    }
    // the two power rails at the top and bottom
    const railRows = [22, 22 + pitch, H - 22 - pitch, H - 22]
    for (const y of railRows) {
      for (let k = 0; k < cols - 3; k++) {
        if (k % 6 === 5) continue
        hole(x0 + 1.5 * pitch + k * pitch, y)
      }
    }
    g.fillStyle = '#d64545'
    g.fillRect(x0, 8, W - 2 * x0, 2.5)
    g.fillRect(x0, H - 10, W - 2 * x0, 2.5)
    g.fillStyle = '#3d6fd6'
    g.fillRect(x0, 22 + pitch + 13, W - 2 * x0, 2.5)
    g.fillRect(x0, H - 22 - pitch - 15, W - 2 * x0, 2.5)
    // main area: 5 rows, the channel, 5 rows
    const top = 22 + pitch * 2 + 34
    for (let row = 0; row < 10; row++) {
      const y = top + row * pitch + (row >= 5 ? 26 : 0)
      for (let k = 0; k < cols; k++) hole(x0 + k * pitch, y)
    }
    g.fillStyle = 'rgba(0,0,0,0.07)'
    g.fillRect(0, top + 4 * pitch + 15, W, 18)
    g.fillStyle = 'rgba(255,255,255,0.6)'
    g.fillRect(0, top + 4 * pitch + 15, W, 2)
    return asTexture(c)
  })
}

/** Printed litre scale for the tank: white ticks and numbers on a clear sticker. */
export function tankScaleTexture(capacityL = 20) {
  return once(`tankScale${capacityL}`, () => {
    const W = 256
    const H = 1024
    const [c, g] = paper(W, H)
    g.clearRect(0, 0, W, H)
    g.fillStyle = 'rgba(255,255,255,0.92)'
    g.font = '600 34px "Instrument Sans Variable", "Segoe UI", sans-serif'
    g.textBaseline = 'middle'
    const steps = 20
    for (let i = 1; i <= steps; i++) {
      const y = H - (i / steps) * (H - 40) - 20
      const major = i % 5 === 0
      g.fillRect(40, y - (major ? 2 : 1), major ? 70 : 38, major ? 4 : 2)
      if (major) g.fillText(`${Math.round((capacityL * i) / steps)} L`, 124, y + 1)
    }
    const tex = asTexture(c)
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
    return tex
  })
}
