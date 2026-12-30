/** Profile fields used to suggest daily calorie and protein targets. */
export type TargetProfile = {
  sex?: string | null
  birth_year?: number | null
  height_cm?: number | null
  weight_kg?: number | null
  training_days?: number | null
  goal?: string | null
}

export type FoodTargets = {
  bmr: number
  tdee: number
  calories: number
  protein_g: number
}

export const PROTEIN_G_PER_KG = 1.8
export const PROTEIN_MIN_G = 40
export const PROTEIN_MAX_G = 250
export const CALORIE_MIN = 500
export const CALORIE_MAX = 10_000

const AGE_MIN = 14
const AGE_MAX = 100
const HEIGHT_MIN = 50
const HEIGHT_MAX = 260
const WEIGHT_MIN = 20
const WEIGHT_MAX = 400

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const finite = (raw: unknown): number | null => {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN
  return Number.isFinite(n) ? n : null
}

/** Age in whole years from a birth year, or null when it is missing or out of range. */
export function ageFromBirthYear(birthYear: unknown, year = new Date().getFullYear()): number | null {
  const born = finite(birthYear)
  if (born == null) return null
  const age = year - Math.round(born)
  return age >= AGE_MIN && age <= AGE_MAX ? age : null
}

/**
 * Mifflin-St Jeor basal metabolic rate.
 * Male +5, female −161; other or missing sex uses the midpoint (−78).
 */
export function mifflinStJeorBmr(input: {
  sex?: string | null
  age: number
  height_cm: number
  weight_kg: number
}): number {
  const base = 10 * input.weight_kg + 6.25 * input.height_cm - 5 * input.age
  if (input.sex === 'male') return base + 5
  if (input.sex === 'female') return base - 161
  return base - 78
}

/** Activity multiplier from weekly training days. Missing days count as sedentary. */
export function activityFactor(trainingDays: unknown): number {
  const days = finite(trainingDays)
  if (days == null || days <= 0) return 1.2
  if (days <= 2) return 1.375
  if (days <= 4) return 1.55
  if (days <= 6) return 1.725
  return 1.9
}

function goalFactor(goal: string | null | undefined) {
  if (goal === 'fat_loss') return 0.85
  if (goal === 'hypertrophy') return 1.1
  return 1
}

/** Daily protein in grams from body weight, or null when weight is missing. */
export function proteinTarget(weightKg: unknown): number | null {
  const kg = finite(weightKg)
  if (kg == null || kg < WEIGHT_MIN || kg > WEIGHT_MAX) return null
  return clamp(Math.round(kg * PROTEIN_G_PER_KG), PROTEIN_MIN_G, PROTEIN_MAX_G)
}

/**
 * Default calorie and protein targets from profile fields.
 * Returns null when height, weight or age is missing or unusable.
 */
export function defaultFoodTargets(profile: TargetProfile, year = new Date().getFullYear()): FoodTargets | null {
  const height = finite(profile.height_cm)
  const weight = finite(profile.weight_kg)
  const age = ageFromBirthYear(profile.birth_year, year)
  if (height == null || weight == null || age == null) return null
  if (height < HEIGHT_MIN || height > HEIGHT_MAX || weight < WEIGHT_MIN || weight > WEIGHT_MAX) return null
  const protein_g = proteinTarget(weight)
  if (protein_g == null) return null
  const bmr = Math.round(mifflinStJeorBmr({ sex: profile.sex, age, height_cm: height, weight_kg: weight }))
  const tdee = Math.round(bmr * activityFactor(profile.training_days))
  const calories = clamp(Math.round(tdee * goalFactor(profile.goal)), CALORIE_MIN, CALORIE_MAX)
  return { bmr, tdee, calories, protein_g }
}
