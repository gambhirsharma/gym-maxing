import { fromISODate } from './plan'
import {
  EXERCISE_BY_CODE,
  REGION_LABEL,
  regionsFor,
  type Exercise,
  type RegionId,
} from './muscles'

/** Minimal logged set: date + catalog code. Extra fields are ignored. */
export type RecoverySet = {
  performed_on: string
  exercise_code: string
}

export type CatalogLookup = {
  get(code: string): Pick<Exercise, 'primary' | 'secondary'> | undefined
}

export type RecoveryRole = 'primary' | 'secondary'

export type RecoveryMap = Map<RegionId, RegionRecovery>

export type RegionRecovery = {
  region: RegionId
  /** Clock hours since this region was last trained. `null` if it has no logged work. */
  hoursSince: number | null
  /** 0–100. Just trained as a primary mover is about 20; fully recovered is 100. */
  readiness: number
  lastTrained: string | null
  lastRole: RecoveryRole | null
}

export type RecoveryLevel = 'fatigued' | 'recovering' | 'ready'

export type RecoveryAppearance = {
  level: RecoveryLevel
  color: string
  label: string
}

/** Coach and the body treat a primary mover under this as not ready. */
export const READY_PRIMARY_MIN = 40

const MS_PER_HOUR = 3_600_000
const JUST_TRAINED_PRIMARY = 20
const JUST_TRAINED_SECONDARY = 60

const ALL_REGIONS = Object.keys(REGION_LABEL) as RegionId[]

/** Hours until a fully recovered primary session. Legs and back are slower. */
const RECOVER_HOURS: Record<RegionId, number> = {
  chestUpper: 60,
  chestLower: 60,
  frontDelt: 60,
  sideDelt: 60,
  rearDelt: 60,
  biceps: 48,
  triceps: 48,
  forearms: 48,
  traps: 72,
  rhomboids: 72,
  lats: 72,
  lowerBack: 72,
  rotatorCuff: 48,
  abs: 48,
  obliques: 48,
  hipFlexors: 48,
  glutes: 72,
  quads: 72,
  hamstrings: 72,
  calves: 48,
  serratus: 48,
  adductors: 72,
  shins: 48,
  neck: 48,
}

export function recoverHoursFor(region: RegionId): number {
  return RECOVER_HOURS[region]
}

function hoursBetween(earlier: string, later: string): number {
  return Math.max(0, (fromISODate(later).getTime() - fromISODate(earlier).getTime()) / MS_PER_HOUR)
}

function clampReadiness(n: number): number {
  return Math.min(100, Math.max(0, Math.round(n)))
}

/**
 * Primary work starts near 20 and climbs to 100 over the muscle's recovery window.
 * Secondary work is half the stimulus: it starts near 60 and uses half the window.
 */
export function readinessFromHours(hours: number, region: RegionId, role: RecoveryRole): number {
  const window = role === 'secondary' ? RECOVER_HOURS[region] / 2 : RECOVER_HOURS[region]
  const start = role === 'secondary' ? JUST_TRAINED_SECONDARY : JUST_TRAINED_PRIMARY
  const t = window <= 0 ? 1 : Math.min(1, Math.max(0, hours / window))
  return clampReadiness(start + (100 - start) * t)
}

function laterDate(a: string | null, b: string | null): string | null {
  if (!a) return b
  if (!b) return a
  return a >= b ? a : b
}

function emptyRecovery(region: RegionId): RegionRecovery {
  return { region, hoursSince: null, readiness: 100, lastTrained: null, lastRole: null }
}

/**
 * Per-region recovery from logged sets.
 * Primary movers count in full; assisting muscles count as half a session.
 */
export function recoveryByRegion(
  sets: readonly RecoverySet[],
  todayISO: string,
  catalog: CatalogLookup = EXERCISE_BY_CODE,
): RecoveryMap {
  const lastPrimary = new Map<RegionId, string>()
  const lastSecondary = new Map<RegionId, string>()

  for (const set of sets) {
    if (!set.performed_on || set.performed_on > todayISO) continue
    const ex = catalog.get(set.exercise_code)
    if (!ex) continue
    for (const region of new Set(ex.primary.flatMap(regionsFor))) {
      lastPrimary.set(region, laterDate(lastPrimary.get(region) ?? null, set.performed_on)!)
    }
    for (const region of new Set(ex.secondary.flatMap(regionsFor))) {
      lastSecondary.set(region, laterDate(lastSecondary.get(region) ?? null, set.performed_on)!)
    }
  }

  const out = new Map<RegionId, RegionRecovery>()
  for (const region of ALL_REGIONS) {
    const primaryOn = lastPrimary.get(region) ?? null
    const secondaryOn = lastSecondary.get(region) ?? null
    if (!primaryOn && !secondaryOn) {
      out.set(region, emptyRecovery(region))
      continue
    }

    const primaryHours = primaryOn ? hoursBetween(primaryOn, todayISO) : null
    const secondaryHours = secondaryOn ? hoursBetween(secondaryOn, todayISO) : null
    const primaryReady = primaryHours == null ? 100 : readinessFromHours(primaryHours, region, 'primary')
    const secondaryReady = secondaryHours == null ? 100 : readinessFromHours(secondaryHours, region, 'secondary')
    const readiness = Math.min(primaryReady, secondaryReady)
    const lastTrained = laterDate(primaryOn, secondaryOn)
    const hoursSince = lastTrained ? hoursBetween(lastTrained, todayISO) : null
    const lastRole: RecoveryRole =
      primaryReady < secondaryReady ? 'primary'
        : secondaryReady < primaryReady ? 'secondary'
          : primaryOn && lastTrained === primaryOn ? 'primary'
            : 'secondary'

    out.set(region, { region, hoursSince, readiness, lastTrained, lastRole })
  }
  return out
}

export function recoveryLevel(readiness: number): RecoveryLevel {
  if (readiness < READY_PRIMARY_MIN) return 'fatigued'
  if (readiness < 85) return 'recovering'
  return 'ready'
}

export function recoveryColor(readiness: number): string {
  const level = recoveryLevel(readiness)
  if (level === 'fatigued') return '#cf4a3f'
  if (level === 'recovering') return '#de6b35'
  return '#7d9a62'
}

export function recoveryAppearance(readiness: number): RecoveryAppearance {
  const level = recoveryLevel(readiness)
  const label = level === 'fatigued' ? 'Fatigued' : level === 'recovering' ? 'Recovering' : 'Ready'
  return { level, color: recoveryColor(readiness), label }
}
