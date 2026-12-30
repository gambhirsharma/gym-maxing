import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EXERCISES, EXERCISE_BY_CODE, computeActivation, regionsFor } from '../src/muscles'
import { DAYS, DEFAULT_PLAN } from '../src/plan'
import { EXTRA_TARGETS } from '../src/log/targets'
import { suggestionsFor } from '../src/log/DayExtras'

const LOAD_TYPES = new Set(['stack', 'plates_per_side', 'dumbbell_each', 'bodyweight', 'assisted'])
const GROUPS = new Set(['chest', 'back', 'shoulders', 'biceps', 'triceps', 'legs', 'core', 'cardio'])

describe('exercise catalog', () => {
  it('has unique codes, names, load types and mapped muscles', () => {
    const codes = EXERCISES.map((e) => e.code)
    expect(new Set(codes).size).toBe(codes.length)

    for (const ex of EXERCISES) {
      expect(ex.code).toMatch(/^[A-G]\d{2}$/)
      expect(ex.name_en.trim()).not.toBe('')
      expect(ex.name_it.trim()).not.toBe('')
      expect(GROUPS.has(ex.group)).toBe(true)
      expect(LOAD_TYPES.has(ex.load_type)).toBe(true)
      expect(ex.step_kg).toBeGreaterThan(0)
      expect(ex.primary.length).toBeGreaterThan(0)
      if (ex.load_type === 'plates_per_side') expect(ex.bar_kg).toBeGreaterThanOrEqual(0)
      for (const muscle of [...ex.primary, ...ex.secondary]) {
        expect(regionsFor(muscle), `${ex.code} uses unmapped muscle "${muscle}"`).not.toHaveLength(0)
      }
    }
  })

  it('keeps every planned, suggested and extra-target code in the catalog', () => {
    const planned = DAYS.flatMap((d) => DEFAULT_PLAN[d].exercises)
    for (const code of planned) expect(EXERCISE_BY_CODE.has(code), code).toBe(true)

    const extras = DAYS.flatMap((d) => suggestionsFor(DEFAULT_PLAN[d], DEFAULT_PLAN[d].exercises).map((s) => s.code))
    for (const code of extras) expect(EXERCISE_BY_CODE.has(code), code).toBe(true)

    for (const code of Object.keys(EXTRA_TARGETS)) expect(EXERCISE_BY_CODE.has(code), code).toBe(true)
  })

  it('lights primary muscles for a planned exercise and skips unknown codes', () => {
    const activation = computeActivation(['A01', 'ZZZ'])
    expect(activation.get('chestUpper')?.level).toBe(2)
    expect(activation.get('chestUpper')?.primaryIn).toContain('A01')
    expect(activation.get('frontDelt')?.secondaryIn).toContain('A01')
    expect(activation.size).toBeGreaterThan(0)
  })

  it('gives every exercise two or three setup tips', () => {
    for (const ex of EXERCISES) {
      expect(ex.setup_tips, `${ex.code} is missing setup_tips`).toBeDefined()
      expect(ex.setup_tips!.length, `${ex.code} needs 2+ setup tips`).toBeGreaterThanOrEqual(2)
      expect(ex.setup_tips!.length, `${ex.code} has more than 3 setup tips`).toBeLessThanOrEqual(3)
      for (const tip of ex.setup_tips!) {
        expect(tip.trim(), `${ex.code} has an empty setup tip`).not.toBe('')
      }
    }
  })

  it('gives every machine and cardio exercise a drawing that exists under public/', () => {
    for (const ex of EXERCISES) {
      if (ex.equipment !== 'machine' && ex.equipment !== 'cardio') continue
      expect(ex.image, `${ex.code} is missing an image`).toMatch(/^\/machines\/[a-z0-9-]+\.svg$/)
      const file = join('public', ex.image!.slice(1))
      expect(existsSync(file), `${ex.code} image ${ex.image} is missing at ${file}`).toBe(true)
    }
  })
})
