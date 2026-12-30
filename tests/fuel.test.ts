import { describe, expect, it } from 'vitest'
import { DEFAULT_PLAN } from '../src/plan'
import { formatClock, shiftClock } from '../src/fuel/clock'
import {
  dateOverride, gymTimeOn, normalizeSchedule, scheduleFromPlan, withDateTime, withWeeklyTime, withoutDateTime,
} from '../src/fuel/schedule'
import { nextMeal, suggestFuel } from '../src/fuel/suggest'

describe('fuel schedule', () => {
  it('seeds evening times on training days from the weekly plan', () => {
    const s = scheduleFromPlan(DEFAULT_PLAN)
    expect(s.weekly.mon).toBe('18:30')
    expect(s.weekly.thu).toBeNull()
    expect(s.weekly.sun).toBeNull()
  })

  it('uses a date override without changing the weekday time', () => {
    const base = scheduleFromPlan(DEFAULT_PLAN)
    const moved = withDateTime(base, '2026-12-28', '17:00')
    expect(gymTimeOn(moved, '2026-12-28')).toBe('17:00')
    expect(moved.weekly.mon).toBe('18:30')
    expect(dateOverride(moved, '2026-12-28')).toBe(true)
    expect(gymTimeOn(withoutDateTime(moved, '2026-12-28'), '2026-12-28')).toBe('18:30')
  })

  it('can skip gym on one date or add a rest-day session', () => {
    const base = scheduleFromPlan(DEFAULT_PLAN)
    expect(gymTimeOn(withDateTime(base, '2026-12-28', null), '2026-12-28')).toBeNull()
    expect(gymTimeOn(withDateTime(base, '2026-12-31', '10:00'), '2026-12-31')).toBe('10:00')
    expect(gymTimeOn(base, '2026-12-31')).toBeNull()
  })

  it('drops invalid stored times', () => {
    const s = normalizeSchedule({ weekly: { mon: '25:00', tue: '07:05' }, dates: { 'nope': '18:00', '2026-12-28': '9:00' } })
    expect(s.weekly.mon).toBeNull()
    expect(s.weekly.tue).toBe('07:05')
    expect(s.dates['2026-12-28']).toBeUndefined()
  })
})

describe('clock shift', () => {
  it('moves a meal onto the previous evening when the gym is after midnight', () => {
    expect(shiftClock('2026-12-28', '01:00', -180)).toMatchObject({ date: '2026-12-27', clock: '22:00' })
  })

  it('formats a clock for the locale', () => {
    expect(formatClock('18:30').length).toBeGreaterThan(0)
  })
})

describe('pre-gym meals', () => {
  const now = new Date(2026, 11, 28, 12, 0, 0)

  it('places a main meal and a top-up before an evening session', () => {
    const plan = suggestFuel({
      date: '2026-12-28', gymClock: '18:30', today: '2026-12-28', now,
      weightKg: 80, sessionMinutes: 60, goal: 'hypertrophy',
    })
    expect(plan.rest).toBe(false)
    expect(plan.meals.map((m) => m.clock)).toEqual(['15:30', '17:30'])
    expect(plan.meals[0].carbs_g).toBe(80)
    expect(plan.meals[0].protein_g).toBe(28)
    expect(nextMeal(plan)?.clock).toBe('15:30')
  })

  it('keeps morning meals from landing in the middle of the night', () => {
    const plan = suggestFuel({
      date: '2026-12-28', gymClock: '07:00', today: '2026-12-28', now: new Date(2026, 11, 28, 5, 0, 0),
      weightKg: 70, sessionMinutes: 45, goal: null,
    })
    expect(plan.meals.map((m) => m.clock)).toEqual(['05:30', '06:35'])
    expect(plan.meals.every((m) => m.clock >= '05:00')).toBe(true)
  })

  it('moves meals when that date’s gym time changes', () => {
    const usual = suggestFuel({
      date: '2026-12-28', gymClock: '18:30', today: '2026-12-27', now,
      weightKg: 75, sessionMinutes: 60, goal: null,
    })
    const moved = suggestFuel({
      date: '2026-12-28', gymClock: '17:00', today: '2026-12-27', now,
      weightKg: 75, sessionMinutes: 60, goal: null,
    })
    expect(usual.meals[0].clock).toBe('15:30')
    expect(moved.meals[0].clock).toBe('14:00')
  })

  it('suggests eating now when today’s planned meals are already past', () => {
    const plan = suggestFuel({
      date: '2026-12-28', gymClock: '18:30', today: '2026-12-28', now: new Date(2026, 11, 28, 18, 0, 0),
      weightKg: 75, sessionMinutes: 60, goal: null,
    })
    expect(plan.meals.some((m) => m.kind === 'now')).toBe(true)
    expect(plan.headline).toBe('Eat now')
  })

  it('scales fat-loss carbs down and rest days to no meals', () => {
    const cut = suggestFuel({
      date: '2026-12-29', gymClock: '18:30', today: '2026-12-28', now,
      weightKg: 80, sessionMinutes: 60, goal: 'fat_loss',
    })
    expect(cut.meals[0].carbs_g).toBe(64)
    expect(suggestFuel({
      date: '2026-12-31', gymClock: null, today: '2026-12-28', now,
      weightKg: 80, sessionMinutes: 60, goal: null,
    }).meals).toEqual([])
  })

  it('updates weekday times independently', () => {
    const s = withWeeklyTime(scheduleFromPlan(DEFAULT_PLAN), 'mon', '07:00')
    expect(gymTimeOn(s, '2026-12-28')).toBe('07:00')
    expect(gymTimeOn(s, '2026-12-29')).toBe('18:30')
  })
})
