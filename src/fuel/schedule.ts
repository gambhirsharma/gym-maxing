import { DAYS, dayIdOf, isISODate, type DayId, type WeekPlan } from '../plan'
import { isClock, type Clock } from './clock'

export const FUEL_KEY = 'gymx.fuel.v1'
export const DEFAULT_GYM_TIME: Clock = '18:30'

/** Usual gym start on each weekday. `null` means that weekday has no gym unless a date override says otherwise. */
export type WeeklyTimes = Record<DayId, Clock | null>

/**
 * Gym times. Weekly times are the usual schedule.
 * A date key overrides that one day: a clock is the new start, `null` means no gym that day.
 */
export type FuelSchedule = {
  weekly: WeeklyTimes
  dates: Record<string, Clock | null>
}

export const emptyWeekly = (): WeeklyTimes =>
  Object.fromEntries(DAYS.map((d) => [d, null])) as WeeklyTimes

export const emptySchedule = (): FuelSchedule => ({ weekly: emptyWeekly(), dates: {} })

export function normalizeSchedule(raw: unknown): FuelSchedule {
  const out = emptySchedule()
  if (!raw || typeof raw !== 'object') return out
  const weekly = (raw as { weekly?: unknown }).weekly
  if (weekly && typeof weekly === 'object') {
    for (const d of DAYS) {
      const v = (weekly as Record<string, unknown>)[d]
      out.weekly[d] = v === null ? null : isClock(v) ? v : null
    }
  }
  const dates = (raw as { dates?: unknown }).dates
  if (dates && typeof dates === 'object') {
    for (const [date, v] of Object.entries(dates as Record<string, unknown>)) {
      if (!isISODate(date)) continue
      if (v === null) out.dates[date] = null
      else if (isClock(v)) out.dates[date] = v
    }
  }
  return out
}

/** Training days from the weekly plan get an evening start; rest days stay empty. */
export function scheduleFromPlan(plan: WeekPlan, time: Clock = DEFAULT_GYM_TIME): FuelSchedule {
  const weekly = emptyWeekly()
  for (const d of DAYS) weekly[d] = plan[d].exercises.length > 0 ? time : null
  return { weekly, dates: {} }
}

export function loadFuelSchedule(): { schedule: FuelSchedule; saved: boolean } {
  try {
    const raw = localStorage.getItem(FUEL_KEY)
    if (!raw) return { schedule: emptySchedule(), saved: false }
    return { schedule: normalizeSchedule(JSON.parse(raw)), saved: true }
  } catch {
    return { schedule: emptySchedule(), saved: false }
  }
}

export function saveFuelSchedule(schedule: FuelSchedule): string | null {
  try {
    localStorage.setItem(FUEL_KEY, JSON.stringify(normalizeSchedule(schedule)))
    return null
  } catch {
    return 'Couldn’t save gym times in this browser (storage is full or blocked).'
  }
}

/** Gym start on a date: that date’s override first, then the weekday’s usual time. */
export function gymTimeOn(schedule: FuelSchedule, date: string): Clock | null {
  if (Object.prototype.hasOwnProperty.call(schedule.dates, date)) return schedule.dates[date]
  return schedule.weekly[dayIdOf(date)]
}

export function dateOverride(schedule: FuelSchedule, date: string): boolean {
  return Object.prototype.hasOwnProperty.call(schedule.dates, date)
}

export function withWeeklyTime(schedule: FuelSchedule, day: DayId, time: Clock | null): FuelSchedule {
  return { ...schedule, weekly: { ...schedule.weekly, [day]: time } }
}

export function withDateTime(schedule: FuelSchedule, date: string, time: Clock | null): FuelSchedule {
  return { ...schedule, dates: { ...schedule.dates, [date]: time } }
}

export function withoutDateTime(schedule: FuelSchedule, date: string): FuelSchedule {
  const dates = { ...schedule.dates }
  delete dates[date]
  return { ...schedule, dates }
}
