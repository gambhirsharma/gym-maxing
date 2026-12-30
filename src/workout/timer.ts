/** Workout clock and rest countdown. Times are stored as timestamps so a reload or locked phone does not skew them. */

export const REST_LENGTHS = [60, 90, 120, 180] as const
export type RestLength = (typeof REST_LENGTHS)[number]
export const DEFAULT_REST: RestLength = 90

export type TimerState = {
  date: string
  startedAt: number | null
  endedAt: number | null
  restUntil: number | null
  restLength: RestLength
}

const KEY = 'gymmaxing.workoutTimer'

export const emptyTimer = (date: string, restLength: RestLength = DEFAULT_REST): TimerState => ({
  date,
  startedAt: null,
  endedAt: null,
  restUntil: null,
  restLength,
})

export function isRestLength(n: unknown): n is RestLength {
  return REST_LENGTHS.includes(n as RestLength)
}

export function nextRestLength(current: RestLength): RestLength {
  const i = REST_LENGTHS.indexOf(current)
  return REST_LENGTHS[(i + 1) % REST_LENGTHS.length]
}

export function normalizeTimer(raw: unknown, today: string): TimerState {
  const fallback = emptyTimer(today)
  if (!raw || typeof raw !== 'object') return fallback
  const row = raw as Record<string, unknown>
  if (row.date !== today) return { ...fallback, restLength: isRestLength(row.restLength) ? row.restLength : DEFAULT_REST }
  return {
    date: today,
    startedAt: typeof row.startedAt === 'number' ? row.startedAt : null,
    endedAt: typeof row.endedAt === 'number' ? row.endedAt : null,
    restUntil: typeof row.restUntil === 'number' ? row.restUntil : null,
    restLength: isRestLength(row.restLength) ? row.restLength : DEFAULT_REST,
  }
}

export function loadTimer(today: string, storage: Pick<Storage, 'getItem'> = localStorage): TimerState {
  try {
    const raw = storage.getItem(KEY)
    return normalizeTimer(raw ? JSON.parse(raw) : null, today)
  } catch {
    return emptyTimer(today)
  }
}

export function saveTimer(state: TimerState, storage: Pick<Storage, 'setItem'> = localStorage) {
  storage.setItem(KEY, JSON.stringify(state))
}

export function startClock(state: TimerState, now: number): TimerState {
  if (state.startedAt != null && state.endedAt == null) return state
  return { ...state, startedAt: now, endedAt: null }
}

export function finishClock(state: TimerState, now: number): TimerState {
  if (state.startedAt == null) return { ...state, startedAt: now, endedAt: now, restUntil: null }
  return { ...state, endedAt: now, restUntil: null }
}

export function resetClock(state: TimerState): TimerState {
  return { ...state, startedAt: null, endedAt: null, restUntil: null }
}

export function startRest(state: TimerState, now: number): TimerState {
  // A finished clock stays finished. Rest after Finish should not start a new session.
  const started = state.endedAt == null ? startClock(state, now) : state
  return { ...started, restUntil: now + started.restLength * 1000 }
}

export function addRest(state: TimerState, now: number, extraSec = 15): TimerState {
  const base = state.restUntil != null && state.restUntil > now ? state.restUntil : now
  return { ...state, restUntil: base + extraSec * 1000 }
}

export function skipRest(state: TimerState): TimerState {
  return { ...state, restUntil: null }
}

export function setRestLength(state: TimerState, restLength: RestLength): TimerState {
  return { ...state, restLength }
}

export function elapsedMs(state: TimerState, now: number): number {
  if (state.startedAt == null) return 0
  return Math.max(0, (state.endedAt ?? now) - state.startedAt)
}

export function restLeftMs(state: TimerState, now: number): number {
  if (state.restUntil == null) return 0
  return Math.max(0, state.restUntil - now)
}

export function restOver(state: TimerState, now: number): boolean {
  return state.restUntil != null && state.restUntil <= now
}

export function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

export function formatRest(ms: number): string {
  const total = Math.ceil(ms / 1000)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}
