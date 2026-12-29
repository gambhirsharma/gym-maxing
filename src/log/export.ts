import { EXERCISE_BY_CODE } from '../muscles'
import { todayISO, type Overrides, type WeekPlan } from '../plan'
import type { FoodEntry } from '../food/food'
import type { BodyWeight } from './bodyWeight'
import { effectiveLoad, type LoggedSet } from './load'
import type { Targets } from './targets'
import type { WorkoutStore } from './store'

export type DataExport = {
  format: 'gymmaxing-export'
  version: 1
  exported_at: string
  account: { id: string; email?: string; name?: string } | null
  profile: Record<string, unknown> | null
  plan: WeekPlan | null
  exercise_targets: Targets
  plan_overrides: Overrides
  workout_sets: LoggedSet[]
  body_weights: BodyWeight[]
  food_entries: FoodEntry[]
  calorie_goal: number | null
}

/** Everything the user has stored, read through the same store the app uses (so RLS applies). */
export async function collectExport(
  store: WorkoutStore,
  extra: { account: DataExport['account']; profile: DataExport['profile'] },
): Promise<{ data: DataExport | null; error: string | null }> {
  const [plan, targets, overrides, sets, weights, food, goal] = await Promise.all([
    store.loadPlan(), store.loadTargets(), store.loadOverrides(), store.allSets(), store.loadBodyWeights(),
    store.allFood(), store.loadCalorieGoal(),
  ])
  const error = plan.error ?? targets.error ?? overrides.error ?? sets.error ?? weights.error ?? food.error ?? goal.error
  if (error) return { data: null, error }
  return {
    data: {
      format: 'gymmaxing-export',
      version: 1,
      exported_at: new Date().toISOString(),
      ...extra,
      plan: plan.plan,
      exercise_targets: targets.targets,
      plan_overrides: overrides.overrides,
      workout_sets: sets.sets,
      body_weights: weights.rows,
      food_entries: food.entries,
      calorie_goal: goal.goal,
    },
    error: null,
  }
}

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** The workout log as a spreadsheet: one row per set, with exercise names and the effective load. */
export function setsToCsv(sets: LoggedSet[]): string {
  const header = ['date', 'exercise_code', 'exercise', 'set', 'reps', 'weight_kg', 'load_type', 'effective_load_kg', 'duration_min', 'speed_kmh', 'calories', 'rpe', 'source', 'logged_at']
  const rows = sets.map((s) => {
    const ex = EXERCISE_BY_CODE.get(s.exercise_code)
    return [
      s.performed_on, s.exercise_code, ex?.name_en ?? '', s.set_index, s.reps, s.weight_kg, s.load_type,
      ex ? effectiveLoad(ex, s.weight_kg) : '', s.duration_min, s.speed_kmh, s.calories, s.rpe, s.source, s.created_at,
    ]
  })
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

export function download(filename: string, body: string, type: string) {
  const file = new File([body], filename, { type })
  const share = navigator.share?.bind(navigator)
  if (share && navigator.canShare?.({ files: [file] })) {
    void share({ files: [file], title: filename }).catch(() => saveFile(filename, file))
    return
  }
  saveFile(filename, file)
}

function saveFile(filename: string, file: File) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const exportFilename = (ext: 'json' | 'csv') => `gymmaxing-${todayISO()}.${ext}`
