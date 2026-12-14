// High-resolution surface textures for the 3D prototype (painted by tools/make_textures.py from seeded
// noise: no third-party images). Loaded once and shared by every part that uses them.
import { useTexture } from '@react-three/drei'
import * as THREE from 'three'
import clayAlbedo from './tex/clay_albedo.webp'
import clayNormal from './tex/clay_normal.webp'
import clayRough from './tex/clay_rough.webp'
import soilAlbedo from './tex/soil_albedo.webp'
import soilNormal from './tex/soil_normal.webp'
import soilRough from './tex/soil_rough.webp'
import woodAlbedo from './tex/wood_albedo.webp'
import woodNormal from './tex/wood_normal.webp'
import leafAlbedo from './tex/leaf_albedo.webp'
import leafNormal from './tex/leaf_normal.webp'
import waterNormal from './tex/water_normal.webp'
import scratchRough from './tex/scratch_rough.webp'
import farmland from './tex/farmland.webp'
// A small CC0 studio HDRI (Poly Haven, via the @pmndrs/assets package) for real reflections.
// Kept inline (data:application/exr) so it works on any static host.
import studioHdriData from './tex/studio.exr.js'

// Some hosts' security rules (for example some sandboxed web previews) block loading "data:" addresses but
// allow "blob:" ones, so the inline lighting file is turned into a blob: address once. The "#studio.exr"
// ending tells the 3D library which loader to use; it is ignored when the file is read.
function toBlobUrl(dataUrl, name) {
  try {
    const bin = atob(dataUrl.slice(dataUrl.indexOf(',') + 1))
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' })) + '#' + name
  } catch {
    return dataUrl
  }
}
export const studioHdri = toBlobUrl(studioHdriData, 'studio.exr')

const URLS = {
  clayAlbedo,
  clayNormal,
  clayRough,
  soilAlbedo,
  soilNormal,
  soilRough,
  woodAlbedo,
  woodNormal,
  leafAlbedo,
  leafNormal,
  waterNormal,
  scratchRough,
  farmland,
}
const COLOR = new Set(['clayAlbedo', 'soilAlbedo', 'woodAlbedo', 'leafAlbedo', 'farmland'])
const CLAMP = new Set(['leafAlbedo', 'leafNormal'])

/** All surface textures (suspends until loaded). Repeats are set in each mesh's UVs, so textures stay shared. */
export function useSurfaces() {
  const t = useTexture(URLS)
  for (const [k, tex] of Object.entries(t)) {
    if (tex.userData.ready) continue
    tex.wrapS = tex.wrapT = CLAMP.has(k) ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping
    tex.anisotropy = 8
    if (COLOR.has(k)) tex.colorSpace = THREE.SRGBColorSpace
    tex.userData.ready = true
    tex.needsUpdate = true
  }
  return t
}

useSurfaces.preload = () => useTexture.preload(Object.values(URLS))

/**
 * Even texture spacing on a lathe (pot, saucer, tank): U goes round the object, V follows the
 * profile by its real length, so the texture is not stretched where the profile has few points.
 */
export function latheUVs(geometry, profile, segments, { around = 1, perUnit = 1 } = {}) {
  const n = profile.length
  const s = [0]
  for (let j = 1; j < n; j++) s[j] = s[j - 1] + profile[j].distanceTo(profile[j - 1])
  const uv = geometry.attributes.uv
  for (let i = 0; i <= segments; i++) {
    for (let j = 0; j < n; j++) uv.setXY(i * n + j, (i / segments) * around, s[j] * perUnit)
  }
  uv.needsUpdate = true
  return geometry
}

/**
 * Light passing through thin leaves: the side facing away from the sun glows a warm yellow-green,
 * the way real leaves do against the light. Added to a standard material.
 */
export function addLeafTranslucency(material, strength = 0.6) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      /* glsl */ `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      {
        vec3 Ld = directionalLights[ 0 ].direction;
        float through = max( 0.0, -dot( normal, Ld ) );
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3( 1.0, 1.12, 0.55 ) * directionalLights[ 0 ].color * through * ${strength.toFixed(2)};
      }
      #endif`,
    )
  }
  material.customProgramCacheKey = () => `leaf-translucent-${strength}`
  return material
}
