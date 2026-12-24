import { backend, friendlyError } from '../account/backend'
import { EXERCISE_BY_CODE } from '../muscles'
import { DEFAULT_PLAN, normalizePlan, type Overrides, type PlanOverride, type WeekPlan } from '../plan'
import type { LoggedSet, NewSet } from './load'

/**
 * Where the plan and the workout log live. Signed-in users keep them in the Amplify backend
 * (own-row RLS); signed-out users keep them in this browser's localStorage.
 * Every method resolves with an error sentence instead of throwing.
 */
export type WorkoutStore = {
  kind: 'cloud' | 'local'
  /** The saved weekly plan, or null when this user has none yet. */
  loadPlan(): Promise<{ plan: WeekPlan | null; error: string | null }>
  savePlan(plan: WeekPlan): Promise<string | null>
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
}

export type SetPatch = Pick<LoggedSet, 'reps' | 'weight_kg'>

const SET_COLUMNS = 'id, performed_on, exercise_code, set_index, reps, weight_kg, load_type, rpe, source, created_at'

/** numeric columns come back from the Data API as strings. */
function toSet(row: Record<string, unknown>): LoggedSet {
  const num = (v: unknown) => (v == null ? null : Number(v))
  return { ...(row as LoggedSet), reps: num(row.reps), weight_kg: num(row.weight_kg), rpe: num(row.rpe), set_index: Number(row.set_index) }
}

function loadTypeOf(code: string) {
  const ex = EXERCISE_BY_CODE.get(code)
  if (!ex) throw new Error(`Unknown exercise ${code}`)
  return ex.load_type
}

// ---------- Cloud ----------

export function cloudStore(userId: string): WorkoutStore {
  const db = () => backend()
  return {
    kind: 'cloud',
    async loadPlan() {
      const { data, error } = await db().from('plans').select('week').eq('user_id', userId).maybeSingle()
      return { plan: data ? normalizePlan((data as { week: unknown }).week) : null, error: friendlyError(error) }
    },
    async savePlan(plan) {
      const { error } = await db()
        .from('plans')
        .upsert({ user_id: userId, week: plan, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
      return friendlyError(error)
    },
    async loadOverrides() {
      const { data, error } = await db().from('plan_overrides').select('date, name, exercises').eq('user_id', userId)
      const overrides: Overrides = {}
      for (const o of (data ?? []) as PlanOverride[]) overrides[o.date] = o
      return { overrides, error: friendlyError(error) }
    },
    async saveOverride(o) {
      const { error } = await db()
        .from('plan_overrides')
        .upsert({ user_id: userId, ...o, updated_at: new Date().toISOString() }, { onConflict: 'user_id,date' })
      return friendlyError(error)
    },
    async deleteOverride(date) {
      const { error } = await db().from('plan_overrides').delete().eq('user_id', userId).eq('date', date)
      return friendlyError(error)
    },
    async setsOn(date) {
      const { data, error } = await db()
        .from('workout_sets')
        .select(SET_COLUMNS)
        .eq('user_id', userId)
        .eq('performed_on', date)
        .order('created_at')
      return { sets: ((data ?? []) as Record<string, unknown>[]).map(toSet), error: friendlyError(error) }
    },
    async history(code, { before, limit = 100 } = {}) {
      let q = db().from('workout_sets').select(SET_COLUMNS).eq('user_id', userId).eq('exercise_code', code)
      if (before) q = q.lt('performed_on', before)
      const { data, error } = await q.order('performed_on', { ascending: false }).order('set_index').limit(limit)
      return { sets: ((data ?? []) as Record<string, unknown>[]).map(toSet), error: friendlyError(error) }
    },
    async addSet(s) {
      const { data, error } = await db()
        .from('workout_sets')
        .insert({ user_id: userId, source: 'app', ...s, set_index: s.set_index ?? 1, load_type: loadTypeOf(s.exercise_code) })
        .select(SET_COLUMNS)
        .single()
      return { set: data ? toSet(data as Record<string, unknown>) : null, error: friendlyError(error) }
    },
    async updateSet(id, patch) {
      const { data, error } = await db().from('workout_sets').update(patch).eq('id', id).eq('user_id', userId).select('id')
      if (!error && !data?.length) return 'That set was deleted somewhere else.'
      return friendlyError(error)
    },
    async deleteSet(id) {
      const { error } = await db().from('workout_sets').delete().eq('id', id).eq('user_id', userId)
      return friendlyError(error)
    },
    async allSets() {
      // Page through, in case the log is longer than one response.
      const out: LoggedSet[] = []
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db()
          .from('workout_sets')
          .select(SET_COLUMNS)
          .eq('user_id', userId)
          .order('performed_on')
          .order('exercise_code')
          .order('set_index')
          .range(from, from + 999)
        if (error) return { sets: out, error: friendlyError(error) }
        const rows = ((data ?? []) as Record<string, unknown>[]).map(toSet)
        out.push(...rows)
        if (rows.length < 1000) return { sets: out, error: null }
      }
    },
  }
}

// ---------- This browser ----------

const KEYS = { plan: 'gymx.plan.v1', overrides: 'gymx.overrides.v1', sets: 'gymx.sets.v1' }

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

export const localStore: WorkoutStore = {
  kind: 'local',
  async loadPlan() {
    return { plan: localPlan(), error: null }
  },
  async savePlan(plan) {
    return write(KEYS.plan, plan)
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
    const set: LoggedSet = {
      id: crypto.randomUUID(),
      set_index: 1,
      rpe: null,
      source: 'app',
      ...s,
      load_type: loadTypeOf(s.exercise_code),
      created_at: new Date().toISOString(),
    }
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
}
