import type { LoggedSet } from '../log/load'
import { targetFor, type Targets } from '../log/targets'

export type Progress = {
  /** Sets done per planned exercise (not capped, so extra sets show). */
  counts: Map<string, number>
  doneSets: number
  totalSets: number
  doneExercises: number
  /** 0–100. Extra sets on one machine don't make up for another. */
  percent: number
}

export function planProgress(exercises: string[], sets: Pick<LoggedSet, 'exercise_code' | 'reps' | 'duration_min'>[], targets: Targets): Progress {
  const counts = new Map<string, number>(exercises.map((c) => [c, 0]))
  for (const s of sets) {
    const n = counts.get(s.exercise_code)
    if (n != null && ((s.reps ?? 0) > 0 || (s.duration_min ?? 0) > 0)) counts.set(s.exercise_code, n + 1)
  }
  let doneSets = 0
  let totalSets = 0
  let doneExercises = 0
  for (const [code, n] of counts) {
    const goal = targetFor(targets, code).sets
    totalSets += goal
    doneSets += Math.min(n, goal)
    if (n >= goal) doneExercises++
  }
  return { counts, doneSets, totalSets, doneExercises, percent: totalSets ? Math.round((doneSets / totalSets) * 100) : 0 }
}
