import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseHealthExport } from '../src/health/parseHealthExport'

const fixture = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures/health-sample.xml'), 'utf8')

describe('parseHealthExport', () => {
  it('reads body mass stored in kg', () => {
    const result = parseHealthExport(fixture)
    expect(result.weights).toContainEqual({ date: '2026-12-18', kg: 78.4 })
  })

  it('converts body mass from lb to kg', () => {
    const result = parseHealthExport(fixture)
    const row = result.weights.find((w) => w.date === '2026-12-19')
    expect(row).toBeDefined()
    expect(row!.kg).toBeCloseTo(176.4 * 0.45359237, 2)
    expect(result.warnings.some((w) => /lb to kg/i.test(w))).toBe(true)
  })

  it('returns empty arrays for an empty file', () => {
    const result = parseHealthExport('')
    expect(result.weights).toEqual([])
    expect(result.restingHr).toEqual([])
    expect(result.steps).toEqual([])
    expect(result.sleepHours).toEqual([])
    expect(result.warnings.length).toBeGreaterThan(0)
  })

  it('extracts resting heart rate, daily steps and sleep, and ignores unknown types', () => {
    const result = parseHealthExport(fixture)
    expect(result.restingHr).toEqual([{ date: '2026-12-19', bpm: 54 }])
    expect(result.steps).toEqual([{ date: '2026-12-19', count: 2000 }])
    expect(result.sleepHours).toEqual([{ date: '2026-12-19', hours: 8 }])
    expect(result.weights.some((w) => w.kg === 999)).toBe(false)
  })

  it('skips weigh-ins outside the 20–400 kg range the app can save', () => {
    const xml = `<?xml version="1.0"?>
<HealthData>
  <Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" value="12" startDate="2026-12-20 08:00:00 +0100"/>
  <Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" value="80.2" startDate="2026-12-21 08:00:00 +0100"/>
</HealthData>`
    const result = parseHealthExport(xml)
    expect(result.weights).toEqual([{ date: '2026-12-21', kg: 80.2 }])
  })

  it('drops records older than 90 days from the newest date in the file', () => {
    const result = parseHealthExport(fixture)
    expect(result.weights.map((w) => w.date)).toEqual(['2026-12-18', '2026-12-19'])
    expect(result.warnings.some((w) => /90 days/.test(w))).toBe(true)
  })
})
