import type { Exercise, LoadType } from '../muscles'
import { formatCardio, isCardio, summarizeCardio } from './cardio'
import { DEFAULT_TARGET } from './targets'

/** One row of public.workout_sets. `weight_kg` is the number the user entered, read per `load_type`. */
export type LoggedSet = {
  id: string
  performed_on: string
  exercise_code: string
  set_index: number
  reps: number | null
  weight_kg: number | null
  load_type: LoadType
  rpe: number | null
  source: 'app' | 'mcp' | 'import'
  created_at: string
  /** Cardio: minutes on the machine. Strength sets leave this empty. */
  duration_min?: number | null
  /** Cardio: treadmill speed. */
  speed_kmh?: number | null
  /** Cardio: calories from the machine or an estimate. */
  calories?: number | null
}

/** A set before it is stored: the store fills in id, set_index, created_at. */
export type NewSet = Pick<LoggedSet, 'performed_on' | 'exercise_code' | 'reps' | 'weight_kg'> &
  Partial<Pick<LoggedSet, 'rpe' | 'source' | 'set_index' | 'duration_min' | 'speed_kmh' | 'calories'>>

/** Label for the weight input, by how the machine counts weight. */
export const LOAD_INPUT_LABEL: Record<LoadType, string> = {
  stack: 'Weight',
  plates_per_side: 'Per side',
  dumbbell_each: 'Each hand',
  bodyweight: 'Added',
  assisted: 'Assist',
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function snapToStep(kg: number, step: number) {
  return round2(Math.round(kg / step) * step)
}

/**
 * The entered number as a load that can be compared across sessions of the same exercise:
 * total plates plus bar, both dumbbells, and assistance as a negative number.
 */
export function effectiveLoad(ex: Pick<Exercise, 'load_type' | 'bar_kg'>, weightKg: number | null): number {
  const w = weightKg ?? 0
  switch (ex.load_type) {
    case 'plates_per_side':
      return round2(2 * w + (ex.bar_kg ?? 0))
    case 'dumbbell_each':
      return round2(2 * w)
    case 'assisted':
      return -w
    default:
      return w
  }
}

export const kg = (n: number) => `${+n.toFixed(2)} kg`

/** How a set's weight reads in the log, e.g. "20 kg/side (60 kg)" or "16 kg each". */
export function formatLoad(ex: Pick<Exercise, 'load_type' | 'bar_kg'>, weightKg: number | null): string {
  const w = weightKg ?? 0
  switch (ex.load_type) {
    case 'plates_per_side':
      return `${kg(w)}/side (${kg(effectiveLoad(ex, w))})`
    case 'dumbbell_each':
      return `${kg(w)} each`
    case 'bodyweight':
      return w > 0 ? `BW + ${kg(w)}` : 'Bodyweight'
    case 'assisted':
      return `−${kg(w)} assist`
    default:
      return kg(w)
  }
}

/**
 * Chips for the weight quick-picker: about 10 kg below to 20 kg above the last weight, in the
 * exercise's steps, clamped to the machine's range. 30 kg in 2.5 kg steps → 20, 22.5 … 50.
 */
export function pickerRange(ex: Pick<Exercise, 'step_kg' | 'min_kg' | 'max_kg'>, center: number): number[] {
  const step = ex.step_kg || 2.5
  const lo = Math.max(ex.min_kg ?? 0, snapToStep(center - 10, step))
  const hi = Math.min(ex.max_kg ?? Infinity, snapToStep(center + 20, step))
  const out: number[] = []
  for (let w = lo; w <= hi + 1e-9 && out.length < 60; w = round2(w + step)) out.push(w)
  if (!out.some((w) => Math.abs(w - center) < 1e-9)) {
    out.push(center)
    out.sort((a, b) => a - b)
  }
  return out
}

/** Sets grouped into sessions (one per date), newest first. */
export function groupSessions(sets: LoggedSet[]): { date: string; sets: LoggedSet[] }[] {
  const byDate = new Map<string, LoggedSet[]>()
  for (const s of [...sets].sort((a, b) => (a.performed_on < b.performed_on ? 1 : a.performed_on > b.performed_on ? -1 : a.set_index - b.set_index))) {
    const list = byDate.get(s.performed_on) ?? []
    list.push(s)
    byDate.set(s.performed_on, list)
  }
  return [...byDate].map(([date, sets]) => ({ date, sets }))
}

/** A session as one line, e.g. "3 × 10 @ 30 kg" or "10, 9, 8 @ 30 kg". */
export function summarizeSession(ex: Pick<Exercise, 'load_type' | 'bar_kg' | 'group' | 'equipment' | 'code'>, sets: LoggedSet[]): string {
  if (isCardio(ex)) return summarizeCardio(sets)
  const byWeight = new Map<number, (number | null)[]>()
  for (const s of sets) {
    const w = s.weight_kg ?? 0
    byWeight.set(w, [...(byWeight.get(w) ?? []), s.reps])
  }
  return [...byWeight]
    .map(([w, reps]) => {
      const r = reps.every((x) => x === reps[0]) ? `${reps.length} × ${reps[0] ?? '?'}` : reps.map((x) => x ?? '?').join(', ')
      return `${r} @ ${formatLoad(ex, w)}`
    })
    .join(' · ')
}

/**
 * What to pre-fill for the next set: the last weight and reps used, and a suggested weight one
 * step up (one step less assistance) when every set last session hit the rep target.
 */
export function nextSetDefaults(
  ex: Pick<Exercise, 'load_type' | 'step_kg' | 'max_kg'>,
  lastSession: LoggedSet[] | undefined,
  repTarget: number = DEFAULT_TARGET.reps,
): { weight: number | null; reps: number | null; suggested: number | null } {
  if (!lastSession?.length) return { weight: null, reps: null, suggested: null }
  const last = lastSession[lastSession.length - 1]
  const weight = last.weight_kg
  const reps = last.reps
  const hit = lastSession.every((s) => (s.reps ?? 0) >= repTarget)
  let suggested: number | null = null
  if (hit && weight != null && !(ex.load_type === 'bodyweight' && weight === 0)) {
    const step = ex.step_kg || 2.5
    const next = ex.load_type === 'assisted' ? weight - step : weight + step
    if (next >= 0 && next <= (ex.max_kg ?? Infinity)) suggested = round2(next)
  }
  return { weight, reps, suggested }
}
