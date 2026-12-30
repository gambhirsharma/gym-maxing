import type { BodyWeight } from './bodyWeight'

/** Tiny weight trend. Newest point is on the right. */
export function WeightSpark({ rows }: { rows: BodyWeight[] }) {
  const points = [...rows].sort((a, b) => a.measured_on.localeCompare(b.measured_on)).slice(-14)
  if (points.length < 2) return null
  const ys = points.map((p) => p.weight_kg)
  const min = Math.min(...ys)
  const max = Math.max(...ys)
  const span = Math.max(0.4, max - min)
  const w = 220
  const h = 56
  const d = points
    .map((p, i) => {
      const x = (i / (points.length - 1)) * w
      const y = h - ((p.weight_kg - min) / span) * (h - 8) - 4
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(' ')
  return (
    <svg className="weight-spark" viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label="Weight trend">
      <path d={d} fill="none" stroke="var(--rust)" strokeWidth="2.5" />
    </svg>
  )
}
