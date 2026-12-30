import { describe, expect, it } from 'vitest'
import {
  activityFactor, ageFromBirthYear, defaultFoodTargets, mifflinStJeorBmr, proteinTarget,
} from '../src/food/targets'

const male = {
  sex: 'male', birth_year: 1996, height_cm: 180, weight_kg: 80, training_days: 4, goal: 'general',
}

describe('food targets', () => {
  it('computes Mifflin-St Jeor BMR from sex, age, height and weight', () => {
    expect(mifflinStJeorBmr({ sex: 'male', age: 30, height_cm: 180, weight_kg: 80 })).toBe(1780)
    expect(mifflinStJeorBmr({ sex: 'female', age: 30, height_cm: 180, weight_kg: 80 })).toBe(1614)
    expect(mifflinStJeorBmr({ sex: 'other', age: 30, height_cm: 180, weight_kg: 80 })).toBe(1697)
  })

  it('maps training days to an activity factor', () => {
    expect(activityFactor(0)).toBe(1.2)
    expect(activityFactor(2)).toBe(1.375)
    expect(activityFactor(4)).toBe(1.55)
    expect(activityFactor(6)).toBe(1.725)
    expect(activityFactor(7)).toBe(1.9)
    expect(activityFactor(null)).toBe(1.2)
  })

  it('returns null when height, weight or age is missing', () => {
    expect(defaultFoodTargets({ ...male, height_cm: null }, 2026)).toBeNull()
    expect(defaultFoodTargets({ ...male, weight_kg: null }, 2026)).toBeNull()
    expect(defaultFoodTargets({ ...male, birth_year: null }, 2026)).toBeNull()
    expect(ageFromBirthYear(1996, 2026)).toBe(30)
    expect(ageFromBirthYear(2020, 2026)).toBeNull()
  })

  it('adjusts calories for the goal and sets protein from weight', () => {
    const general = defaultFoodTargets(male, 2026)
    expect(general).toEqual({ bmr: 1780, tdee: 2759, calories: 2759, protein_g: 144 })
    expect(defaultFoodTargets({ ...male, goal: 'fat_loss' }, 2026)?.calories).toBe(Math.round(2759 * 0.85))
    expect(defaultFoodTargets({ ...male, goal: 'hypertrophy' }, 2026)?.calories).toBe(Math.round(2759 * 1.1))
    expect(proteinTarget(80)).toBe(144)
    expect(proteinTarget(20)).toBe(40)
    expect(proteinTarget(200)).toBe(250)
    expect(proteinTarget(null)).toBeNull()
  })
})
