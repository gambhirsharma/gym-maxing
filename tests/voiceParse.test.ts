import { describe, expect, it } from 'vitest'
import { parseVoiceLog, type VoiceParseContext } from '../src/workout/voiceParse'

const lastChest: VoiceParseContext = {
  lastSession: [
    { exercise_code: 'A01', reps: 10, weight_kg: 40 },
    { exercise_code: 'A01', reps: 10, weight_kg: 40 },
    { exercise_code: 'A01', reps: 8, weight_kg: 40 },
  ],
  lastSet: { exercise_code: 'A01', reps: 8, weight_kg: 40 },
  currentExercise: 'A01',
}

describe('parseVoiceLog', () => {
  it('parses bench 8 reps 40 kilos as the chest press machine', () => {
    expect(parseVoiceLog('bench 8 reps 40 kilos')).toEqual({
      sets: [{ exercise_code: 'A01', reps: 8, weight_kg: 40 }],
      error: null,
    })
  })

  it('parses chest press by English name and catalog wording', () => {
    expect(parseVoiceLog('chest press 8 reps 40 kilos').sets[0]).toMatchObject({
      exercise_code: 'A01', reps: 8, weight_kg: 40,
    })
    expect(parseVoiceLog('Vertical Chest Press 10 reps 50 kg').sets[0]?.exercise_code).toBe('A01')
  })

  it('parses lat pulldown 3x10 at 45 with a set count', () => {
    expect(parseVoiceLog('lat pulldown 3x10 at 45')).toEqual({
      sets: [{ exercise_code: 'B02', reps: 10, weight_kg: 45, setsCount: 3 }],
      error: null,
    })
  })

  it('matches Italian names, codes, squat and treadmill aliases', () => {
    expect(parseVoiceLog('Lat Machine 10 reps 45 kilos').sets[0]?.exercise_code).toBe('B02')
    expect(parseVoiceLog('A01 8 reps 40 kg').sets[0]?.exercise_code).toBe('A01')
    expect(parseVoiceLog('squat 5 reps 80 kilos').sets[0]).toMatchObject({
      exercise_code: 'E14', reps: 5, weight_kg: 80,
    })
    expect(parseVoiceLog('treadmill 20 minutes').sets[0]).toMatchObject({
      exercise_code: 'G01', reps: 20,
    })
    expect(parseVoiceLog('Tapis roulant 15 min').sets[0]?.exercise_code).toBe('G01')
  })

  it('reads spoken numbers and pounds', () => {
    expect(parseVoiceLog('lat pulldown three by ten at forty five').sets[0]).toEqual({
      exercise_code: 'B02', reps: 10, weight_kg: 45, setsCount: 3,
    })
    const pounds = parseVoiceLog('butterfly 12 reps 50 pounds')
    expect(pounds.error).toBeNull()
    expect(pounds.sets[0]?.exercise_code).toBe('A02')
    expect(pounds.sets[0]?.reps).toBe(12)
    expect(pounds.sets[0]?.weight_kg).toBeCloseTo(22.68, 2)
  })

  it('copies last session for same as last time', () => {
    expect(parseVoiceLog('same as last time', lastChest)).toEqual({
      sets: [
        { exercise_code: 'A01', reps: 10, weight_kg: 40, setsCount: 2 },
        { exercise_code: 'A01', reps: 8, weight_kg: 40 },
      ],
      error: null,
    })
  })

  it('repeats the last set for one more set', () => {
    expect(parseVoiceLog('one more set', lastChest)).toEqual({
      sets: [{ exercise_code: 'A01', reps: 8, weight_kg: 40 }],
      error: null,
    })
  })

  it('adds kilos to the last set', () => {
    expect(parseVoiceLog('add 5 kilos', lastChest)).toEqual({
      sets: [{ exercise_code: 'A01', reps: 8, weight_kg: 45 }],
      error: null,
    })
  })

  it('parses two exercises joined by then', () => {
    const result = parseVoiceLog('chest press 8 reps 40 kilos then butterfly 12 at 30')
    expect(result.error).toBeNull()
    expect(result.sets).toEqual([
      { exercise_code: 'A01', reps: 8, weight_kg: 40 },
      { exercise_code: 'A02', reps: 12, weight_kg: 30 },
    ])
  })

  it('fails on an empty phrase', () => {
    const result = parseVoiceLog('   ')
    expect(result.sets).toEqual([])
    expect(result.error).toBeTruthy()
  })

  it('never invents an unknown exercise', () => {
    const result = parseVoiceLog('deadlift 5 reps 100 kilos')
    expect(result.sets).toEqual([])
    expect(result.error).toMatch(/unknown exercise/i)
    const withOpenMachine = parseVoiceLog('deadlift 5 reps 100 kilos', lastChest)
    expect(withOpenMachine.sets).toEqual([])
    expect(withOpenMachine.error).toMatch(/unknown exercise/i)
  })

  it('uses the open machine when the phrase is only reps and weight', () => {
    expect(parseVoiceLog('8 reps 40 kilos', lastChest).sets[0]).toMatchObject({
      exercise_code: 'A01', reps: 8, weight_kg: 40,
    })
  })

  it('fails same as last time, one more set, and add kilos without context', () => {
    expect(parseVoiceLog('same as last time').error).toBeTruthy()
    expect(parseVoiceLog('same as last time').sets).toEqual([])
    expect(parseVoiceLog('one more set').error).toBeTruthy()
    expect(parseVoiceLog('add 5 kilos').error).toBeTruthy()
  })

  it('fails when reps are missing on a strength set', () => {
    const result = parseVoiceLog('lat pulldown')
    expect(result.sets).toEqual([])
    expect(result.error).toMatch(/reps/i)
  })

  it('asks for minutes when treadmill has no duration', () => {
    const result = parseVoiceLog('treadmill')
    expect(result.sets).toEqual([])
    expect(result.error).toMatch(/minutes/i)
  })

  it('does not treat pull-up as adding weight', () => {
    const pull: VoiceParseContext = {
      lastSet: { exercise_code: 'B04', reps: 8, weight_kg: 20 },
      currentExercise: 'B04',
    }
    expect(parseVoiceLog('Assisted Pull-up 8 reps 20 kilos', pull).sets[0]).toMatchObject({
      exercise_code: 'B04', reps: 8, weight_kg: 20,
    })
    expect(parseVoiceLog('assisted pull up 10 reps 15 kilos', pull).sets[0]).toMatchObject({
      exercise_code: 'B04', reps: 10, weight_kg: 15,
    })
  })

  it('keeps again from replacing a newly named set', () => {
    expect(parseVoiceLog('bench 10 reps 50 kilos again', lastChest).sets[0]).toMatchObject({
      exercise_code: 'A01', reps: 10, weight_kg: 50,
    })
  })

  it('copies the latest earlier session for that exercise', () => {
    const history: VoiceParseContext = {
      lastSession: [
        { exercise_code: 'A01', reps: 8, weight_kg: 40, performed_on: '2026-12-28' },
        { exercise_code: 'B04', reps: 10, weight_kg: 15, performed_on: '2026-12-29' },
        { exercise_code: 'B04', reps: 8, weight_kg: 20, performed_on: '2026-12-27' },
      ],
      currentExercise: 'B04',
    }
    expect(parseVoiceLog('same as last time', history)).toEqual({
      sets: [{ exercise_code: 'B04', reps: 10, weight_kg: 15 }],
      error: null,
    })
  })

  it('keeps one in one-arm exercise names', () => {
    expect(parseVoiceLog('one arm row 8 reps 20 kilos').sets[0]?.exercise_code).toBe('B12')
    expect(parseVoiceLog('One-arm Dumbbell Preacher Curl 8 reps 20 kilos').sets[0]?.exercise_code).toBe('D07')
  })
})
