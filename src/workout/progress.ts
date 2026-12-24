import type { LoggedSet } from '../log/load'

/** Sets that finish one machine. The plan lists exercises only, so every one gets the same target. */
export const SETS_PER_EXERCISE = 3

export type Progress = {
  /** Sets done per planned exercise (not capped, so extra sets show). */
  counts: Map<string, number>
  doneSets: number
  totalSets: number
  doneExercises: number
  /** 0–100. Extra sets on one machine don't make up for another. */
  percent: number
}

export function planProgress(exercises: string[], sets: Pick<LoggedSet, 'exercise_code' | 'reps'>[]): Progress {
  const counts = new Map<string, number>(exercises.map((c) => [c, 0]))
  for (const s of sets) {
    const n = counts.get(s.exercise_code)
    if (n != null && (s.reps ?? 0) > 0) counts.set(s.exercise_code, n + 1)
  }
  let doneSets = 0
  let doneExercises = 0
  for (const n of counts.values()) {
    doneSets += Math.min(n, SETS_PER_EXERCISE)
    if (n >= SETS_PER_EXERCISE) doneExercises++
  }
  const totalSets = counts.size * SETS_PER_EXERCISE
  return { counts, doneSets, totalSets, doneExercises, percent: totalSets ? Math.round((doneSets / totalSets) * 100) : 0 }
}
