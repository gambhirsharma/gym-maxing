export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type DayId = (typeof DAYS)[number]

export const DAY_LABEL: Record<DayId, string> = {
  mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun',
}

export type DayPlan = { name: string; exercises: string[] }
export type WeekPlan = Record<DayId, DayPlan>

/** A change to the weekly plan on one date: a moved or extra session, or a skipped day (no exercises). */
export type PlanOverride = { date: string; name: string; exercises: string[] }
/** Overrides keyed by date (`YYYY-MM-DD`). */
export type Overrides = Record<string, PlanOverride>

/** Starter split built only from equipment at your gym. Edit freely in the app. */
export const DEFAULT_PLAN: WeekPlan = {
  mon: { name: 'Push', exercises: ['A10', 'A06', 'A02', 'C02', 'C11', 'D11', 'D18'] },
  tue: { name: 'Pull', exercises: ['B02', 'B01', 'B12', 'C01', 'D04', 'D06'] },
  wed: { name: 'Legs', exercises: ['E08', 'E04', 'E05', 'E16', 'F17'] },
  thu: { name: 'Rest', exercises: [] },
  fri: { name: 'Upper', exercises: ['A01', 'B23', 'A21', 'B14', 'C03', 'D05', 'D21'] },
  sat: { name: 'Lower + Core', exercises: ['E14', 'E01', 'E05', 'E17', 'F12', 'F20'] },
  sun: { name: 'Rest', exercises: [] },
}

/** Friday 25 Dec 2026 is a pull day instead of the weekly Upper session. */
export const PULL_TODAY = '2026-12-25'
export const PULL_TODAY_SEED = 'gymx.seed.pull-2026-12-25'

export function pullTodayOverride(): PlanOverride {
  return { date: PULL_TODAY, name: 'Pull', exercises: [...DEFAULT_PLAN.tue.exercises] }
}

/** Fills any missing day from the starter plan, so older or partial data still has seven days. */
export function normalizePlan(raw: unknown): WeekPlan {
  const out = structuredClone(DEFAULT_PLAN)
  if (raw && typeof raw === 'object') {
    for (const d of DAYS) {
      const v = (raw as Record<string, unknown>)[d] as Partial<DayPlan> | undefined
      if (v && typeof v === 'object') {
        out[d] = {
          name: typeof v.name === 'string' ? v.name : out[d].name,
          exercises: Array.isArray(v.exercises) ? v.exercises.filter((c): c is string => typeof c === 'string') : out[d].exercises,
        }
      }
    }
  }
  return out
}

// ---------- Dates ----------
// Dates are local calendar days as `YYYY-MM-DD` strings: what the user sees, with no time zone shifts.

const pad = (n: number) => String(n).padStart(2, '0')

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Parses `YYYY-MM-DD` as local midnight. */
export function fromISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function todayISO(): string {
  return toISODate(new Date())
}

export function addDays(date: string, n: number): string {
  const d = fromISODate(date)
  d.setDate(d.getDate() + n)
  return toISODate(d)
}

export function dayIdOf(date: string): DayId {
  // JS: 0 = Sunday
  return DAYS[(fromISODate(date).getDay() + 6) % 7]
}

/** The Monday of the week that contains `date`. */
export function weekStart(date: string): string {
  return addDays(date, -DAYS.indexOf(dayIdOf(date)))
}

export function isISODate(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toISODate(fromISODate(s)) === s
}

/** Kept for callers that only need the weekday. */
export function todayId(): DayId {
  return dayIdOf(todayISO())
}

/** What is planned on a date: that date's override first, then the weekly template. */
export function resolveDay(plan: WeekPlan, overrides: Overrides, date: string): DayPlan & { overridden: boolean } {
  const o = overrides[date]
  if (o) return { name: o.name, exercises: o.exercises, overridden: true }
  return { ...plan[dayIdOf(date)], overridden: false }
}
