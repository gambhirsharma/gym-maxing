import { useSyncExternalStore } from 'react'
import { SESSION_ENDED, UNREACHABLE } from '../account/backend'
import { foodOn, toFoodEntry, upsertFood, type FoodEntry } from '../food/food'
import type { Overrides, PlanOverride, WeekPlan } from '../plan'
import { normalizeBodyWeight, sortBodyWeights, upsertBodyWeight, type BodyWeight } from './bodyWeight'
import type { LoggedSet } from './load'
import { SET_GONE, newSet, type CloudStore, type WorkoutStore } from './store'
import type { Targets } from './targets'

/**
 * Signed-in storage that keeps working without a connection. Every change is written to an outbox
 * in localStorage first and then uploaded; the outbox survives closing the page. Reads show the
 * server's copy (or the last one seen, when it can't be reached) with the outbox on top.
 */

type Change =
  | { op: 'insert' | 'update' | 'delete'; set: LoggedSet }
  | { op: 'plan'; plan: WeekPlan }
  | { op: 'targets'; targets: Targets }
  | { op: 'override'; date: string; value: PlanOverride | null }
  | { op: 'session'; date: string }
  | { op: 'bodyWeight'; row: BodyWeight }
  | { op: 'food'; id: string; entry: FoodEntry | null }
  | { op: 'calorieGoal'; goal: number | null }
/** One pending change per thing changed; `rev` tells a newer change from the one being uploaded. */
type Entry = Change & { key: string; rev: string }

/** What the server last said. A missing field means it has never been read on this device. */
type Cache = {
  plan?: WeekPlan | null
  targets?: Targets
  overrides?: Overrides
  sets: LoggedSet[]
  ended?: string[]
  bodyWeights?: BodyWeight[]
  food?: FoodEntry[]
  calorieGoal?: number | null
}

export type SyncState = {
  /** Changes on this device that the server doesn't have yet. */
  pending: number
  /** Ids of the sets among them. */
  waiting: ReadonlySet<string>
  connection: 'ok' | 'offline' | 'signed-out'
  /** Why the server refused a change, if it did. The change stays on this device. */
  refused: string | null
  /** False when this browser won't store the outbox, so closing the page would lose it. */
  durable: boolean
  /** Goes up when the connection returns: time to read everything again. */
  epoch: number
}
export type Sync = {
  subscribe(l: () => void): () => void
  state(): SyncState
  /** Upload now instead of waiting for the next retry. */
  retry(): void
  /** Starts uploading; returns the function that stops it. */
  start(): () => void
}

const OUTBOX = 'gymx.outbox.v1.'
const CACHE = 'gymx.cache.v1.'
const CACHED_SETS = 500
const CACHED_FOOD = 200
const TIMEOUT = 12_000
const RETRY_MIN = 2_000
const RETRY_MAX = 60_000

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v))
    return true
  } catch {
    return false
  }
}
function keysWith(prefix: string) {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith(prefix))
  } catch {
    return []
  }
}

/** After signing out: drops the copies of server data. Changes not uploaded yet are kept. */
export const forgetCachedData = () => keysWith(CACHE).forEach((k) => localStorage.removeItem(k))

/** Changes waiting on this device, for one account or for all of them. */
export const waitingChanges = (userId?: string) =>
  (userId ? [OUTBOX + userId] : keysWith(OUTBOX)).reduce((n, k) => n + (read<Entry[]>(k)?.length ?? 0), 0)

const within = <T,>(p: Promise<T>, late: T) =>
  Promise.race([p, new Promise<T>((r) => setTimeout(() => r(late), TIMEOUT))]).catch(() => late)

const bySession = (a: LoggedSet, b: LoggedSet) =>
  a.performed_on < b.performed_on ? 1 : a.performed_on > b.performed_on ? -1 : a.set_index - b.set_index

export function offlineStore(userId: string, cloud: CloudStore): WorkoutStore {
  const cache: Cache = read<Cache>(CACHE + userId) ?? { sets: [] }
  /** Holds the outbox only when localStorage refuses it. */
  let memory: Entry[] | null = null
  let running = false
  let uploading: Promise<void> | null = null
  let again = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let delay = RETRY_MIN
  let connection: SyncState['connection'] = 'ok'
  let epoch = 0
  /** Goes up with every change, so a read that started before one can tell it is out of date. */
  let version = 0
  /** Refused changes by `rev`: skipped until they are edited or the user retries. */
  const refused = new Map<string, string>()
  const listeners = new Set<() => void>()

  const outbox = () => memory ?? read<Entry[]>(OUTBOX + userId) ?? []
  const saveOutbox = (entries: Entry[]) => {
    memory = write(OUTBOX + userId, entries) ? null : entries
  }
  const saveCache = () => {
    // After signing out the copy must not come back.
    if (running) write(CACHE + userId, {
      ...cache,
      sets: [...cache.sets].sort(bySession).slice(0, CACHED_SETS),
      food: cache.food && [...cache.food].sort((a, b) => b.eaten_on.localeCompare(a.eaten_on)).slice(0, CACHED_FOOD),
    })
  }

  const snapshot = (): SyncState => {
    const entries = outbox()
    return {
      pending: entries.length,
      waiting: new Set(entries.flatMap((e) => ('set' in e ? [e.set.id] : []))),
      connection,
      refused: entries.map((e) => refused.get(e.rev)).find(Boolean) ?? null,
      durable: memory == null,
      epoch,
    }
  }
  let current = snapshot()
  const emit = () => {
    current = snapshot()
    listeners.forEach((l) => l())
  }

  // ---------- Writing ----------

  const enqueue = (key: string, change: Change) => {
    const entries = outbox()
    const at = entries.findIndex((e) => e.key === key)
    const old = entries[at]
    // The server may not have this set yet, so an edit to it is still an insert.
    if (change.op === 'update' && old?.op === 'insert') change = { ...change, op: 'insert' }
    const entry: Entry = { ...change, key, rev: crypto.randomUUID() }
    if (old) entries[at] = entry
    else entries.push(entry)
    saveOutbox(entries)
    version++
    emit()
    void upload()
    return null
  }

  const send = (e: Entry): Promise<string | null> => {
    switch (e.op) {
      case 'insert': return cloud.putSet(e.set)
      case 'update': return cloud.updateSet(e.set.id, { reps: e.set.reps, weight_kg: e.set.weight_kg })
      case 'delete': return cloud.deleteSet(e.set.id)
      case 'plan': return cloud.savePlan(e.plan)
      case 'targets': return cloud.saveTargets(e.targets)
      case 'override': return e.value ? cloud.saveOverride(e.value) : cloud.deleteOverride(e.date)
      case 'session': return cloud.endSession(e.date)
      case 'bodyWeight': return cloud.saveBodyWeight(e.row)
      case 'food': return e.entry ? cloud.saveFood(e.entry) : cloud.deleteFood(e.id)
      case 'calorieGoal': return cloud.saveCalorieGoal(e.goal)
    }
  }

  /** Puts one change on top of a copy of the server's data. */
  const apply = (c: Cache, e: Entry) => {
    switch (e.op) {
      case 'insert':
      case 'update':
        c.sets = c.sets.some((s) => s.id === e.set.id) ? c.sets.map((s) => (s.id === e.set.id ? e.set : s)) : [...c.sets, e.set]
        break
      case 'delete':
        c.sets = c.sets.filter((s) => s.id !== e.set.id)
        break
      case 'plan':
        c.plan = e.plan
        break
      case 'targets':
        c.targets = e.targets
        break
      case 'override':
        c.overrides = { ...c.overrides }
        if (e.value) c.overrides[e.date] = e.value
        else delete c.overrides[e.date]
        break
      case 'session':
        c.ended = [...new Set([...(c.ended ?? []), e.date])]
        break
      case 'bodyWeight':
        c.bodyWeights = upsertBodyWeight(c.bodyWeights ?? [], e.row)
        break
      case 'food':
        c.food = e.entry ? upsertFood(c.food ?? [], e.entry) : (c.food ?? []).filter((f) => f.id !== e.id)
        break
      case 'calorieGoal':
        c.calorieGoal = e.goal
    }
  }

  const lost = (error: string) => {
    connection = error === SESSION_ENDED ? 'signed-out' : 'offline'
    if (running) {
      clearTimeout(timer)
      timer = setTimeout(() => void upload(), delay)
      delay = Math.min(delay * 2, RETRY_MAX)
    }
    emit()
  }
  const isLost = (error: string | null) => error === UNREACHABLE || error === SESSION_ENDED

  /** Uploads the outbox oldest first, one change at a time. */
  const upload = (): Promise<void> => {
    if (!running) return Promise.resolve()
    if (uploading) {
      again = true
      return uploading
    }
    clearTimeout(timer)
    uploading = (async () => {
      do {
        again = false
        for (let e; running && (e = outbox().find((x) => !refused.has(x.rev))); ) {
          const { key, rev } = e
          const error = await within(send(e), UNREACHABLE)
          if (isLost(error)) return lost(error!)
          if (error === SET_GONE) cache.sets = cache.sets.filter((s) => 'set' in e! && s.id !== e!.set.id)
          else if (error) {
            refused.set(rev, error)
            emit()
            continue
          } else apply(cache, e)
          // Keep it if it changed again while it was on its way.
          saveOutbox(outbox().filter((x) => x.key !== key || x.rev !== rev))
          version++
          saveCache()
          if (error === SET_GONE) epoch++
          emit()
        }
        if (running && connection !== 'ok') {
          const error = await refresh()
          if (isLost(error)) return lost(error!)
          connection = 'ok'
          epoch++
          emit()
        }
        delay = RETRY_MIN
      } while (again && running)
    })().finally(() => {
      uploading = null
    })
    return uploading
  }

  // ---------- Reading ----------

  const view = () => {
    const v = { ...cache }
    outbox().forEach((e) => apply(v, e))
    return v
  }

  /** Reads from the server into the cache. Resolves with an error when only the cached copy is left. */
  const load = async <T extends { error: string | null }>(ask: () => Promise<T>, keep: (r: T) => void) => {
    for (let tries = 1; ; tries++) {
      const before = version
      const r = await within<{ error: string | null }>(ask(), { error: UNREACHABLE })
      if (r.error) {
        if (isLost(r.error) && connection === 'ok') lost(r.error)
        return r.error
      }
      // A change was uploaded meanwhile, so this answer may predate it.
      if (before !== version && tries < 3) continue
      keep(r as T)
      saveCache()
      return null
    }
  }
  const merge = (sets: LoggedSet[]) => {
    const fresh = new Map(sets.map((s) => [s.id, s]))
    cache.sets = [...cache.sets.filter((s) => !fresh.has(s.id)), ...sets]
  }
  /** Fetches the recent log, so past sessions can be shown with no connection. */
  const refresh = () => load(() => cloud.recentSets(CACHED_SETS), (r) => { cache.sets = r.sets })
  /** The sync banner reports a lost connection; only other errors need a message of their own. */
  const other = (error: string | null) => (isLost(error) ? null : error)

  const online = () => {
    delay = RETRY_MIN
    void upload()
  }
  const visible = () => document.visibilityState === 'visible' && online()
  const elsewhere = (e: StorageEvent) => e.key === OUTBOX + userId && emit()

  return {
    kind: 'cloud',
    sync: {
      subscribe: (l) => (listeners.add(l), () => void listeners.delete(l)),
      state: () => current,
      retry() {
        refused.clear()
        online()
      },
      start() {
        running = true
        window.addEventListener('online', online)
        window.addEventListener('storage', elsewhere)
        document.addEventListener('visibilitychange', visible)
        void upload().then(() => (running && connection === 'ok' ? refresh() : null))
        return () => {
          running = false
          clearTimeout(timer)
          window.removeEventListener('online', online)
          window.removeEventListener('storage', elsewhere)
          document.removeEventListener('visibilitychange', visible)
        }
      },
    },
    async loadPlan() {
      const error = await load(() => cloud.loadPlan(), (r) => { cache.plan = r.plan })
      // Without a plan the error must stay: "none yet" would start the account over.
      const plan = view().plan ?? null
      return { plan, error: plan ? other(error) : error }
    },
    savePlan: async (plan) => enqueue('plan', { op: 'plan', plan }),
    async loadTargets() {
      const error = await load(() => cloud.loadTargets(), (r) => { cache.targets = r.targets })
      const { targets } = view()
      return { targets: targets ?? {}, error: targets ? other(error) : error }
    },
    saveTargets: async (targets) => enqueue('targets', { op: 'targets', targets }),
    async loadOverrides() {
      const error = await load(() => cloud.loadOverrides(), (r) => { cache.overrides = r.overrides })
      return { overrides: view().overrides ?? {}, error: other(error) }
    },
    saveOverride: async (o) => enqueue(`override:${o.date}`, { op: 'override', date: o.date, value: o }),
    deleteOverride: async (date) => enqueue(`override:${date}`, { op: 'override', date, value: null }),
    async setsOn(date) {
      const error = await load(() => cloud.setsOn(date), (r) => {
        cache.sets = [...cache.sets.filter((s) => s.performed_on !== date), ...r.sets]
      })
      const sets = view().sets.filter((s) => s.performed_on === date).sort((a, b) => a.created_at.localeCompare(b.created_at))
      return { sets, error: other(error) }
    },
    async history(code, { before, limit = 100 } = {}) {
      const error = await load(() => cloud.history(code, { before, limit }), (r) => merge(r.sets))
      const sets = view().sets
        .filter((s) => s.exercise_code === code && (!before || s.performed_on < before))
        .sort(bySession)
        .slice(0, limit)
      return { sets, error: other(error) }
    },
    async addSet(s) {
      const set = newSet(s)
      return { set, error: enqueue(`set:${set.id}`, { op: 'insert', set }) }
    },
    async updateSet(id, patch) {
      const set = view().sets.find((s) => s.id === id)
      return set ? enqueue(`set:${id}`, { op: 'update', set: { ...set, ...patch } }) : SET_GONE
    },
    async deleteSet(id) {
      const set = view().sets.find((s) => s.id === id)
      return set ? enqueue(`set:${id}`, { op: 'delete', set }) : null
    },
    async allSets() {
      const { sets, error } = await within(cloud.allSets(), { sets: [] as LoggedSet[], error: UNREACHABLE })
      if (error) {
        const all: Cache = { ...cache, sets: cache.sets ?? [] }
        outbox().forEach((e) => apply(all, e))
        return { sets: all.sets, error }
      }
      cache.sets = sets
      saveCache()
      const all: Cache = { ...cache, sets }
      outbox().forEach((e) => apply(all, e))
      return { sets: all.sets, error: null }
    },
    async loadEndedDates() {
      const error = await load(() => cloud.loadEndedDates(), (r) => { cache.ended = r.dates })
      return { dates: view().ended ?? [], error: other(error) }
    },
    endSession: async (date) => enqueue(`session:${date}`, { op: 'session', date }),
    async loadBodyWeights() {
      const error = await load(() => cloud.loadBodyWeights(), (r) => { cache.bodyWeights = r.rows })
      return { rows: sortBodyWeights(view().bodyWeights ?? []), error: other(error) }
    },
    saveBodyWeight: async (row) => {
      const weight_kg = normalizeBodyWeight(row.weight_kg)
      if (weight_kg == null) return 'Enter a weight between 20 and 400 kg.'
      return enqueue(`bodyWeight:${row.measured_on}`, { op: 'bodyWeight', row: { measured_on: row.measured_on, weight_kg } })
    },
    async foodOn(date) {
      const error = await load(() => cloud.foodOn(date), (r) => {
        cache.food = [...(cache.food ?? []).filter((f) => f.eaten_on !== date), ...r.entries]
      })
      const entries = (view().food ?? []).flatMap((row) => toFoodEntry(row as unknown as Record<string, unknown>) ?? [])
      return { entries: foodOn(entries, date), error: other(error) }
    },
    async allFood() {
      const { entries, error } = await cloud.allFood()
      if (error) return { entries, error }
      const all: Cache = { sets: [], food: entries }
      outbox().forEach((e) => apply(all, e))
      return { entries: (all.food ?? []).flatMap((row) => toFoodEntry(row as unknown as Record<string, unknown>) ?? []), error: null }
    },
    saveFood: async (entry) => enqueue(`food:${entry.id}`, { op: 'food', id: entry.id, entry }),
    deleteFood: async (id) => enqueue(`food:${id}`, { op: 'food', id, entry: null }),
    async loadCalorieGoal() {
      const error = await load(() => cloud.loadCalorieGoal(), (r) => { cache.calorieGoal = r.goal })
      return { goal: view().calorieGoal ?? null, error: other(error) }
    },
    saveCalorieGoal: async (goal) => enqueue('calorieGoal', { op: 'calorieGoal', goal }),
  }
}

const NONE: SyncState = { pending: 0, waiting: new Set(), connection: 'ok', refused: null, durable: true, epoch: 0 }
const noSubscribe = () => () => {}

/** Upload state of a store; always idle for the signed-out one. */
export const useSync = (store: WorkoutStore | null): SyncState =>
  useSyncExternalStore(store?.sync?.subscribe ?? noSubscribe, store?.sync?.state ?? (() => NONE))
