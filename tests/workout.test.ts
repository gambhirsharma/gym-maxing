import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_CODE } from '../src/muscles'
import {
  effectiveLoad,
  formatLoad,
  nextSetDefaults,
  pickerRange,
  snapToStep,
  summarizeSession,
  type LoggedSet,
} from '../src/log/load'
import { normalizeTargets, targetFor } from '../src/log/targets'
import { planProgress } from '../src/workout/progress'
import { latestBodyWeight, normalizeBodyWeight, toBodyWeight, upsertBodyWeight } from '../src/log/bodyWeight'
import { setsToCsv } from '../src/log/export'
import { searchCatalog } from '../server/tools'

const set = (partial: Partial<LoggedSet> & Pick<LoggedSet, 'exercise_code' | 'set_index' | 'reps' | 'weight_kg'>): LoggedSet => ({
  id: `${partial.exercise_code}-${partial.set_index}`,
  performed_on: '2026-12-26',
  load_type: 'stack',
  rpe: null,
  source: 'app',
  created_at: '2026-12-26T10:00:00.000Z',
  ...partial,
})

describe('weight math', () => {
  it('counts stack, plates, dumbbells, bodyweight and assistance the way each machine works', () => {
    expect(effectiveLoad({ load_type: 'stack' }, 40)).toBe(40)
    expect(effectiveLoad({ load_type: 'plates_per_side', bar_kg: 20 }, 20)).toBe(60)
    expect(effectiveLoad({ load_type: 'dumbbell_each' }, 16)).toBe(32)
    expect(effectiveLoad({ load_type: 'bodyweight' }, 0)).toBe(0)
    expect(effectiveLoad({ load_type: 'assisted' }, 25)).toBe(-25)
    expect(formatLoad({ load_type: 'plates_per_side', bar_kg: 20 }, 20)).toBe('20 kg/side (60 kg)')
    expect(formatLoad({ load_type: 'bodyweight' }, 0)).toBe('Bodyweight')
  })

  it('builds the 30 kg chip row from 20 to 50 and suggests a heavier set after hitting the target', () => {
    expect(snapToStep(31, 2.5)).toBe(30)
    expect(pickerRange({ step_kg: 2.5, min_kg: 5, max_kg: 80 }, 30)).toEqual([
      20, 22.5, 25, 27.5, 30, 32.5, 35, 37.5, 40, 42.5, 45, 47.5, 50,
    ])

    const last = [
      set({ exercise_code: 'A01', set_index: 1, reps: 10, weight_kg: 40 }),
      set({ exercise_code: 'A01', set_index: 2, reps: 10, weight_kg: 40 }),
      set({ exercise_code: 'A01', set_index: 3, reps: 10, weight_kg: 40 }),
    ]
    expect(nextSetDefaults({ load_type: 'stack', step_kg: 5 }, last)).toEqual({ weight: 40, reps: 10, suggested: 45 })
    expect(nextSetDefaults({ load_type: 'assisted', step_kg: 5 }, last.map((s) => ({ ...s, weight_kg: 25 })))).toEqual({
      weight: 25,
      reps: 10,
      suggested: 20,
    })
    expect(nextSetDefaults({ load_type: 'bodyweight', step_kg: 2.5 }, last.map((s) => ({ ...s, weight_kg: 0 })))).toEqual({
      weight: 0,
      reps: 10,
      suggested: null,
    })
    expect(summarizeSession({ code: 'A01', group: 'chest', equipment: 'machine', load_type: 'stack' }, last)).toBe('3 × 10 @ 40 kg')
  })
})

describe('session progress and targets', () => {
  it('counts a machine done only when its own sets are finished', () => {
    const progress = planProgress(
      ['A01', 'B01'],
      [
        { exercise_code: 'A01', reps: 10 },
        { exercise_code: 'A01', reps: 10 },
        { exercise_code: 'A01', reps: 10 },
        { exercise_code: 'A01', reps: 10 },
        { exercise_code: 'B01', reps: 0 },
      ],
      {},
    )
    expect(progress.doneSets).toBe(3)
    expect(progress.totalSets).toBe(6)
    expect(progress.doneExercises).toBe(1)
    expect(progress.percent).toBe(50)
    expect(targetFor({}, 'G01')).toEqual({ sets: 1, reps: 20 })
    expect(normalizeTargets({ A01: { sets: 4, reps: 8 }, bad: { sets: 'nope', reps: 8 } })).toEqual({ A01: { sets: 4, reps: 8 } })
  })
})

describe('body weight and export', () => {
  it('keeps a valid measurement and one row per date', () => {
    expect(normalizeBodyWeight('82.46')).toBe(82.5)
    expect(normalizeBodyWeight(10)).toBeNull()
    expect(toBodyWeight({ measured_on: '2026-12-26T08:00:00Z', weight_kg: '80' })).toEqual({
      measured_on: '2026-12-26',
      weight_kg: 80,
    })
    const rows = upsertBodyWeight([{ measured_on: '2026-12-25', weight_kg: 81 }], { measured_on: '2026-12-25', weight_kg: 80.5 })
    expect(latestBodyWeight(rows)).toEqual({ measured_on: '2026-12-25', weight_kg: 80.5 })
  })

  it('writes a quoted CSV row with the effective load', () => {
    const chest = EXERCISE_BY_CODE.get('A01')!
    const csv = setsToCsv([
      set({
        exercise_code: 'A01',
        set_index: 1,
        reps: 10,
        weight_kg: 40,
        load_type: chest.load_type,
      }),
    ])
    expect(csv.split('\r\n')[0]).toContain('effective_load_kg')
    expect(csv).toContain('A01,Vertical Chest Press,1,10,40,stack,40')
  })
})

describe('catalog search used by the AI assistant', () => {
  it('finds an exercise by code and by a common name', () => {
    expect(searchCatalog('A01')[0]?.code).toBe('A01')
    expect(searchCatalog('lat pulldown').some((hit) => hit.code === 'B02')).toBe(true)
    expect(searchCatalog('G01')[0]?.code).toBe('G01')
  })
})
