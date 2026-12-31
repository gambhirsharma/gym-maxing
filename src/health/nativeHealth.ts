import { Capacitor } from '@capacitor/core'
import { Health, type HealthDataType } from '@capgo/capacitor-health'
import { normalizeBodyWeight } from '../log/bodyWeight'
import { mapHealthSamples } from './mapHealthSamples'
import type { HealthExportResult } from './parseHealthExport'

const READ: HealthDataType[] = ['weight', 'steps', 'restingHeartRate', 'sleep', 'workouts', 'calories', 'exerciseTime']
const WRITE: HealthDataType[] = ['weight', 'calories', 'exerciseTime']

export function healthNativeAvailable() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios'
}

async function ensureHealth() {
  if (!healthNativeAvailable()) throw new Error('Apple Health is available in the iPhone app.')
  const availability = await Health.isAvailable()
  if (!availability.available) throw new Error(availability.reason || 'Apple Health is not available on this device.')
  await Health.requestAuthorization({ read: READ, write: WRITE })
}

/** Read recent Health samples into the same shape as the export-file import. */
export async function readNativeHealth(days = 90): Promise<HealthExportResult> {
  await ensureHealth()
  const endDate = new Date().toISOString()
  const startDate = new Date(Date.now() - days * 86_400_000).toISOString()
  const [weights, steps, resting, sleep] = await Promise.all([
    Health.readSamples({ dataType: 'weight', startDate, endDate, limit: 200, ascending: true }),
    Health.readSamples({ dataType: 'steps', startDate, endDate, limit: 400, ascending: true }),
    Health.readSamples({ dataType: 'restingHeartRate', startDate, endDate, limit: 200, ascending: true }),
    Health.readSamples({ dataType: 'sleep', startDate, endDate, limit: 200, ascending: true }),
  ])
  return mapHealthSamples({
    weights: weights.samples,
    steps: steps.samples,
    resting: resting.samples,
    sleep: sleep.samples,
  })
}

export async function writeHealthWeight(kg: number, measuredOn: string) {
  if (!healthNativeAvailable()) return
  const weight = normalizeBodyWeight(kg)
  if (weight == null) return
  try {
    await ensureHealth()
    await Health.saveSample({
      dataType: 'weight',
      value: weight,
      startDate: `${measuredOn}T08:00:00`,
    })
  } catch {
    /* Health permission is optional */
  }
}

export async function writeFinishedWorkout(input: { minutes: number; calories: number; endedAt?: Date }) {
  if (!healthNativeAvailable()) return
  const end = input.endedAt ?? new Date()
  const start = new Date(end.getTime() - Math.max(1, input.minutes) * 60_000)
  try {
    await ensureHealth()
    if (input.minutes > 0) {
      await Health.saveSample({
        dataType: 'exerciseTime',
        value: Math.round(input.minutes),
        startDate: start.toISOString(),
        endDate: end.toISOString(),
      })
    }
    if (input.calories > 0) {
      await Health.saveSample({
        dataType: 'calories',
        value: Math.round(input.calories),
        startDate: start.toISOString(),
        endDate: end.toISOString(),
      })
    }
  } catch {
    /* Health permission is optional */
  }
}
