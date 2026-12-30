import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_CODE, regionsFor } from '../src/muscles'
import {
  READY_PRIMARY_MIN,
  readinessFromHours,
  recoverHoursFor,
  recoveryAppearance,
  recoveryByRegion,
  recoveryColor,
  recoveryLevel,
} from '../src/recovery'

const TODAY = '2026-12-30'

const set = (performed_on: string, exercise_code: string) => ({ performed_on, exercise_code })

describe('recoveryByRegion', () => {
  it('marks every region fully ready when nothing is logged', () => {
    const recovery = recoveryByRegion([], TODAY)
    expect(recovery.size).toBe(24)
    for (const row of recovery.values()) {
      expect(row.readiness).toBe(100)
      expect(row.hoursSince).toBeNull()
      expect(row.lastTrained).toBeNull()
      expect(recoveryLevel(row.readiness)).toBe('ready')
    }
  })

  it('uses catalog lookup and regionsFor: chest press today drops chest to ~20', () => {
    const chest = EXERCISE_BY_CODE.get('A01')
    expect(chest).toBeTruthy()
    expect(chest!.primary.flatMap(regionsFor)).toEqual(expect.arrayContaining(['chestUpper', 'chestLower']))

    const recovery = recoveryByRegion([set(TODAY, 'A01')], TODAY)
    expect(recovery.get('chestUpper')?.hoursSince).toBe(0)
    expect(recovery.get('chestLower')?.hoursSince).toBe(0)
    expect(recovery.get('chestUpper')?.readiness).toBe(20)
    expect(recovery.get('chestLower')?.readiness).toBe(20)
    expect(recovery.get('chestUpper')?.lastRole).toBe('primary')
    expect(recoveryLevel(recovery.get('chestUpper')!.readiness)).toBe('fatigued')
  })

  it('counts secondary work as half: assisting muscles start nearer 60 than 20', () => {
    const recovery = recoveryByRegion([set(TODAY, 'A01')], TODAY)
    expect(EXERCISE_BY_CODE.get('A01')!.secondary.flatMap(regionsFor)).toEqual(
      expect.arrayContaining(['frontDelt', 'triceps']),
    )
    expect(recovery.get('frontDelt')?.lastRole).toBe('secondary')
    expect(recovery.get('triceps')?.lastRole).toBe('secondary')
    expect(recovery.get('frontDelt')?.readiness).toBe(60)
    expect(recovery.get('triceps')?.readiness).toBe(60)
    expect(recovery.get('frontDelt')!.readiness).toBeGreaterThan(recovery.get('chestUpper')!.readiness)
  })

  it('recovers small muscles faster than legs and back', () => {
    expect(recoverHoursFor('biceps')).toBe(48)
    expect(recoverHoursFor('quads')).toBe(72)
    expect(recoverHoursFor('lats')).toBe(72)

    const twoDaysAgo = '2026-12-28'
    const arms = recoveryByRegion([set(twoDaysAgo, 'D04')], TODAY)
    const legs = recoveryByRegion([set(twoDaysAgo, 'E04')], TODAY)
    const back = recoveryByRegion([set(twoDaysAgo, 'B02')], TODAY)

    expect(arms.get('biceps')?.hoursSince).toBe(48)
    expect(legs.get('quads')?.hoursSince).toBe(48)
    expect(back.get('lats')?.hoursSince).toBe(48)

    expect(arms.get('biceps')?.readiness).toBe(100)
    expect(legs.get('quads')!.readiness).toBeLessThan(arms.get('biceps')!.readiness)
    expect(back.get('lats')!.readiness).toBeLessThan(arms.get('biceps')!.readiness)
    expect(legs.get('quads')!.readiness).toBeLessThan(100)
    expect(back.get('lats')!.readiness).toBeLessThan(100)
  })

  it('climbs from ~20 toward 100 as hours pass, and ignores unknown or future codes', () => {
    expect(readinessFromHours(0, 'biceps', 'primary')).toBe(20)
    expect(readinessFromHours(24, 'biceps', 'primary')).toBe(60)
    expect(readinessFromHours(48, 'biceps', 'primary')).toBe(100)

    const recovery = recoveryByRegion(
      [set(TODAY, 'ZZZ'), set('2026-12-31', 'A01'), set('2026-12-29', 'D04')],
      TODAY,
    )
    expect(recovery.get('chestUpper')?.readiness).toBe(100)
    expect(recovery.get('biceps')?.hoursSince).toBe(24)
    expect(recovery.get('biceps')?.readiness).toBe(60)
  })

  it('keeps the more fatiguing of a primary and a later secondary hit', () => {
    const recovery = recoveryByRegion(
      [set('2026-12-29', 'D04'), set(TODAY, 'B02')],
      TODAY,
    )
    // D04 is biceps primary; B02 lists biceps as secondary.
    expect(EXERCISE_BY_CODE.get('D04')!.primary).toContain('biceps')
    expect(EXERCISE_BY_CODE.get('B02')!.secondary).toContain('biceps')
    expect(recovery.get('biceps')?.lastTrained).toBe(TODAY)
    expect(recovery.get('biceps')?.hoursSince).toBe(0)
    // Yesterday primary: 24h / 48h → 60. Today secondary: 60. Tie stays at 60.
    expect(recovery.get('biceps')?.readiness).toBe(60)
  })
})

describe('recovery color and level', () => {
  it('maps readiness under 40 to fatigued, then recovering, then ready', () => {
    expect(READY_PRIMARY_MIN).toBe(40)
    expect(recoveryLevel(20)).toBe('fatigued')
    expect(recoveryLevel(39)).toBe('fatigued')
    expect(recoveryLevel(40)).toBe('recovering')
    expect(recoveryLevel(84)).toBe('recovering')
    expect(recoveryLevel(85)).toBe('ready')
    expect(recoveryLevel(100)).toBe('ready')

    expect(recoveryColor(20)).toBe('#cf4a3f')
    expect(recoveryColor(60)).toBe('#de6b35')
    expect(recoveryColor(100)).toBe('#7d9a62')

    expect(recoveryAppearance(20)).toEqual({ level: 'fatigued', color: '#cf4a3f', label: 'Fatigued' })
    expect(recoveryAppearance(60)).toEqual({ level: 'recovering', color: '#de6b35', label: 'Recovering' })
    expect(recoveryAppearance(100)).toEqual({ level: 'ready', color: '#7d9a62', label: 'Ready' })
  })
})
