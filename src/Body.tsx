import { useLayoutEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { Bvh, useGLTF } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import { REGION_LABEL, type Activation, type RegionId } from './muscles'

/**
 * Anatomical model built from BodyParts3D (see scripts/build_model.py).
 * The GLB holds one mesh per muscle region, named by RegionId, plus
 * "other" (small/deep muscles), "tendon" and "bone".
 */
const MODEL_URL = '/model/body.glb'
useGLTF.preload(MODEL_URL)

export const COLORS = {
  idle: '#7b859c',
  other: '#69728a',
  tendon: '#cfcabd',
  bone: '#e4decd',
  secondary: '#f5a524',
  primary: '#ef4444',
}

export type HoverInfo = { region: RegionId; x: number; y: number } | null

const isRegion = (name: string): name is RegionId => name in REGION_LABEL

export function Body({
  activation,
  onHover,
}: {
  activation: Map<RegionId, Activation>
  onHover: (h: HoverInfo) => void
}) {
  const { scene } = useGLTF(MODEL_URL)
  const [hovered, setHovered] = useState<RegionId | null>(null)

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
      const base = a ? (a.level === 2 ? COLORS.primary : COLORS.secondary) : COLORS.idle
      mat.color.set(base)
      if (hovered === name) mat.color.offsetHSL(0, 0, 0.1)
      mat.emissive.set(a ? base : '#000000')
      mat.emissiveIntensity = a ? (a.level === 2 ? 0.3 : 0.15) : 0
    }
  }, [scene, materials, activation, hovered])

  const report = (e: ThreeEvent<PointerEvent | MouseEvent>) => {
    e.stopPropagation()
    const name = e.object.name
    if (isRegion(name)) {
      setHovered(name)
      onHover({ region: name, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY })
    } else {
      setHovered(null)
      onHover(null)
    }
  }

  return (
    <Bvh firstHitOnly>
      <primitive
        object={scene}
        onPointerMove={report}
        onClick={report}
        onPointerOut={() => {
          setHovered(null)
          onHover(null)
        }}
      />
    </Bvh>
  )
}
