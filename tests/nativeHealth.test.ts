import { describe, expect, it } from 'vitest'
import { mapHealthSamples } from '../src/health/mapHealthSamples'

describe('mapHealthSamples', () => {
  it('keeps the latest weigh-in of each day and sums steps and sleep', () => {
    const result = mapHealthSamples({
      weights: [
        { value: 80.2, startDate: '2026-12-29T07:10:00' },
        { value: 80.8, startDate: '2026-12-29T21:00:00' },
        { value: 81.1, startDate: '2026-12-30T07:00:00' },
      ],
      steps: [
        { value: 1200, startDate: '2026-12-30T09:00:00' },
        { value: 800, startDate: '2026-12-30T18:00:00' },
      ],
      resting: [{ value: 58.4, startDate: '2026-12-30T06:00:00' }],
      sleep: [
        { value: 30, startDate: '2026-12-30T01:00:00', sleepState: 'inBed' },
        { value: 240, startDate: '2026-12-30T01:30:00', sleepState: 'asleep' },
        { value: 90, startDate: '2026-12-30T05:30:00', sleepState: 'deep' },
      ],
    })
    expect(result.weights).toEqual([
      { date: '2026-12-29', kg: 80.8 },
      { date: '2026-12-30', kg: 81.1 },
    ])
    expect(result.steps).toEqual([{ date: '2026-12-30', count: 2000 }])
    expect(result.restingHr).toEqual([{ date: '2026-12-30', bpm: 58 }])
    expect(result.sleepHours).toEqual([{ date: '2026-12-30', hours: 5.5 }])
  })

  it('drops weights outside the body-weight range', () => {
    const result = mapHealthSamples({
      weights: [{ value: 12, startDate: '2026-12-30T07:00:00' }],
      steps: [],
      resting: [],
      sleep: [],
    })
    expect(result.weights).toEqual([])
  })
})
