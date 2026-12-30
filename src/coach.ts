import {
  EXERCISE_BY_CODE,
  EXERCISES,
  REGION_LABEL,
  regionsFor,
  type Exercise,
  type RegionId,
} from './muscles'
import {
  READY_PRIMARY_MIN,
  type RecoverySet,
  type RegionRecovery,
} from './recovery'

export const COACH_DISCLAIMER = 'Training advice only — not medical advice.'

export type CoachPlan = {
  name: string
  exercises: readonly string[]
}

export type CoachSet = RecoverySet & {
  reps?: number | null
  weight_kg?: number | null
}

export type CoachExercise = {
  code: string
  reason: string
  suggestedSets: number
  suggestedReps: number
  suggestedWeightHint: string
}

export type CoachAdvice = {
  title: string
  summary: string
  exercises: CoachExercise[]
  caution?: string
  disclaimer: string
}

export type RecoveryMap = ReadonlyMap<RegionId, RegionRecovery>

type Dose = { sets: number; reps: number }

const DEFAULT_DOSE: Dose = { sets: 3, reps: 10 }

const GOAL_DOSE: Record<string, Dose> = {
  strength: { sets: 4, reps: 6 },
  hypertrophy: { sets: 3, reps: 10 },
  fat_loss: { sets: 3, reps: 12 },
  endurance: { sets: 2, reps: 15 },
  general: { sets: 3, reps: 10 },
}

function doseFor(goal?: string | null): Dose {
  if (!goal) return DEFAULT_DOSE
  return GOAL_DOSE[goal] ?? DEFAULT_DOSE
}

function readinessOf(recovery: RecoveryMap, region: RegionId): number {
  return recovery.get(region)?.readiness ?? 100
}

function uniqueRegions(muscles: string[]): RegionId[] {
  return [...new Set(muscles.flatMap(regionsFor))]
}

function primaryRegions(ex: Exercise): RegionId[] {
  return uniqueRegions(ex.primary)
}

function minPrimaryReadiness(ex: Exercise, recovery: RecoveryMap): number {
  const regions = primaryRegions(ex)
  if (!regions.length) return 100
  return Math.min(...regions.map((r) => readinessOf(recovery, r)))
}

function avgPrimaryReadiness(ex: Exercise, recovery: RecoveryMap): number {
  const regions = primaryRegions(ex)
  if (!regions.length) return 100
  return regions.reduce((sum, r) => sum + readinessOf(recovery, r), 0) / regions.length
}

function regionNames(regions: RegionId[]): string {
  return regions.map((r) => REGION_LABEL[r]).join(', ')
}

function unrecoveredPrimaries(codes: readonly string[], recovery: RecoveryMap): RegionId[] {
  const hit = new Set<RegionId>()
  for (const code of codes) {
    const ex = EXERCISE_BY_CODE.get(code)
    if (!ex) continue
    for (const region of primaryRegions(ex)) {
      if (readinessOf(recovery, region) < READY_PRIMARY_MIN) hit.add(region)
    }
  }
  return [...hit]
}

function lastSession(sets: readonly CoachSet[], code: string): CoachSet[] {
  let latest: string | null = null
  for (const set of sets) {
    if (set.exercise_code !== code) continue
    if (!latest || set.performed_on > latest) latest = set.performed_on
  }
  if (!latest) return []
  return sets.filter((s) => s.exercise_code === code && s.performed_on === latest)
}

function formatKg(n: number): string {
  return Number.isInteger(n) ? `${n} kg` : `${n} kg`
}

function weightHint(ex: Exercise, sets: readonly CoachSet[], dose: Dose): string {
  const session = lastSession(sets, ex.code)
  if (!session.length) {
    if (ex.load_type === 'bodyweight') return 'Bodyweight to start; add load only if every rep stays clean.'
    if (ex.load_type === 'assisted') return 'Start with enough assist to finish the reps with 2 left in the tank.'
    return 'Start light and leave about 2 reps in reserve.'
  }

  const last = session[session.length - 1]
  const weight = last.weight_kg
  const hit = session.every((s) => (s.reps ?? 0) >= dose.reps)

  if (ex.load_type === 'bodyweight') {
    if (weight == null || weight === 0) {
      return hit ? 'Bodyweight last time; add a little load if the reps felt easy.' : 'Repeat bodyweight and match last session’s reps.'
    }
    return hit
      ? `Last time +${formatKg(weight)}; try +${formatKg(weight + (ex.step_kg || 2.5))} if every set hits ${dose.reps}.`
      : `Last time +${formatKg(weight)}.`
  }

  if (weight == null) return 'Match last session and keep 2 reps in reserve.'

  if (ex.load_type === 'assisted') {
    if (hit) {
      const next = Math.max(0, weight - (ex.step_kg || 2.5))
      return `Last assist ${formatKg(weight)}; try ${formatKg(next)} if every set hits ${dose.reps}.`
    }
    return `Last assist ${formatKg(weight)}.`
  }

  if (hit) {
    const next = weight + (ex.step_kg || 2.5)
    const capped = ex.max_kg != null ? Math.min(next, ex.max_kg) : next
    return `Last time ${formatKg(weight)}; try ${formatKg(capped)} if every set hits ${dose.reps}.`
  }
  return `Last time ${formatKg(weight)}.`
}

function plannedReason(ex: Exercise, planName: string, recovery: RecoveryMap): string {
  const primaries = primaryRegions(ex)
  const tired = primaries.filter((r) => readinessOf(recovery, r) < READY_PRIMARY_MIN)
  const names = regionNames(primaries)
  if (tired.length) {
    return `${planName}: ${ex.name_en} for ${names}. ${regionNames(tired)} still under ${READY_PRIMARY_MIN}% ready.`
  }
  return `${planName}: ${ex.name_en} trains ${names}.`
}

function restReason(ex: Exercise, recovery: RecoveryMap): string {
  const primaries = primaryRegions(ex)
  const avg = Math.round(avgPrimaryReadiness(ex, recovery))
  return `${ex.name_en} for recovered ${regionNames(primaries)} (${avg}% ready).`
}

function toCoachExercise(
  ex: Exercise,
  reason: string,
  sets: readonly CoachSet[],
  dose: Dose,
): CoachExercise {
  const cardio = ex.group === 'cardio'
  return {
    code: ex.code,
    reason,
    suggestedSets: cardio ? 1 : dose.sets,
    suggestedReps: cardio ? 20 : dose.reps,
    suggestedWeightHint: cardio ? 'Easy pace you can talk through.' : weightHint(ex, sets, dose),
  }
}

function knownPlanExercises(plan: CoachPlan): Exercise[] {
  const out: Exercise[] = []
  const seen = new Set<string>()
  for (const code of plan.exercises) {
    if (seen.has(code)) continue
    const ex = EXERCISE_BY_CODE.get(code)
    if (!ex) continue
    seen.add(code)
    out.push(ex)
  }
  return out
}

function pickRestDayExercises(recovery: RecoveryMap): Exercise[] {
  const eligible = EXERCISES.filter((ex) => {
    if (ex.group === 'cardio') return false
    return minPrimaryReadiness(ex, recovery) >= READY_PRIMARY_MIN
  })

  const byGroup = new Map<string, Exercise[]>()
  for (const ex of eligible) {
    const list = byGroup.get(ex.group) ?? []
    list.push(ex)
    byGroup.set(ex.group, list)
  }

  const rankedGroups = [...byGroup.entries()]
    .map(([group, list]) => {
      const best = [...list].sort((a, b) => {
        const avg = avgPrimaryReadiness(b, recovery) - avgPrimaryReadiness(a, recovery)
        if (avg !== 0) return avg
        return minPrimaryReadiness(b, recovery) - minPrimaryReadiness(a, recovery)
      })
      const score = avgPrimaryReadiness(best[0], recovery)
      return { group, best, score }
    })
    .sort((a, b) => b.score - a.score || a.group.localeCompare(b.group))

  const picked: Exercise[] = []
  for (const { best } of rankedGroups) {
    if (picked.length >= 4) break
    picked.push(best[0])
  }
  return picked
}

function plannedAdvice(
  plan: CoachPlan,
  sets: readonly CoachSet[],
  recovery: RecoveryMap,
  dose: Dose,
): CoachAdvice {
  const planned = knownPlanExercises(plan)
  const name = plan.name.trim() || 'Today'
  const tired = unrecoveredPrimaries(planned.map((e) => e.code), recovery)
  const exercises = planned.map((ex) => toCoachExercise(ex, plannedReason(ex, name, recovery), sets, dose))
  const names = planned.map((ex) => ex.name_en)
  const summary = planned.length
    ? `Today is ${name}: ${names.slice(0, 4).join(', ')}${names.length > 4 ? ` and ${names.length - 4} more` : ''}. ${dose.sets} × ${dose.reps} is the default unless a machine already has a target.`
    : `Today is ${name}, but none of the planned codes are in the gym catalog.`

  const advice: CoachAdvice = {
    title: name,
    summary,
    exercises,
    disclaimer: COACH_DISCLAIMER,
  }
  if (tired.length) {
    advice.caution = `${regionNames(tired)} ${tired.length === 1 ? 'is' : 'are'} still under ${READY_PRIMARY_MIN}% recovered. Keep those sets easy or swap to a recovered muscle.`
  }
  return advice
}

function restAdvice(
  sets: readonly CoachSet[],
  recovery: RecoveryMap,
  dose: Dose,
): CoachAdvice {
  const picked = pickRestDayExercises(recovery)
  const exercises = picked.map((ex) => toCoachExercise(ex, restReason(ex, recovery), sets, dose))
  if (!picked.length) {
    return {
      title: 'Rest day',
      summary: 'No catalog muscle is recovered enough to train as a primary mover. Walk, eat, and sleep.',
      exercises: [],
      caution: `Every catalog primary is under ${READY_PRIMARY_MIN}% ready.`,
      disclaimer: COACH_DISCLAIMER,
    }
  }
  const groups = [...new Set(picked.map((ex) => ex.group))]
  return {
    title: 'Rest day',
    summary: `Nothing is planned. The most recovered groups are ${groups.join(', ')}. Suggested machines stay inside the gym catalog.`,
    exercises,
    disclaimer: COACH_DISCLAIMER,
  }
}

/**
 * Rule-based daily session advice.
 * A planned day is explained as written; a rest day suggests recovered catalog work.
 * Never recommends a primary mover recovered below 40.
 */
export function dailyCoach(
  plan: CoachPlan,
  sets: readonly CoachSet[],
  recovery: RecoveryMap,
  goal?: string | null,
): CoachAdvice {
  const dose = doseFor(goal)
  if (plan.exercises.length > 0) return plannedAdvice(plan, sets, recovery, dose)
  return restAdvice(sets, recovery, dose)
}
