import { backend, friendlyError } from './backend'

export type Units = 'metric' | 'imperial'

/** One row of public.profiles (all fields the user can edit). Heights/weights are stored metric. */
export type Profile = {
  display_name: string | null
  home_gym: string | null
  goal: string | null
  experience: string | null
  training_days: number | null
  session_minutes: number | null
  sex: string | null
  birth_year: number | null
  height_cm: number | null
  weight_kg: number | null
  units: Units
}

export const EMPTY_PROFILE: Profile = {
  display_name: null, home_gym: null, goal: null, experience: null, training_days: null,
  session_minutes: null, sex: null, birth_year: null, height_cm: null, weight_kg: null, units: 'metric',
}

const COLUMNS = Object.keys(EMPTY_PROFILE).join(', ')

export const GOALS = [
  ['strength', 'Get stronger'],
  ['hypertrophy', 'Build muscle'],
  ['fat_loss', 'Lose fat'],
  ['endurance', 'Endurance'],
  ['general', 'General fitness'],
] as const

export const LEVELS = [
  ['beginner', 'Beginner', 'Under 1 year'],
  ['intermediate', 'Intermediate', '1–3 years'],
  ['advanced', 'Advanced', '3+ years'],
] as const

export const SEXES = [
  ['male', 'Male'],
  ['female', 'Female'],
  ['other', 'Other / prefer not to say'],
] as const

export async function loadProfile(userId: string) {
  const { data, error } = await backend().from('profiles').select(COLUMNS).eq('id', userId).maybeSingle()
  return { profile: data ? ({ ...EMPTY_PROFILE, ...(data as Partial<Profile>) } as Profile) : null, error: friendlyError(error) }
}

export async function saveProfile(userId: string, profile: Profile) {
  const { error } = await backend()
    .from('profiles')
    .upsert({ id: userId, ...profile, updated_at: new Date().toISOString() }, { onConflict: 'id' })
  return friendlyError(error)
}

export async function deleteProfile(userId: string) {
  const { error } = await backend().from('profiles').delete().eq('id', userId)
  return friendlyError(error)
}

// ---- Units: always stored metric, shown in the user's choice ----
const LB_PER_KG = 2.20462
const CM_PER_IN = 2.54
const round1 = (n: number) => Math.round(n * 10) / 10

export const toDisplayWeight = (kg: number | null, u: Units) => (kg == null ? null : u === 'metric' ? kg : round1(kg * LB_PER_KG))
export const fromDisplayWeight = (v: number | null, u: Units) => (v == null ? null : u === 'metric' ? v : round1(v / LB_PER_KG))
export const toDisplayHeight = (cm: number | null, u: Units) => (cm == null ? null : u === 'metric' ? cm : round1(cm / CM_PER_IN))
export const fromDisplayHeight = (v: number | null, u: Units) => (v == null ? null : u === 'metric' ? v : round1(v * CM_PER_IN))

/** Body-mass index from metric values, or null when either is missing. */
export function bmi(heightCm: number | null, weightKg: number | null) {
  if (!heightCm || !weightKg) return null
  return round1(weightKg / (heightCm / 100) ** 2)
}
