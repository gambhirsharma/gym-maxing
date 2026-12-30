import { isCardio } from '../log/cardio'
import type { LoggedSet } from '../log/load'
import { EXERCISE_BY_CODE, regionsFor, type RegionId } from '../muscles'

type WorkSet = Pick<LoggedSet, 'exercise_code' | 'reps' | 'duration_min'>

/** A strength set that actually happened. Cardio does not count as training a planned muscle. */
export function setWorked(s: WorkSet): boolean {
  const ex = EXERCISE_BY_CODE.get(s.exercise_code)
  if (!ex || isCardio(ex)) return false
  return (s.reps ?? 0) > 0
}

/** Body regions hit as a primary mover by today's logged strength work. */
export function trainedRegions(sets: WorkSet[]): Set<RegionId> {
  const out = new Set<RegionId>()
  for (const s of sets) {
    if (!setWorked(s)) continue
    const ex = EXERCISE_BY_CODE.get(s.exercise_code)
    if (!ex) continue
    for (const r of ex.primary.flatMap(regionsFor)) out.add(r)
  }
  return out
}

/**
 * Logged machines that stand in for the plan: extras that are not on this weekday's
 * weekly list, plus anything logged without being planned. A rest day or a session
 * moved onto an empty weekday treats that date's list as the assignment.
 */
export function substituteCodes(weekly: string[], planned: string[], logged: string[]): string[] {
  const weeklySet = new Set(weekly)
  const plannedSet = new Set(planned)
  return [...new Set(logged)].filter((code) => {
    if (!plannedSet.has(code)) return true
    if (weeklySet.size === 0) return false
    return !weeklySet.has(code)
  })
}

export type MuscleDone = {
  /** Catalog muscle names on this machine that another exercise already trained. */
  muscles: string[]
  regions: RegionId[]
  /** English names of the other machines that trained those muscles. */
  via: string[]
}

/**
 * A planned machine whose primary muscles were already trained today by a different
 * exercise, and that has no sets of its own yet. Typical case: the assigned machine
 * was busy, so another one was used instead.
 *
 * `coverCodes` limits which logged machines count. Pass the day's substitutes
 * (logged machines that are not on the weekly plan) so later planned work for the
 * same muscle is not flagged after the first assigned machine.
 */
export function muscleAlreadyDone(code: string, sets: WorkSet[], coverCodes?: Iterable<string>): MuscleDone | null {
  const ex = EXERCISE_BY_CODE.get(code)
  if (!ex || isCardio(ex)) return null
  if (sets.some((s) => s.exercise_code === code && setWorked(s))) return null

  const cover = coverCodes ? new Set(coverCodes) : null
  const others = sets.filter((s) => s.exercise_code !== code && setWorked(s) && (!cover || cover.has(s.exercise_code)))
  const trained = trainedRegions(others)
  const muscles = ex.primary.filter((m) => regionsFor(m).some((r) => trained.has(r)))
  if (muscles.length === 0) return null

  const regions = [...new Set(muscles.flatMap(regionsFor).filter((r) => trained.has(r)))]
  const via = [...new Set(others.flatMap((s) => {
    const other = EXERCISE_BY_CODE.get(s.exercise_code)
    if (!other) return []
    const hit = other.primary.flatMap(regionsFor).some((r) => regions.includes(r))
    return hit ? [other.name_en] : []
  }))]
  return { muscles, regions, via }
}

const titled = (muscle: string) => muscle.replace(/\b\w/g, (c) => c.toUpperCase())

function muscleNames(info: MuscleDone): string {
  const names = info.muscles.map(titled)
  if (names.length <= 1) return names[0] ?? 'Muscle'
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}

/** Short flag for a machine row: "Quads already done". */
export function alreadyDoneShort(info: MuscleDone): string {
  return `${muscleNames(info)} already done`
}

export function alreadyDoneLabel(info: MuscleDone): string {
  const muscle = muscleNames(info)
  if (info.via.length === 0) return `${muscle} already done`
  const via = info.via.length === 1
    ? info.via[0]
    : `${info.via.slice(0, -1).join(', ')} and ${info.via.at(-1)}`
  return `${muscle} already done · ${via}`
}
