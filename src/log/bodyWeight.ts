import { isISODate } from '../plan'

/** One row of public.body_weights. Always stored in kg. */
export type BodyWeight = { measured_on: string; weight_kg: number }

export const BODY_WEIGHT_MIN = 20
export const BODY_WEIGHT_MAX = 400

const round1 = (n: number) => Math.round(n * 10) / 10

/** A body weight in kg, or null when it isn't a usable measurement. */
export function normalizeBodyWeight(raw: unknown): number | null {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN
  if (!Number.isFinite(n)) return null
  const w = round1(n)
  return w >= BODY_WEIGHT_MIN && w <= BODY_WEIGHT_MAX ? w : null
}

/** Date columns sometimes arrive as timestamps; keep the calendar day. */
export function asISODate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const date = raw.slice(0, 10)
  return isISODate(date) ? date : null
}

export function toBodyWeight(row: { measured_on?: unknown; weight_kg?: unknown }): BodyWeight | null {
  const measured_on = asISODate(row.measured_on)
  if (!measured_on) return null
  const weight_kg = normalizeBodyWeight(row.weight_kg)
  return weight_kg == null ? null : { measured_on, weight_kg }
}

/** Newest measurement first. */
export function sortBodyWeights(rows: BodyWeight[]): BodyWeight[] {
  return [...rows].sort((a, b) => b.measured_on.localeCompare(a.measured_on))
}

export function latestBodyWeight(rows: BodyWeight[]): BodyWeight | null {
  return sortBodyWeights(rows)[0] ?? null
}

/** Keep one row per date, last write winning. */
export function upsertBodyWeight(rows: BodyWeight[], row: BodyWeight): BodyWeight[] {
  return sortBodyWeights([...rows.filter((r) => r.measured_on !== row.measured_on), row])
}
