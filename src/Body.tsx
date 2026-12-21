import { useMemo, useState } from 'react'
import * as THREE from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import type { Activation, RegionId } from './muscles'

type V3 = [number, number, number]

// ---- Skeleton key points (right side, +x). Figure faces +z, feet at y=0. ----
const SHOULDER: V3 = [0.235, 1.42, 0]
const ELBOW: V3 = [0.275, 1.14, -0.01]
const WRIST: V3 = [0.3, 0.88, 0.02]
const HIP: V3 = [0.095, 0.9, 0]
const KNEE: V3 = [0.105, 0.5, 0.01]
const ANKLE: V3 = [0.11, 0.09, -0.01]

const lerp = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]

type Shape =
  | { kind: 'ellipsoid'; pos: V3; scale: V3; rot?: V3 }
  | { kind: 'capsule'; a: V3; b: V3; r: number }

type MuscleSpec = { region: RegionId; mirror: boolean; shape: Shape }

const mirrorShape = (s: Shape): Shape =>
  s.kind === 'ellipsoid'
    ? {
        ...s,
        pos: [-s.pos[0], s.pos[1], s.pos[2]],
        rot: s.rot ? [s.rot[0], -s.rot[1], -s.rot[2]] : undefined,
      }
    : { ...s, a: [-s.a[0], s.a[1], s.a[2]], b: [-s.b[0], s.b[1], s.b[2]] }

const ell = (region: RegionId, pos: V3, scale: V3, rot?: V3, mirror = true): MuscleSpec => ({
  region,
  mirror,
  shape: { kind: 'ellipsoid', pos, scale, rot },
})
const cap = (region: RegionId, a: V3, b: V3, r: number): MuscleSpec => ({
  region,
  mirror: true,
  shape: { kind: 'capsule', a, b, r },
})

// ---- Muscles (defined on right side, mirrored to left) ----
const MUSCLES: MuscleSpec[] = [
  // Chest
  ell('chestUpper', [0.085, 1.415, 0.085], [0.085, 0.04, 0.035], [0, 0, -0.15]),
  ell('chestLower', [0.088, 1.335, 0.09], [0.09, 0.055, 0.04], [0, 0, 0.1]),
  // Shoulders
  ell('frontDelt', [0.225, 1.425, 0.04], [0.042, 0.065, 0.035], [0, 0, 0.2]),
  ell('sideDelt', [0.262, 1.42, 0], [0.033, 0.07, 0.045], [0, 0, 0.2]),
  ell('rearDelt', [0.225, 1.425, -0.04], [0.042, 0.065, 0.035], [0, 0, 0.2]),
  // Arms
  cap('biceps', add(lerp(SHOULDER, ELBOW, 0.2), [0, 0, 0.028]), add(lerp(SHOULDER, ELBOW, 0.85), [0, 0, 0.028]), 0.032),
  cap('triceps', add(lerp(SHOULDER, ELBOW, 0.15), [0, 0, -0.03]), add(lerp(SHOULDER, ELBOW, 0.85), [0, 0, -0.028]), 0.034),
  cap('forearms', lerp(ELBOW, WRIST, 0.08), lerp(ELBOW, WRIST, 0.7), 0.04),
  // Back
  ell('traps', [0.075, 1.5, -0.035], [0.095, 0.05, 0.045], [0, 0, -0.35]),
  ell('rhomboids', [0.055, 1.33, -0.098], [0.05, 0.085, 0.03]),
  ell('rotatorCuff', [0.13, 1.355, -0.088], [0.055, 0.05, 0.03], [0.25, 0, 0]),
  ell('lats', [0.125, 1.2, -0.078], [0.06, 0.14, 0.045], [0, 0, 0.25]),
  ell('lowerBack', [0.035, 1.05, -0.088], [0.03, 0.1, 0.03]),
  // Core
  ell('abs', [0, 1.12, 0.093], [0.068, 0.15, 0.03], undefined, false),
  ell('obliques', [0.125, 1.1, 0.055], [0.04, 0.11, 0.05], [0, 0, -0.1]),
  ell('hipFlexors', [0.075, 0.885, 0.07], [0.035, 0.06, 0.03], [0, 0, 0.3]),
  // Legs
  ell('glutes', [0.085, 0.905, -0.075], [0.085, 0.095, 0.06]),
  cap('quads', add(lerp(HIP, KNEE, 0.12), [0, 0, 0.03]), add(lerp(HIP, KNEE, 0.86), [0, 0, 0.028]), 0.058),
  cap('hamstrings', add(lerp(HIP, KNEE, 0.15), [0, 0, -0.03]), add(lerp(HIP, KNEE, 0.85), [0, 0, -0.026]), 0.054),
  cap('calves', add(lerp(KNEE, ANKLE, 0.1), [0, 0, -0.025]), add(lerp(KNEE, ANKLE, 0.5), [0, 0, -0.022]), 0.046),
]

const ALL_MUSCLES: MuscleSpec[] = MUSCLES.flatMap((m) =>
  m.mirror ? [m, { ...m, shape: mirrorShape(m.shape) }] : [m],
)

// ---- Base mannequin ("skin") ----
const BASE: Shape[] = [
  { kind: 'ellipsoid', pos: [0, 1.68, 0.005], scale: [0.095, 0.115, 0.105] }, // head
  { kind: 'capsule', a: [0, 1.5, -0.005], b: [0, 1.6, 0], r: 0.05 }, // neck
  { kind: 'ellipsoid', pos: [0, 1.25, 0], scale: [0.185, 0.28, 0.11] }, // torso
  { kind: 'ellipsoid', pos: [0, 0.95, 0], scale: [0.17, 0.12, 0.1] }, // pelvis
  ...([1, -1] as const).flatMap((s): Shape[] => {
    const m = (p: V3): V3 => [p[0] * s, p[1], p[2]]
    return [
      { kind: 'ellipsoid', pos: m([0.2, 1.42, 0]), scale: [0.06, 0.055, 0.055] }, // shoulder joint
      { kind: 'capsule', a: m(SHOULDER), b: m(ELBOW), r: 0.042 },
      { kind: 'capsule', a: m(ELBOW), b: m(WRIST), r: 0.033 },
      { kind: 'ellipsoid', pos: m(add(WRIST, [0.005, -0.06, 0])), scale: [0.025, 0.06, 0.04] }, // hand
      { kind: 'capsule', a: m(HIP), b: m(KNEE), r: 0.07 },
      { kind: 'capsule', a: m(KNEE), b: m(ANKLE), r: 0.048 },
      { kind: 'ellipsoid', pos: m([0.11, 0.035, 0.05]), scale: [0.04, 0.03, 0.11] }, // foot
    ]
  }),
]

function ShapeMesh({
  shape,
  material,
  ...events
}: {
  shape: Shape
  material: THREE.Material
  onPointerOver?: (e: ThreeEvent<PointerEvent>) => void
  onPointerOut?: (e: ThreeEvent<PointerEvent>) => void
  onPointerMove?: (e: ThreeEvent<PointerEvent>) => void
  onClick?: (e: ThreeEvent<MouseEvent>) => void
}) {
  const t = useMemo(() => {
    if (shape.kind === 'ellipsoid') {
      return { position: shape.pos, scale: shape.scale, rotation: shape.rot ?? [0, 0, 0], len: 0, r: 0 }
    }
    const a = new THREE.Vector3(...shape.a)
    const b = new THREE.Vector3(...shape.b)
    const dir = b.clone().sub(a)
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())
    const e = new THREE.Euler().setFromQuaternion(q)
    return {
      position: a.add(b).multiplyScalar(0.5).toArray() as V3,
      scale: [1, 1, 1] as V3,
      rotation: [e.x, e.y, e.z] as V3,
      len: dir.length(),
      r: shape.r,
    }
  }, [shape])

  return (
    <mesh position={t.position} scale={t.scale} rotation={t.rotation} material={material} castShadow {...events}>
      {shape.kind === 'ellipsoid' ? (
        <sphereGeometry args={[1, 32, 24]} />
      ) : (
        <capsuleGeometry args={[t.r, t.len, 8, 20]} />
      )}
    </mesh>
  )
}

const COLORS = {
  skin: '#3b4352',
  idle: '#6b778f',
  secondary: '#f5a524',
  primary: '#ef4444',
}

export type HoverInfo = { region: RegionId; x: number; y: number } | null

export function Body({
  activation,
  onHover,
}: {
  activation: Map<RegionId, Activation>
  onHover: (h: HoverInfo) => void
}) {
  const [hovered, setHovered] = useState<RegionId | null>(null)

  const skinMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: COLORS.skin, roughness: 0.85, metalness: 0.05 }),
    [],
  )

  const materials = useMemo(() => {
    const map = new Map<RegionId, THREE.MeshStandardMaterial>()
    for (const m of MUSCLES) {
      const a = activation.get(m.region)
      const base = a ? (a.level === 2 ? COLORS.primary : COLORS.secondary) : COLORS.idle
      const color = new THREE.Color(base)
      if (hovered === m.region) color.offsetHSL(0, 0, 0.12)
      map.set(
        m.region,
        new THREE.MeshStandardMaterial({
          color,
          roughness: 0.55,
          metalness: 0.05,
          emissive: a ? new THREE.Color(base) : new THREE.Color('#000'),
          emissiveIntensity: a ? (a.level === 2 ? 0.35 : 0.18) : 0,
        }),
      )
    }
    return map
  }, [activation, hovered])

  const report = (region: RegionId, e: ThreeEvent<PointerEvent | MouseEvent>) => {
    e.stopPropagation()
    setHovered(region)
    onHover({ region, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY })
  }

  return (
    <group>
      {BASE.map((s, i) => (
        <ShapeMesh key={`b${i}`} shape={s} material={skinMat} />
      ))}
      {ALL_MUSCLES.map((m, i) => (
        <ShapeMesh
          key={`m${i}`}
          shape={m.shape}
          material={materials.get(m.region)!}
          onPointerOver={(e) => report(m.region, e)}
          onPointerMove={(e) => report(m.region, e)}
          onClick={(e) => report(m.region, e)}
          onPointerOut={() => {
            setHovered(null)
            onHover(null)
          }}
        />
      ))}
    </group>
  )
}
