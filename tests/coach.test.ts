import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_CODE, EXERCISES, regionsFor } from '../src/muscles'
import { DEFAULT_PLAN } from '../src/plan'
import { COACH_DISCLAIMER, dailyCoach } from '../src/coach'
import { READY_PRIMARY_MIN, recoveryByRegion } from '../src/recovery'

const TODAY = '2026-12-30'

const logged = (
  performed_on: string,
  exercise_code: string,
  extra: { reps?: number; weight_kg?: number } = {},
) => ({ performed_on, exercise_code, ...extra })

function primaryRegions(code: string) {
  const ex = EXERCISE_BY_CODE.get(code)
  return ex ? [...new Set(ex.primary.flatMap(regionsFor))] : []
}

describe('dailyCoach on a planned day', () => {
  it('explains today’s plan and keeps catalog codes from that plan', () => {
    const recovery = recoveryByRegion([], TODAY)
    const advice = dailyCoach(DEFAULT_PLAN.mon, [], recovery, 'hypertrophy')

    expect(advice.title).toBe('Push')
    expect(advice.summary).toMatch(/Push/)
    expect(advice.disclaimer).toBe(COACH_DISCLAIMER)
    expect(advice.disclaimer.toLowerCase()).toMatch(/not medical advice/)
    expect(advice.exercises.map((e) => e.code)).toEqual(DEFAULT_PLAN.mon.exercises)
    for (const item of advice.exercises) {
      expect(EXERCISE_BY_CODE.has(item.code)).toBe(true)
      expect(item.suggestedSets).toBe(3)
      expect(item.suggestedReps).toBe(10)
      expect(item.reason.length).toBeGreaterThan(0)
      expect(item.suggestedWeightHint.length).toBeGreaterThan(0)
    }
    expect(advice.caution).toBeUndefined()
  })

  it('flags unrecovered primary muscles without dropping the planned work', () => {
    const sets = [logged(TODAY, 'A01', { reps: 10, weight_kg: 40 })]
    const recovery = recoveryByRegion(sets, TODAY)
    expect(recovery.get('chestUpper')!.readiness).toBeLessThan(READY_PRIMARY_MIN)

    const advice = dailyCoach(DEFAULT_PLAN.mon, sets, recovery)
    expect(advice.exercises.some((e) => e.code === 'A01' || e.code === 'A10')).toBe(true)
    expect(advice.caution).toBeTruthy()
    expect(advice.caution!.toLowerCase()).toMatch(/chest/)
    expect(advice.caution).toMatch(/40/)
  })

  it('uses the goal for sets and reps, and last-session weight in the hint', () => {
    const sets = [
      logged('2026-12-27', 'A01', { reps: 10, weight_kg: 40 }),
      logged('2026-12-27', 'A01', { reps: 10, weight_kg: 40 }),
      logged('2026-12-27', 'A01', { reps: 10, weight_kg: 40 }),
    ]
    const recovery = recoveryByRegion(sets, TODAY)
    const strength = dailyCoach({ name: 'Push', exercises: ['A01'] }, sets, recovery, 'strength')
    expect(strength.exercises[0].suggestedSets).toBe(4)
    expect(strength.exercises[0].suggestedReps).toBe(6)
    expect(strength.exercises[0].suggestedWeightHint).toMatch(/40 kg/)

    const hypertrophy = dailyCoach({ name: 'Push', exercises: ['A01'] }, sets, recovery, 'hypertrophy')
    expect(hypertrophy.exercises[0].suggestedReps).toBe(10)
    expect(hypertrophy.exercises[0].suggestedWeightHint).toMatch(/try 45 kg/)
  })

  it('skips unknown plan codes and still returns the disclaimer', () => {
    const advice = dailyCoach({ name: 'Odd', exercises: ['A01', 'ZZZ'] }, [], recoveryByRegion([], TODAY))
    expect(advice.exercises.map((e) => e.code)).toEqual(['A01'])
    expect(advice.disclaimer).toBe(COACH_DISCLAIMER)
  })
})

describe('dailyCoach on a rest day', () => {
  it('suggests recovered catalog groups and never invents codes', () => {
    const advice = dailyCoach(DEFAULT_PLAN.thu, [], recoveryByRegion([], TODAY), 'general')
    expect(advice.title).toBe('Rest day')
    expect(advice.exercises.length).toBeGreaterThan(0)
    expect(advice.exercises.length).toBeLessThanOrEqual(4)
    expect(advice.disclaimer.toLowerCase()).toMatch(/not medical advice/)

    const catalog = new Set(EXERCISES.map((e) => e.code))
    for (const item of advice.exercises) {
      expect(catalog.has(item.code)).toBe(true)
      expect(EXERCISE_BY_CODE.get(item.code)?.group).not.toBe('cardio')
    }
  })

  it('never recommends a muscle recovered under 40 as a primary mover', () => {
    const sets = [logged(TODAY, 'A01'), logged(TODAY, 'A02'), logged(TODAY, 'A10')]
    const recovery = recoveryByRegion(sets, TODAY)
    expect(recovery.get('chestUpper')!.readiness).toBeLessThan(READY_PRIMARY_MIN)

    const advice = dailyCoach({ name: 'Rest', exercises: [] }, sets, recovery)
    expect(advice.exercises.length).toBeGreaterThan(0)
    for (const item of advice.exercises) {
      for (const region of primaryRegions(item.code)) {
        expect(recovery.get(region)!.readiness).toBeGreaterThanOrEqual(READY_PRIMARY_MIN)
      }
      expect(item.code.startsWith('A')).toBe(false)
    }
  })

  it('asks for a full rest when every catalog primary is still fatigued', () => {
    const sets = EXERCISES.filter((e) => e.group !== 'cardio').map((e) => logged(TODAY, e.code))
    const recovery = recoveryByRegion(sets, TODAY)
    const advice = dailyCoach({ name: 'Rest', exercises: [] }, sets, recovery)
    expect(advice.exercises).toEqual([])
    expect(advice.caution).toMatch(/40/)
    expect(advice.disclaimer).toBe(COACH_DISCLAIMER)
  })
})
