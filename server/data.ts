import { createHash } from 'node:crypto'
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'
import { EXERCISE_BY_CODE } from '../src/muscles'
import { normalizePlan, type Overrides, type PlanOverride, type WeekPlan } from '../src/plan'
import { sortBodyWeights, toBodyWeight, type BodyWeight } from '../src/log/bodyWeight'
import type { LoggedSet } from '../src/log/load'
import { normalizeTargets, type Targets } from '../src/log/targets'

/**
 * Server-side data access for the MCP endpoint.
 *
 * Amplify Gen 3 server code can't act as a user without that user's session, and an AI assistant
 * only holds a personal MCP token. So the server talks to the backend as `service_role` (an AWS
 * SigV4 signature, which bypasses RLS) and does two things only:
 *   1. resolves a token hash to its user (`resolveToken`), and
 *   2. hands back a `UserData` bound to that user id, whose every query filters on `user_id`
 *      and whose every insert sets it. Nothing else in the server touches the client directly.
 */

let client: ReturnType<typeof createClient> | undefined
function admin() {
  const url = process.env.AMPLIFY_BACKEND_URL
  if (!url) throw new Error('AMPLIFY_BACKEND_URL is not set')
  // Locally the SDK signs with placeholder credentials and never calls the provider.
  client ??= createClient(url, { awsCredentialsProvider: fromNodeProviderChain() })
  return client
}

export const hashToken = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex')

/** Tokens are `gmx_` + 43 base64url characters (32 random bytes). */
export const TOKEN_PATTERN = /^gmx_[A-Za-z0-9_-]{43}$/

/** The user a token belongs to, or null for an unknown, malformed or revoked (deleted) token. */
export async function resolveToken(token: string): Promise<string | null> {
  if (!TOKEN_PATTERN.test(token)) return null
  const hash = hashToken(token)
  const { data, error } = await admin().from('mcp_tokens').select('id, user_id, last_used_at').eq('token_hash', hash).maybeSingle()
  if (error) throw new Error(`token lookup failed: ${error.message}`)
  if (!data) return null
  const row = data as { id: string; user_id: string; last_used_at: string | null }
  // Record use at most once a minute.
  if (!row.last_used_at || Date.now() - Date.parse(row.last_used_at) > 60_000) {
    void admin().from('mcp_tokens').update({ last_used_at: new Date().toISOString() }).eq('id', row.id).then(() => {})
  }
  return row.user_id
}

/** The signed-in user behind an app request, or null. The backend checks the JWT; only then is it read. */
export async function userFromJwt(jwt: string): Promise<string | null> {
  const url = process.env.AMPLIFY_BACKEND_URL
  const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY
  if (!url || !key) {
    throw Object.assign(new Error('The API is missing AMPLIFY_BACKEND_URL or AMPLIFY_BACKEND_PUBLISHABLE_KEY.'), { status: 503 })
  }
  const { error, status } = await createClient(url, key, { webTokenProvider: () => jwt }).from('profiles').select('id').limit(1)
  if (status === 401) return null
  if (error) throw new Error(`session check failed: ${error.message}`)
  try {
    const { sub } = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8')) as { sub?: unknown }
    return typeof sub === 'string' && sub ? sub : null
  } catch {
    return null
  }
}

/** Counts one AI estimate for the user. False when they are over `limit` in the last 24 hours. */
export async function takeEstimate(userId: string, limit: number): Promise<boolean> {
  // Recorded before counting, so requests sent at the same time can't all slip under the limit.
  const { error } = await admin().from('food_estimates').insert({ user_id: userId })
  fail('record estimate', error)
  const since = new Date(Date.now() - 86_400_000).toISOString()
  const { data, error: countError } = await admin()
    .from('food_estimates').select('id').eq('user_id', userId).gte('created_at', since).limit(limit + 1)
  fail('count estimates', countError)
  return (data ?? []).length <= limit
}

const SET_COLUMNS = 'id, performed_on, exercise_code, set_index, reps, weight_kg, load_type, rpe, source, created_at, duration_min, speed_kmh, calories'
const toSet = (row: Record<string, unknown>): LoggedSet => {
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
const fail = (what: string, error: { message?: string } | null) => {
  if (error) throw new Error(`${what}: ${error.message ?? 'backend error'}`)
}

export type NewServerSet = {
  exercise_code: string
  reps: number
  weight_kg: number | null
  rpe?: number | null
  duration_min?: number | null
  speed_kmh?: number | null
  calories?: number | null
}

/** One user's plan and log. Every query is pinned to `userId`. */
export class UserData {
  constructor(readonly userId: string) {}

  private db() {
    return admin()
  }

  async plan(): Promise<{ plan: WeekPlan; saved: boolean }> {
    const { data, error } = await this.db().from('plans').select('week').eq('user_id', this.userId).maybeSingle()
    fail('read plan', error)
    return { plan: normalizePlan((data as { week?: unknown } | null)?.week), saved: Boolean(data) }
  }

  /** Sets and reps targets the user has changed, by exercise code. */
  async targets(): Promise<Targets> {
    const { data, error } = await this.db().from('plans').select('targets').eq('user_id', this.userId).maybeSingle()
    fail('read targets', error)
    return normalizeTargets((data as { targets?: unknown } | null)?.targets)
  }

  async savePlan(plan: WeekPlan) {
    const { error } = await this.db()
      .from('plans')
      .upsert({ user_id: this.userId, week: plan, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    fail('save plan', error)
  }

  async overrides(from?: string, to?: string): Promise<Overrides> {
    let q = this.db().from('plan_overrides').select('date, name, exercises').eq('user_id', this.userId)
    if (from) q = q.gte('date', from)
    if (to) q = q.lte('date', to)
    const { data, error } = await q.order('date')
    fail('read date changes', error)
    const out: Overrides = {}
    for (const o of (data ?? []) as PlanOverride[]) out[o.date] = o
    return out
  }

  async saveOverride(o: PlanOverride) {
    const { error } = await this.db()
      .from('plan_overrides')
      .upsert({ user_id: this.userId, ...o, updated_at: new Date().toISOString() }, { onConflict: 'user_id,date' })
    fail('save date change', error)
  }

  async deleteOverride(date: string) {
    const { error } = await this.db().from('plan_overrides').delete().eq('user_id', this.userId).eq('date', date)
    fail('remove date change', error)
  }

  async sets(opts: { from?: string; to?: string; code?: string; limit?: number }): Promise<LoggedSet[]> {
    let q = this.db().from('workout_sets').select(SET_COLUMNS).eq('user_id', this.userId)
    if (opts.from) q = q.gte('performed_on', opts.from)
    if (opts.to) q = q.lte('performed_on', opts.to)
    if (opts.code) q = q.eq('exercise_code', opts.code)
    const { data, error } = await q
      .order('performed_on', { ascending: !opts.code })
      .order('exercise_code')
      .order('set_index')
      .limit(Math.min(opts.limit ?? 500, 2000))
    fail('read sets', error)
    return ((data ?? []) as Record<string, unknown>[]).map(toSet)
  }

  /** Inserts sets for one date, numbering each exercise's sets after any already logged that day. */
  async addSets(date: string, sets: NewServerSet[], source: 'mcp' | 'import'): Promise<LoggedSet[]> {
    const existing = await this.sets({ from: date, to: date })
    const next = new Map<string, number>()
    for (const s of existing) next.set(s.exercise_code, Math.max(next.get(s.exercise_code) ?? 0, s.set_index))
    const rows = sets.map((s) => {
      const ex = EXERCISE_BY_CODE.get(s.exercise_code)
      if (!ex) throw new Error(`Unknown exercise code ${s.exercise_code}`)
      const idx = (next.get(s.exercise_code) ?? 0) + 1
      next.set(s.exercise_code, idx)
      return {
        user_id: this.userId,
        performed_on: date,
        exercise_code: s.exercise_code,
        set_index: idx,
        reps: s.reps,
        weight_kg: s.weight_kg ?? 0,
        load_type: ex.load_type,
        rpe: s.rpe ?? null,
        duration_min: s.duration_min ?? null,
        speed_kmh: s.speed_kmh ?? null,
        calories: s.calories ?? null,
        source,
      }
    })
    const { data, error } = await this.db().from('workout_sets').insert(rows).select(SET_COLUMNS)
    fail('save sets', error)
    return ((data ?? []) as Record<string, unknown>[]).map(toSet)
  }

  async deleteSets(ids: string[]): Promise<number> {
    const { data, error } = await this.db().from('workout_sets').delete().eq('user_id', this.userId).in('id', ids).select('id')
    fail('delete sets', error)
    return (data ?? []).length
  }

  async saveBodyWeight(row: BodyWeight): Promise<void> {
    const { error } = await this.db()
      .from('body_weights')
      .upsert({ user_id: this.userId, measured_on: row.measured_on, weight_kg: row.weight_kg }, { onConflict: 'user_id,measured_on' })
    fail('save body weight', error)
    const latest = (await this.bodyWeights())[0]
    if (!latest || latest.measured_on !== row.measured_on) return
    const { error: profileError } = await this.db()
      .from('profiles')
      .update({ weight_kg: latest.weight_kg, updated_at: new Date().toISOString() })
      .eq('id', this.userId)
    fail('update profile weight', profileError)
  }

  async bodyWeights(): Promise<BodyWeight[]> {
    const { data, error } = await this.db()
      .from('body_weights')
      .select('measured_on, weight_kg')
      .eq('user_id', this.userId)
      .order('measured_on', { ascending: false })
    fail('read body weights', error)
    return sortBodyWeights(((data ?? []) as Record<string, unknown>[]).flatMap((r) => {
      const row = toBodyWeight(r)
      return row ? [row] : []
    }))
  }
}
