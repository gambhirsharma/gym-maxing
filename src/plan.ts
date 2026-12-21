export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type DayId = (typeof DAYS)[number]

export const DAY_LABEL: Record<DayId, string> = {
  mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun',
}

export type DayPlan = { name: string; exercises: string[] }
export type WeekPlan = Record<DayId, DayPlan>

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

const KEY = 'gymx.plan.v1'

export function loadPlan(): WeekPlan {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...DEFAULT_PLAN, ...JSON.parse(raw) }
  } catch {
    /* ignore corrupt storage */
  }
  return structuredClone(DEFAULT_PLAN)
}

export function savePlan(plan: WeekPlan) {
  localStorage.setItem(KEY, JSON.stringify(plan))
}

export function todayId(): DayId {
  // JS: 0 = Sunday
  return DAYS[(new Date().getDay() + 6) % 7]
}
