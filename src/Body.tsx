import { useLayoutEffect, useMemo } from 'react'
import * as THREE from 'three'
import { Bvh, useGLTF } from '@react-three/drei'
import { useThree, type ThreeEvent } from '@react-three/fiber'
import { REGION_LABEL, type Activation, type RegionId } from './muscles'
import { recoveryColor, type RecoveryMap } from './recovery'

/**
 * Anatomical model built from BodyParts3D (see scripts/build_model.py).
 * The GLB holds one mesh per muscle region, named by RegionId, plus
 * "other" (small/deep muscles), "tendon" and "bone".
 */
const MODEL_URL = '/model/body.glb'
useGLTF.preload(MODEL_URL)

export const COLORS = {
  idle: '#7b7974',
  other: '#686661',
  tendon: '#cfcabd',
  bone: '#e4decd',
  secondary: '#a47b58',
  primary: '#de6b35',
}

export type HoverInfo = { region: RegionId; x: number; y: number } | null

const isRegion = (name: string): name is RegionId => name in REGION_LABEL

export function Body({
  activation,
  recovery = null,
  hovered,
  onHover,
}: {
  activation: Map<RegionId, Activation>
  /** When set, idle muscles are tinted by how recovered they are. */
  recovery?: RecoveryMap | null
  /** Region to highlight (owned by the parent so it clears together with the info card). */
  hovered: RegionId | null
  onHover: (h: HoverInfo) => void
}) {
  const { scene } = useGLTF(MODEL_URL)
  // The canvas only draws on demand, so ask for a frame whenever the colors change.
  const invalidate = useThree((s) => s.invalidate)

  // One material per mesh name. Kept pure: React StrictMode runs useMemo twice in dev,
  // so the materials are attached to the meshes in the effect below, not here.
  const materials = useMemo(() => {
    const map = new Map<string, THREE.MeshStandardMaterial>()
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const name = o.name || o.parent?.name || 'other'
      map.set(
        name,
        new THREE.MeshStandardMaterial({
          color: name === 'bone' ? COLORS.bone : name === 'tendon' ? COLORS.tendon : COLORS.other,
          roughness: name === 'bone' ? 0.75 : 0.6,
          metalness: 0.02,
        }),
      )
    })
    return map
  }, [scene])

  useLayoutEffect(() => {
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const name = o.name || o.parent?.name || 'other'
      o.name = name
      o.material = materials.get(name)!
      o.castShadow = true
    })
    for (const [name, mat] of materials) {
      if (!isRegion(name)) continue
      const a = activation.get(name)
      const rec = !a && recovery ? recovery.get(name) : undefined
      const base = a ? (a.level === 2 ? COLORS.primary : COLORS.secondary) : rec ? recoveryColor(rec.readiness) : COLORS.idle
      mat.color.set(base)
      if (hovered === name) mat.color.offsetHSL(0, 0, 0.1)
      mat.emissive.set(a || rec ? base : '#000000')
      mat.emissiveIntensity = a ? (a.level === 2 ? 0.3 : 0.15) : rec ? 0.12 : 0
    }
    invalidate()
  }, [scene, materials, activation, recovery, hovered, invalidate])

  const report = (e: ThreeEvent<PointerEvent | MouseEvent>) => {
    e.stopPropagation()
    const name = e.object.name
    onHover(isRegion(name) ? { region: name, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY } : null)
  }

  // On touch screens a tap selects a muscle; moving the finger rotates the model and
  // lifting it fires pointer-out, so neither should change the selection.
  const isTouch = (e: ThreeEvent<PointerEvent>) => e.pointerType === 'touch' || e.pointerType === 'pen'

  return (
    <Bvh firstHitOnly>
      <primitive
        object={scene}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => !isTouch(e) && report(e)}
        onClick={report}
        onPointerOut={(e: ThreeEvent<PointerEvent>) => !isTouch(e) && onHover(null)}
      />
    </Bvh>
  )
}
