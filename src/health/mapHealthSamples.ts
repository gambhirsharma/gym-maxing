import { asISODate, normalizeBodyWeight } from '../log/bodyWeight'
import type { HealthExportResult } from './parseHealthExport'

export type NativeHealthSample = {
  value: number
  startDate: string
  sleepState?: string
}

/** Calendar day in the device timezone. Health samples arrive as timestamps. */
export function healthDay(iso: string): string | null {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return asISODate(iso.slice(0, 10))
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function asleep(state: string | undefined) {
  return state !== 'awake' && state !== 'inBed'
}

export function mapHealthSamples(input: {
  weights: NativeHealthSample[]
  steps: NativeHealthSample[]
  resting: NativeHealthSample[]
  sleep: NativeHealthSample[]
}): HealthExportResult {
  const weightByDay = new Map<string, number>()
  for (const sample of input.weights) {
    const date = healthDay(sample.startDate)
    const kg = normalizeBodyWeight(sample.value)
    if (date && kg != null) weightByDay.set(date, kg)
  }
  const stepsByDay = new Map<string, number>()
  for (const sample of input.steps) {
    const date = healthDay(sample.startDate)
    if (!date) continue
    stepsByDay.set(date, (stepsByDay.get(date) ?? 0) + Math.round(sample.value))
  }
  const hrByDay = new Map<string, number>()
  for (const sample of input.resting) {
    const date = healthDay(sample.startDate)
    if (date && sample.value > 0) hrByDay.set(date, Math.round(sample.value))
  }
  const sleepByDay = new Map<string, number>()
  for (const sample of input.sleep) {
    const date = healthDay(sample.startDate)
    if (!date || sample.value <= 0 || !asleep(sample.sleepState)) continue
    sleepByDay.set(date, Math.round(((sleepByDay.get(date) ?? 0) + sample.value / 60) * 10) / 10)
  }
  return {
    weights: [...weightByDay].map(([date, kg]) => ({ date, kg })),
    steps: [...stepsByDay].map(([date, count]) => ({ date, count })),
    restingHr: [...hrByDay].map(([date, bpm]) => ({ date, bpm })),
    sleepHours: [...sleepByDay].map(([date, hours]) => ({ date, hours })),
    warnings: [],
  }
}
