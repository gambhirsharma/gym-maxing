import { beforeEach, describe, expect, it } from 'vitest'
import {
  addRest, elapsedMs, emptyTimer, finishClock, formatElapsed, loadTimer, nextRestLength,
  normalizeTimer, resetClock, restLeftMs, restOver, saveTimer, startClock, startRest,
} from '../src/workout/timer'

beforeEach(() => localStorage.clear())

describe('workout timer', () => {
  it('stores timestamps and ignores a clock from another date', () => {
    const today = '2026-12-30'
    saveTimer(startClock(emptyTimer(today), 1_000))
    expect(loadTimer(today).startedAt).toBe(1_000)
    expect(loadTimer('2026-12-31').startedAt).toBeNull()
    expect(normalizeTimer({ date: '2026-12-29', startedAt: 5, restLength: 120 }, today).restLength).toBe(120)
  })

  it('starts rest, adds time, and reports when rest is over', () => {
    const now = 10_000
    const resting = startRest(emptyTimer('2026-12-30'), now)
    expect(resting.startedAt).toBe(now)
    expect(restLeftMs(resting, now)).toBe(90_000)
    const longer = addRest(resting, now + 1_000)
    expect(restLeftMs(longer, now + 1_000)).toBe(104_000)
    expect(restOver(longer, now + 200_000)).toBe(true)
    expect(elapsedMs(finishClock(resting, now + 5_000), now + 9_000)).toBe(5_000)
    expect(resetClock(resting).startedAt).toBeNull()
    expect(nextRestLength(90)).toBe(120)
    expect(formatElapsed(3_661_000)).toBe('1:01:01')
  })

  it('does not restart a finished clock when rest starts', () => {
    const finished = finishClock(startClock(emptyTimer('2026-12-30'), 1_000), 5_000)
    const resting = startRest(finished, 6_000)
    expect(resting.startedAt).toBe(1_000)
    expect(resting.endedAt).toBe(5_000)
    expect(resting.restUntil).toBe(96_000)
  })
})
