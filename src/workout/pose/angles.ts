/** A pose landmark in image space. x and y are 0–1; visibility is optional. */
export type Point = {
  x: number
  y: number
  z?: number
  visibility?: number
}

const RAD = 180 / Math.PI

/** True when the landmark is present and confident enough to use. */
export function visible(p: Point | undefined, min = 0.5): p is Point {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false
  return p.visibility == null || p.visibility >= min
}

/** Midpoint of two landmarks. */
export function midpoint(a: Point, b: Point): Point {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    z: a.z != null && b.z != null ? (a.z + b.z) / 2 : undefined,
    visibility: Math.min(a.visibility ?? 1, b.visibility ?? 1),
  }
}

/**
 * Interior angle at `b`, in degrees, from the 2D image plane.
 * Returns NaN when any segment has no length.
 */
export function jointAngle(a: Point, b: Point, c: Point): number {
  const abx = a.x - b.x
  const aby = a.y - b.y
  const cbx = c.x - b.x
  const cby = c.y - b.y
  const mag = Math.hypot(abx, aby) * Math.hypot(cbx, cby)
  if (mag < 1e-8) return Number.NaN
  const cos = Math.min(1, Math.max(-1, (abx * cbx + aby * cby) / mag))
  return Math.acos(cos) * RAD
}

/**
 * Angle from the more visible side, or the average when both sides are usable.
 * `left` and `right` are already-computed joint angles.
 */
export function pickSideAngle(
  left: number | null,
  right: number | null,
  leftVis: number,
  rightVis: number,
): number | null {
  const leftOk = left != null && Number.isFinite(left)
  const rightOk = right != null && Number.isFinite(right)
  if (leftOk && rightOk) return (left! + right!) / 2
  if (leftOk && leftVis >= rightVis) return left
  if (rightOk) return right
  if (leftOk) return left
  return null
}

/** Exponential smoothing for a live angle stream. `alpha` is the weight of the new sample. */
export function smoothAngle(prev: number | null, next: number, alpha = 0.4): number {
  if (!Number.isFinite(next)) return prev ?? Number.NaN
  if (prev == null || !Number.isFinite(prev)) return next
  return prev + alpha * (next - prev)
}
