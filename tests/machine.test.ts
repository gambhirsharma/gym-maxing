import { describe, expect, it } from 'vitest'
import { FoodError } from '../server/food'
import { parseMachinePhoto, parseMachineReport } from '../server/machine'

const status = (run: () => unknown) => {
  try {
    run()
  } catch (err) {
    return (err as FoodError).status
  }
}

describe('machine photo request', () => {
  it('accepts a JPEG and rejects anything else', () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff]).toString('base64')
    expect(parseMachinePhoto({ photo: jpeg })).toHaveLength(3)
    expect(status(() => parseMachinePhoto({}))).toBe(400)
    expect(status(() => parseMachinePhoto({ photo: Buffer.from('<svg>').toString('base64') }))).toBe(400)
  })
})

describe('machine model answer', () => {
  it('keeps catalog codes, sorts by confidence, and drops unknown codes', () => {
    const guess = parseMachineReport({
      matches: [
        { code: 'zzz', confidence: 0.9 },
        { code: 'b02', confidence: 0.4 },
        { code: 'A01', confidence: 0.8 },
      ],
      note: 'Chest press.',
    })
    expect(guess.matches.map((m) => m.code)).toEqual(['A01', 'B02'])
    expect(guess.matches[0].name).toBe('Vertical Chest Press')
  })

  it('refuses a broken answer', () => {
    expect(status(() => parseMachineReport(undefined))).toBe(502)
  })
})
