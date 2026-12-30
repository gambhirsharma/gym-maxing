import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_PLAN } from '../src/plan'
import { localStore } from '../src/log/store'

beforeEach(() => localStorage.clear())

describe('signed-out storage', () => {
  it('starts from the starter plan and keeps a logged set after reload-shaped reads', async () => {
    const loaded = await localStore.loadPlan()
    expect(loaded.plan?.mon.name).toBe(DEFAULT_PLAN.mon.name)

    const saved = structuredClone(DEFAULT_PLAN)
    saved.wed = { name: 'Rest', exercises: [] }
    expect(await localStore.savePlan(saved)).toBeNull()
    expect((await localStore.loadPlan()).plan?.wed.exercises).toEqual([])

    const added = await localStore.addSet({
      performed_on: '2026-12-26',
      exercise_code: 'A01',
      reps: 10,
      weight_kg: 40,
    })
    expect(added.error).toBeNull()
    expect(added.set?.load_type).toBe('stack')

    const day = await localStore.setsOn('2026-12-26')
    expect(day.sets).toHaveLength(1)
    expect(day.sets[0].weight_kg).toBe(40)

    expect(await localStore.endSession('2026-12-26')).toBeNull()
    expect((await localStore.loadEndedDates()).dates).toEqual(['2026-12-26'])

    expect(await localStore.saveBodyWeight({ measured_on: '2026-12-26', weight_kg: 81.2 })).toBeNull()
    expect((await localStore.loadBodyWeights()).rows[0]).toEqual({ measured_on: '2026-12-26', weight_kg: 81.2 })
  })
})
