import type { Exercise } from '../muscles'
import type { LoggedSet } from './load'

export const CARDIO_TIME_MAX = 300
export const CARDIO_SPEED_MAX = 30
export const CARDIO_CALORIES_MAX = 5000
export const DEFAULT_SPEED_KMH = 8

/** Treadmill and other cardio: time, speed and calories, not reps and kg. */
export const isCardio = (ex: Pick<Exercise, 'group' | 'equipment' | 'code'>) =>
  ex.group === 'cardio' || ex.equipment === 'cardio' || ex.code.startsWith('G')

const round1 = (n: number) => Math.round(n * 10) / 10
const round2 = (n: number) => Math.round(n * 100) / 100

export const clampTime = (n: number) => Math.min(CARDIO_TIME_MAX, Math.max(0, round1(n)))
export const clampSpeed = (n: number) => Math.min(CARDIO_SPEED_MAX, Math.max(0, round1(n)))
export const clampCalories = (n: number) => Math.min(CARDIO_CALORIES_MAX, Math.max(0, Math.round(n)))

/** Minutes logged on a cardio block. Older rows stored minutes in `reps`. */
export function durationOf(set: Pick<LoggedSet, 'duration_min' | 'reps'>): number {
  if (set.duration_min != null && set.duration_min > 0) return set.duration_min
  return set.reps ?? 0
}

export function distanceKm(minutes: number, speedKmh: number): number {
  if (minutes <= 0 || speedKmh <= 0) return 0
  return round2(speedKmh * (minutes / 60))
}

/** Pace as min/km, or null when speed is missing. */
export function paceMinPerKm(speedKmh: number): number | null {
  if (speedKmh <= 0) return null
  return round2(60 / speedKmh)
}

export function formatPace(speedKmh: number): string | null {
  const pace = paceMinPerKm(speedKmh)
  if (pace == null) return null
  const minutes = Math.floor(pace)
  const seconds = Math.round((pace - minutes) * 60)
  const mm = seconds === 60 ? minutes + 1 : minutes
  const ss = seconds === 60 ? 0 : seconds
  return `${mm}:${String(ss).padStart(2, '0')} /km`
}

/**
 * Rough treadmill burn from ACSM walking/running VO2, used when the machine
 * calorie readout is missing. Incline is treated as 0.
 */
export function estimateCalories(minutes: number, speedKmh: number, weightKg: number): number {
  if (minutes <= 0 || speedKmh <= 0 || weightKg <= 0) return 0
  const metresPerMin = (speedKmh * 1000) / 60
  const vo2 = speedKmh < 6.5
    ? 0.1 * metresPerMin + 3.5
    : 0.2 * metresPerMin + 3.5
  const kcalPerMin = (vo2 * weightKg) / 200
  return clampCalories(kcalPerMin * minutes)
}

/** "20 min · 8.0 km/h · 6:00 /km · 2.67 km · 180 kcal" */
export function formatCardio(set: Pick<LoggedSet, 'duration_min' | 'reps' | 'speed_kmh' | 'calories'>): string {
  const minutes = durationOf(set)
  const parts = [`${minutes} min`]
  if (set.speed_kmh != null && set.speed_kmh > 0) {
    parts.push(`${round1(set.speed_kmh)} km/h`)
    const pace = formatPace(set.speed_kmh)
    if (pace) parts.push(pace)
    const km = distanceKm(minutes, set.speed_kmh)
    if (km > 0) parts.push(`${km} km`)
  }
  if (set.calories != null && set.calories > 0) parts.push(`${set.calories} kcal`)
  return parts.join(' · ')
}

export function summarizeCardio(sets: LoggedSet[]): string {
  return sets.map(formatCardio).join(' · ')
}

export function targetLabel(ex: Pick<Exercise, 'group' | 'equipment' | 'code'>, target: { sets: number; reps: number }): string {
  return isCardio(ex) ? `${target.reps} min` : `${target.sets} × ${target.reps}`
}
