import { describe, expect, it } from 'vitest'
import {
  distanceKm, durationOf, estimateCalories, formatCardio, formatPace, isCardio, paceMinPerKm, summarizeCardio,
} from '../src/log/cardio'
import { summarizeSession, type LoggedSet } from '../src/log/load'
import { planProgress } from '../src/workout/progress'

const treadmill = { code: 'G01', group: 'cardio', equipment: 'cardio', load_type: 'bodyweight' as const, bar_kg: undefined }
const press = { code: 'A01', group: 'chest', equipment: 'machine', load_type: 'stack' as const, bar_kg: undefined }

const set = (partial: Partial<LoggedSet>): LoggedSet => ({
  id: '1', performed_on: '2026-12-29', exercise_code: 'G01', set_index: 1,
  reps: 0, weight_kg: 0, load_type: 'bodyweight', rpe: null, source: 'app', created_at: '1',
  ...partial,
})

describe('cardio metrics', () => {
  it('treats the treadmill as cardio and a press as strength', () => {
    expect(isCardio(treadmill)).toBe(true)
    expect(isCardio(press)).toBe(false)
  })

  it('reads minutes from duration, then from older reps-as-minutes rows', () => {
    expect(durationOf({ duration_min: 22.5, reps: 20 })).toBe(22.5)
    expect(durationOf({ duration_min: null, reps: 20 })).toBe(20)
  })

  it('derives pace and distance from time and speed', () => {
    expect(paceMinPerKm(8)).toBe(7.5)
    expect(formatPace(8)).toBe('7:30 /km')
    expect(distanceKm(20, 8)).toBe(2.67)
  })

  it('estimates calories from time, speed and body weight', () => {
    expect(estimateCalories(20, 8, 75)).toBeGreaterThan(100)
    expect(estimateCalories(0, 8, 75)).toBe(0)
  })

  it('summarises a treadmill block with time, speed and calories', () => {
    const line = formatCardio(set({ duration_min: 20, speed_kmh: 8, calories: 180 }))
    expect(line).toContain('20 min')
    expect(line).toContain('8 km/h')
    expect(line).toContain('180 kcal')
    expect(summarizeSession(treadmill, [set({ duration_min: 20, speed_kmh: 8, calories: 180 })])).toBe(line)
    expect(summarizeCardio([set({ reps: 15 })])).toBe('15 min')
  })

  it('counts a treadmill block with minutes toward plan progress', () => {
    const progress = planProgress(['G01'], [{ exercise_code: 'G01', reps: 0, duration_min: 20 }], { G01: { sets: 1, reps: 20 } })
    expect(progress.percent).toBe(100)
  })
})
