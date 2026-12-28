import { describe, expect, it } from 'vitest'
import {
  DAYS,
  DEFAULT_PLAN,
  addDays,
  dayIdOf,
  fromISODate,
  isISODate,
  normalizePlan,
  resolveDay,
  toISODate,
  weekStart,
} from '../src/plan'

describe('calendar dates', () => {
  it('round-trips local YYYY-MM-DD without time-zone shifts', () => {
    expect(toISODate(fromISODate('2026-12-27'))).toBe('2026-12-27')
    expect(dayIdOf('2026-12-27')).toBe('sun')
    expect(dayIdOf('2026-12-21')).toBe('mon')
    expect(weekStart('2026-12-27')).toBe('2026-12-21')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('rejects dates that do not exist', () => {
    expect(isISODate('2026-12-27')).toBe(true)
    expect(isISODate('2026-02-29')).toBe(false)
    expect(isISODate('2026-13-01')).toBe(false)
    expect(isISODate('26-12-27')).toBe(false)
    expect(isISODate(null)).toBe(false)
  })
})

describe('weekly plan', () => {
  it('fills missing days from the starter split and drops non-string exercises', () => {
    const plan = normalizePlan({
      mon: { name: 'Chest', exercises: ['A01', 12, 'A02'] },
      tue: { exercises: 'nope' },
    })
    expect(plan.mon).toEqual({ name: 'Chest', exercises: ['A01', 'A02'] })
    expect(plan.tue.exercises).toEqual(DEFAULT_PLAN.tue.exercises)
    expect(DAYS.every((d) => plan[d].name && Array.isArray(plan[d].exercises))).toBe(true)
    expect(normalizePlan(null)).toEqual(DEFAULT_PLAN)
  })

  it('lets a date override win over the weekly template', () => {
    const weekly = resolveDay(DEFAULT_PLAN, {}, '2026-12-25')
    expect(weekly.name).toBe('Upper')
    expect(weekly.overridden).toBe(false)

    const moved = resolveDay(
      DEFAULT_PLAN,
      { '2026-12-25': { date: '2026-12-25', name: 'Pull', exercises: [...DEFAULT_PLAN.tue.exercises] } },
      '2026-12-25',
    )
    expect(moved).toMatchObject({ name: 'Pull', overridden: true, exercises: DEFAULT_PLAN.tue.exercises })
  })
})
