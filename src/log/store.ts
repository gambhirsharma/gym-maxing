import { backend, friendlyError } from '../account/backend'
import { EXERCISE_BY_CODE } from '../muscles'
import { DEFAULT_PLAN, normalizePlan, type Overrides, type PlanOverride, type WeekPlan } from '../plan'
import { foodOn, normalizeGoal, toFoodEntry, upsertFood, type FoodEntry } from '../food/food'
import { asISODate, latestBodyWeight, normalizeBodyWeight, sortBodyWeights, toBodyWeight, upsertBodyWeight, type BodyWeight } from './bodyWeight'
import type { LoggedSet, NewSet } from './load'
import type { Sync } from './offline'
import { normalizeTargets, type Targets } from './targets'

/**
 * Where the plan and the workout log live. Signed-in users keep them in the Amplify backend
 * (own-row RLS), written on this device first (offline.ts); signed-out users keep them in this
 * browser's localStorage.
 * Every method resolves with an error sentence instead of throwing.
 */
export type WorkoutStore = {
  kind: 'cloud' | 'local'
  /** Uploading of changes saved on this device; absent when there is nowhere to upload to. */
  sync?: Sync
  /** The saved weekly plan, or null when this user has none yet. */
  loadPlan(): Promise<{ plan: WeekPlan | null; error: string | null }>
  savePlan(plan: WeekPlan): Promise<string | null>
  loadTargets(): Promise<{ targets: Targets; error: string | null }>
  /** Needs a saved plan to attach to; the app saves one when it first loads. */
  saveTargets(targets: Targets): Promise<string | null>
  loadOverrides(): Promise<{ overrides: Overrides; error: string | null }>
  saveOverride(o: PlanOverride): Promise<string | null>
  deleteOverride(date: string): Promise<string | null>
  setsOn(date: string): Promise<{ sets: LoggedSet[]; error: string | null }>
  /** Sets from the most recent sessions of one exercise (newest first), optionally only before a date. */
  history(code: string, opts?: { before?: string; limit?: number }): Promise<{ sets: LoggedSet[]; error: string | null }>
  addSet(s: NewSet): Promise<{ set: LoggedSet | null; error: string | null }>
  updateSet(id: string, patch: SetPatch): Promise<string | null>
  deleteSet(id: string): Promise<string | null>
  /** Every set, oldest first, for export. */
  allSets(): Promise<{ sets: LoggedSet[]; error: string | null }>
  /** Dates whose gym session was finished. */
  loadEndedDates(): Promise<{ dates: string[]; error: string | null }>
  endSession(date: string): Promise<string | null>
  /** Dated body weights, newest first. For progress charts as well as the end-of-session prompt. */
  loadBodyWeights(): Promise<{ rows: BodyWeight[]; error: string | null }>
  saveBodyWeight(row: BodyWeight): Promise<string | null>
  /** What was eaten on one date, in the order it was logged. */
  foodOn(date: string): Promise<{ entries: FoodEntry[]; error: string | null }>
  /** Every food entry, oldest first, for export. */
  allFood(): Promise<{ entries: FoodEntry[]; error: string | null }>
  /** Adds an entry, or replaces the one with the same id. */
  saveFood(entry: FoodEntry): Promise<string | null>
  deleteFood(id: string): Promise<string | null>
  /** Daily goal in kcal, or null when none is set. */
  loadCalorieGoal(): Promise<{ goal: number | null; error: string | null }>
  saveCalorieGoal(goal: number | null): Promise<string | null>
}

export type SetPatch = Pick<LoggedSet, 'reps' | 'weight_kg'> & Partial<Pick<LoggedSet, 'duration_min' | 'speed_kmh' | 'calories'>>

const SET_COLUMNS = 'id, performed_on, exercise_code, set_index, reps, weight_kg, load_type, rpe, source, created_at, duration_min, speed_kmh, calories'

const FOOD_COLUMNS = 'id, eaten_on, name, calories, protein_g, carbs_g, fat_g, source, created_at'
const FOOD_COLUMNS_ITEMS = `${FOOD_COLUMNS}, items`

function missingItemsColumn(error: { message?: string } | null | undefined) {
  return Boolean(error?.message && /\bitems\b/i.test(error.message))
}
const toFood = (data: unknown) => ((data ?? []) as Record<string, unknown>[]).flatMap((r) => toFoodEntry(r) ?? [])

/** numeric columns come back from the Data API as strings. */
function toSet(row: Record<string, unknown>): LoggedSet {
  const num = (v: unknown) => (v == null ? null : Number(v))
  return {
    ...(row as LoggedSet),
    reps: num(row.reps),
    weight_kg: num(row.weight_kg),
    rpe: num(row.rpe),
    set_index: Number(row.set_index),
    duration_min: num(row.duration_min),
    speed_kmh: num(row.speed_kmh),
    calories: num(row.calories),
  }
}

function loadTypeOf(code: string) {
  const ex = EXERCISE_BY_CODE.get(code)
  if (!ex) throw new Error(`Unknown exercise ${code}`)
  return ex.load_type
}

/** Fills in what the caller leaves out, including the id. */
export function newSet(s: NewSet): LoggedSet {
  return {
    id: crypto.randomUUID(),
    set_index: 1,
    rpe: null,
    source: 'app',
    ...s,
    load_type: loadTypeOf(s.exercise_code),
    created_at: new Date().toISOString(),
    duration_min: s.duration_min ?? null,
    speed_kmh: s.speed_kmh ?? null,
    calories: s.calories ?? null,
  }
}

// ---------- Cloud ----------

/** Give up on a stalled write, so it can't arrive after a newer one. */
const WRITE_TIMEOUT = 10_000
export const SET_GONE = 'That set was deleted somewhere else.'

/** The backend itself. The app uses it through `offlineStore`. */
export type CloudStore = Omit<WorkoutStore, 'kind' | 'sync' | 'addSet'> & {
  /** Inserts a set under the id it got on this device, so sending it twice can't duplicate it. */
  putSet(s: LoggedSet): Promise<string | null>
  /** The newest sets of every exercise. */
  recentSets(limit: number): Promise<{ sets: LoggedSet[]; error: string | null }>
}

export function cloudStore(userId: string): CloudStore {
  const db = () => backend()
  const signal = () => AbortSignal.timeout(WRITE_TIMEOUT)
  return {
    async loadPlan() {
      const { data, error, status } = await db().from('plans').select('week').eq('user_id', userId).maybeSingle()
      return { plan: data ? normalizePlan((data as { week: unknown }).week) : null, error: friendlyError(error, status) }
    },
    async savePlan(plan) {
      const { error, status } = await db()
        .from('plans')
        .upsert({ user_id: userId, week: plan, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
        .abortSignal(signal())
      return friendlyError(error, status)
    },
    async loadTargets() {
      const { data, error, status } = await db().from('plans').select('targets').eq('user_id', userId).maybeSingle()
      return { targets: normalizeTargets((data as { targets?: unknown } | null)?.targets), error: friendlyError(error, status) }
    },
    async saveTargets(targets) {
      const { data, error, status } = await db().from('plans').update({ targets }).eq('user_id', userId).select('user_id').abortSignal(signal())
      if (!error && !data?.length) return 'Couldn’t save the target. Reload the page and try again.'
      return friendlyError(error, status)
    },
    async loadOverrides() {
      const { data, error, status } = await db().from('plan_overrides').select('date, name, exercises').eq('user_id', userId)
      const overrides: Overrides = {}
      for (const o of (data ?? []) as PlanOverride[]) overrides[o.date] = o
      return { overrides, error: friendlyError(error, status) }
    },
    async saveOverride(o) {
      const { error, status } = await db()
        .from('plan_overrides')
        .upsert({ user_id: userId, ...o, updated_at: new Date().toISOString() }, { onConflict: 'user_id,date' })
        .abortSignal(signal())
      return friendlyError(error, status)
    },
    async deleteOverride(date) {
      const { error, status } = await db().from('plan_overrides').delete().eq('user_id', userId).eq('date', date).abortSignal(signal())
      return friendlyError(error, status)
    },
    async setsOn(date) {
      const { data, error, status } = await db()
        .from('workout_sets')
        .select(SET_COLUMNS)
        .eq('user_id', userId)
        .eq('performed_on', date)
        .order('created_at')
      return { sets: ((data ?? []) as Record<string, unknown>[]).map(toSet), error: friendlyError(error, status) }
    },
    async history(code, { before, limit = 100 } = {}) {
      let q = db().from('workout_sets').select(SET_COLUMNS).eq('user_id', userId).eq('exercise_code', code)
      if (before) q = q.lt('performed_on', before)
      const { data, error, status } = await q.order('performed_on', { ascending: false }).order('set_index').limit(limit)
      return { sets: ((data ?? []) as Record<string, unknown>[]).map(toSet), error: friendlyError(error, status) }
    },
    async recentSets(limit) {
      const { data, error, status } = await db()
        .from('workout_sets')
        .select(SET_COLUMNS)
        .eq('user_id', userId)
        .order('performed_on', { ascending: false })
        .limit(limit)
      return { sets: ((data ?? []) as Record<string, unknown>[]).map(toSet), error: friendlyError(error, status) }
    },
    async putSet(s) {
      const { error, status } = await db().from('workout_sets').upsert({ user_id: userId, ...s }, { onConflict: 'id' }).abortSignal(signal())
      return friendlyError(error, status)
    },
    async updateSet(id, patch) {
      const { data, error, status } = await db().from('workout_sets').update(patch).eq('id', id).eq('user_id', userId).select('id').abortSignal(signal())
      if (!error && !data?.length) return SET_GONE
      return friendlyError(error, status)
    },
    async deleteSet(id) {
      const { error, status } = await db().from('workout_sets').delete().eq('id', id).eq('user_id', userId).abortSignal(signal())
      return friendlyError(error, status)
    },
    async allSets() {
      // Page through, in case the log is longer than one response.
      const out: LoggedSet[] = []
      for (let from = 0; ; from += 1000) {
        const { data, error, status } = await db()
          .from('workout_sets')
          .select(SET_COLUMNS)
          .eq('user_id', userId)
          .order('performed_on')
          .order('exercise_code')
          .order('set_index')
          .range(from, from + 999)
        if (error) return { sets: out, error: friendlyError(error, status) }
        const rows = ((data ?? []) as Record<string, unknown>[]).map(toSet)
        out.push(...rows)
        if (rows.length < 1000) return { sets: out, error: null }
      }
    },
    async loadEndedDates() {
      const { data, error, status } = await db().from('workout_sessions').select('date').eq('user_id', userId)
      const dates = ((data ?? []) as { date: string }[]).flatMap((r) => {
        const date = asISODate(r.date)
        return date ? [date] : []
      })
      return { dates, error: friendlyError(error, status) }
    },
    async endSession(date) {
      const { error, status } = await db()
        .from('workout_sessions')
        .upsert({ user_id: userId, date, ended_at: new Date().toISOString() }, { onConflict: 'user_id,date' })
        .abortSignal(signal())
      return friendlyError(error, status)
    },
    async loadBodyWeights() {
      const { data, error, status } = await db()
        .from('body_weights')
        .select('measured_on, weight_kg')
        .eq('user_id', userId)
        .order('measured_on', { ascending: false })
      const rows = sortBodyWeights(((data ?? []) as Record<string, unknown>[]).flatMap((r) => {
        const row = toBodyWeight(r)
        return row ? [row] : []
      }))
      return { rows, error: friendlyError(error, status) }
    },
    async saveBodyWeight(row) {
      const weight_kg = normalizeBodyWeight(row.weight_kg)
      if (weight_kg == null) return 'Enter a weight between 20 and 400 kg.'
      row = { measured_on: row.measured_on, weight_kg }
      const { error, status } = await db()
        .from('body_weights')
        .upsert({ user_id: userId, ...row, updated_at: new Date().toISOString() }, { onConflict: 'user_id,measured_on' })
        .abortSignal(signal())
      const saveError = friendlyError(error, status)
      if (saveError) return saveError
      return keepLatestProfileWeight(userId, row.measured_on)
    },
    async foodOn(date) {
      let result = await db()
        .from('food_entries')
        .select(FOOD_COLUMNS_ITEMS)
        .eq('user_id', userId)
        .eq('eaten_on', date)
        .order('created_at')
      if (missingItemsColumn(result.error)) {
        result = await db()
          .from('food_entries')
          .select(FOOD_COLUMNS)
          .eq('user_id', userId)
          .eq('eaten_on', date)
          .order('created_at') as typeof result
      }
      return { entries: toFood(result.data), error: friendlyError(result.error, result.status) }
    },
    async allFood() {
      const out: FoodEntry[] = []
      for (let from = 0; ; from += 1000) {
        let result = await db()
          .from('food_entries')
          .select(FOOD_COLUMNS_ITEMS)
          .eq('user_id', userId)
          .order('eaten_on')
          .order('created_at')
          .order('id')
          .range(from, from + 999)
        if (missingItemsColumn(result.error)) {
          result = await db()
            .from('food_entries')
            .select(FOOD_COLUMNS)
            .eq('user_id', userId)
            .order('eaten_on')
            .order('created_at')
            .order('id')
            .range(from, from + 999) as typeof result
        }
        if (result.error) return { entries: out, error: friendlyError(result.error, result.status) }
        out.push(...toFood(result.data))
        if ((result.data ?? []).length < 1000) return { entries: out, error: null }
      }
    },
    async saveFood(entry) {
      const row = { user_id: userId, ...entry }
      let { error, status } = await db().from('food_entries').upsert(row, { onConflict: 'id' }).abortSignal(signal())
      if (missingItemsColumn(error)) {
        const { items: _items, ...withoutItems } = row
        ;({ error, status } = await db().from('food_entries').upsert(withoutItems, { onConflict: 'id' }).abortSignal(signal()))
      }
      return friendlyError(error, status)
    },
    async deleteFood(id) {
      const { error, status } = await db().from('food_entries').delete().eq('id', id).eq('user_id', userId).abortSignal(signal())
      return friendlyError(error, status)
    },
    async loadCalorieGoal() {
      const { data, error, status } = await db().from('profiles').select('calorie_goal').eq('id', userId).maybeSingle()
      return { goal: normalizeGoal((data as { calorie_goal?: unknown } | null)?.calorie_goal), error: friendlyError(error, status) }
    },
    async saveCalorieGoal(goal) {
      const { error, status } = await db()
        .from('profiles')
        .upsert({ id: userId, calorie_goal: goal, updated_at: new Date().toISOString() }, { onConflict: 'id' })
        .abortSignal(signal())
      return friendlyError(error, status)
    },
  }
}

/** Keep profiles.weight_kg equal to the newest dated measurement. */
async function keepLatestProfileWeight(userId: string, measuredOn: string) {
  const db = backend()
  const { data, error, status } = await db
    .from('body_weights')
    .select('measured_on, weight_kg')
    .eq('user_id', userId)
    .order('measured_on', { ascending: false })
    .limit(1)
    .maybeSingle()
  const loadError = friendlyError(error, status)
  if (loadError) return loadError
  const latest = data ? toBodyWeight(data as Record<string, unknown>) : null
  if (!latest || latest.measured_on !== measuredOn) return null
  const { data: updated, error: updateError, status: updateStatus } = await db
    .from('profiles')
    .update({ weight_kg: latest.weight_kg, updated_at: new Date().toISOString() })
    .eq('id', userId)
    .select('id')
    .abortSignal(AbortSignal.timeout(WRITE_TIMEOUT))
  if (updateError) return friendlyError(updateError, updateStatus)
  if (updated?.length) return null
  const { error: insertError, status: insertStatus } = await db
    .from('profiles')
    .insert({ id: userId, weight_kg: latest.weight_kg, updated_at: new Date().toISOString() })
    .abortSignal(AbortSignal.timeout(WRITE_TIMEOUT))
  return friendlyError(insertError, insertStatus)
}

// ---------- This browser ----------

const KEYS = {
  plan: 'gymx.plan.v1',
  overrides: 'gymx.overrides.v1',
  targets: 'gymx.targets.v1',
  sets: 'gymx.sets.v1',
  ended: 'gymx.ended.v1',
  weights: 'gymx.bodyWeights.v1',
  food: 'gymx.food.v1',
  calorieGoal: 'gymx.calorieGoal.v1',
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw) return JSON.parse(raw) as T
  } catch {
    /* ignore corrupt storage */
  }
  return fallback
}
const write = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v))
    return null
  } catch {
    return 'Couldn’t save in this browser (storage is full or blocked).'
  }
}

/** The plan saved in this browser (the signed-out plan, also used to seed a new account). */
export function localPlan(): WeekPlan {
  const raw = read<unknown>(KEYS.plan, null)
  return raw ? normalizePlan(raw) : structuredClone(DEFAULT_PLAN)
}

/** Targets saved in this browser (also used to seed a new account). */
export const localTargets = () => normalizeTargets(read<unknown>(KEYS.targets, null))

export const localStore: WorkoutStore = {
  kind: 'local',
  async loadPlan() {
    return { plan: localPlan(), error: null }
  },
  async savePlan(plan) {
    return write(KEYS.plan, plan)
  },
  async loadTargets() {
    return { targets: localTargets(), error: null }
  },
  async saveTargets(targets) {
    return write(KEYS.targets, targets)
  },
  async loadOverrides() {
    return { overrides: read<Overrides>(KEYS.overrides, {}), error: null }
  },
  async saveOverride(o) {
    return write(KEYS.overrides, { ...read<Overrides>(KEYS.overrides, {}), [o.date]: o })
  },
  async deleteOverride(date) {
    const all = read<Overrides>(KEYS.overrides, {})
    delete all[date]
    return write(KEYS.overrides, all)
  },
  async setsOn(date) {
    return { sets: read<LoggedSet[]>(KEYS.sets, []).filter((s) => s.performed_on === date), error: null }
  },
  async history(code, { before, limit = 100 } = {}) {
    const sets = read<LoggedSet[]>(KEYS.sets, [])
      .filter((s) => s.exercise_code === code && (!before || s.performed_on < before))
      .sort((a, b) => (a.performed_on < b.performed_on ? 1 : a.performed_on > b.performed_on ? -1 : a.set_index - b.set_index))
      .slice(0, limit)
    return { sets, error: null }
  },
  async addSet(s) {
    const set = newSet(s)
    const error = write(KEYS.sets, [...read<LoggedSet[]>(KEYS.sets, []), set])
    return { set: error ? null : set, error }
  },
  async updateSet(id, patch) {
    return write(KEYS.sets, read<LoggedSet[]>(KEYS.sets, []).map((s) => (s.id === id ? { ...s, ...patch } : s)))
  },
  async deleteSet(id) {
    return write(KEYS.sets, read<LoggedSet[]>(KEYS.sets, []).filter((s) => s.id !== id))
  },
  async allSets() {
    const sets = read<LoggedSet[]>(KEYS.sets, []).sort((a, b) =>
      a.performed_on.localeCompare(b.performed_on) || a.exercise_code.localeCompare(b.exercise_code) || a.set_index - b.set_index,
    )
    return { sets, error: null }
  },
  async loadEndedDates() {
    return { dates: read<string[]>(KEYS.ended, []).flatMap((d) => {
      const date = asISODate(d)
      return date ? [date] : []
    }), error: null }
  },
  async endSession(date) {
    const dates = new Set(read<string[]>(KEYS.ended, []).flatMap((d) => {
      const iso = asISODate(d)
      return iso ? [iso] : []
    }))
    dates.add(date)
    return write(KEYS.ended, [...dates])
  },
  async loadBodyWeights() {
    const rows = sortBodyWeights(read<unknown[]>(KEYS.weights, []).flatMap((r) => {
      const row = r && typeof r === 'object' ? toBodyWeight(r as Record<string, unknown>) : null
      return row ? [row] : []
    }))
    return { rows, error: null }
  },
  async saveBodyWeight(row) {
    const weight_kg = normalizeBodyWeight(row.weight_kg)
    if (weight_kg == null) return 'Enter a weight between 20 and 400 kg.'
    const { rows } = await localStore.loadBodyWeights()
    return write(KEYS.weights, upsertBodyWeight(rows, { measured_on: row.measured_on, weight_kg }))
  },
  async foodOn(date) {
    const entries = read<Record<string, unknown>[]>(KEYS.food, []).flatMap((row) => toFoodEntry(row) ?? [])
    return { entries: foodOn(entries, date), error: null }
  },
  async allFood() {
    const entries = read<Record<string, unknown>[]>(KEYS.food, [])
      .flatMap((row) => toFoodEntry(row) ?? [])
      .sort((a, b) => a.eaten_on.localeCompare(b.eaten_on) || a.created_at.localeCompare(b.created_at))
    return { entries, error: null }
  },
  async saveFood(entry) {
    return write(KEYS.food, upsertFood(read<FoodEntry[]>(KEYS.food, []), entry))
  },
  async deleteFood(id) {
    return write(KEYS.food, read<FoodEntry[]>(KEYS.food, []).filter((f) => f.id !== id))
  },
  async loadCalorieGoal() {
    return { goal: normalizeGoal(read<unknown>(KEYS.calorieGoal, null)), error: null }
  },
  async saveCalorieGoal(goal) {
    return write(KEYS.calorieGoal, goal)
  },
}

/** Last dated weight in this browser, for prefilling the end-of-session prompt when signed out. */
export async function localLatestWeight() {
  const { rows } = await localStore.loadBodyWeights()
  return latestBodyWeight(rows)?.weight_kg ?? null
}
