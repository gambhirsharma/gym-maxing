import { describe, expect, it } from 'vitest'
import { FoodError, parseMeal, parseReport, reportInput } from '../server/food'
import {
  blankItem, cleanNutrition, foodOn, normalizeGoal, parsePortionGrams, rescaleItem, scaleNutrition,
  sumNutrition, toFoodEntry, upsertFood, type FoodEntry,
} from '../src/food/food'

const entry = (id: string, eaten_on: string, created_at: string, calories = 100): FoodEntry => ({
  id, eaten_on, created_at, calories, name: id, protein_g: 1, carbs_g: 2, fat_g: 3, source: 'manual', items: [],
})
const status = (run: () => unknown) => {
  try {
    run()
  } catch (err) {
    return (err as FoodError).status
  }
}

describe('food numbers', () => {
  it('keeps amounts whole and within what the database accepts', () => {
    expect(cleanNutrition({ calories: 99999, protein_g: -4, carbs_g: '12.6', fat_g: 'x' }))
      .toEqual({ calories: 10_000, protein_g: 0, carbs_g: 13, fat_g: 0 })
  })

  it('adds up a day', () => {
    expect(sumNutrition([entry('a', '2026-12-28', '1', 250), entry('b', '2026-12-28', '2', 400)]))
      .toEqual({ calories: 650, protein_g: 2, carbs_g: 4, fat_g: 6 })
    expect(sumNutrition([]).calories).toBe(0)
  })

  it('accepts only sensible goals', () => {
    expect(normalizeGoal('2200')).toBe(2200)
    expect(['', null, 'abc', 499, 10_001].map(normalizeGoal)).toEqual([null, null, null, null, null])
  })

  it('reads rows, and lists one date in the order it was logged', () => {
    expect(toFoodEntry({ ...entry('a', '2026-12-28T00:00:00Z', '1') })?.eaten_on).toBe('2026-12-28')
    expect(toFoodEntry({ id: 'a', name: 'x', eaten_on: 'nope' })).toBeNull()
    expect(toFoodEntry({
      ...entry('a', '2026-12-28', '1'),
      items: [{ name: 'Rice', portion: '150 g', calories: 195, protein_g: 4, carbs_g: 42, fat_g: 0 }, { name: '' }],
    })?.items).toEqual([{ name: 'Rice', portion: '150 g', calories: 195, protein_g: 4, carbs_g: 42, fat_g: 0 }])
    const rows = upsertFood([entry('b', '2026-12-28', '2'), entry('c', '2026-12-27', '0')], entry('a', '2026-12-28', '1'))
    expect(foodOn(rows, '2026-12-28').map((r) => r.id)).toEqual(['a', 'b'])
    expect(upsertFood(rows, entry('a', '2026-12-28', '1', 5))).toHaveLength(3)
  })

  it('reads gram portions and rescales that item', () => {
    expect(parsePortionGrams('150 g')).toBe(150)
    expect(parsePortionGrams('150g')).toBe(150)
    expect(parsePortionGrams('150 grams')).toBe(150)
    expect(parsePortionGrams('150')).toBe(150)
    expect(parsePortionGrams('1 slice')).toBeNull()
    expect(parsePortionGrams('150 g cooked')).toBeNull()
    const rice = { name: 'Rice', portion: '150 g', calories: 195, protein_g: 4, carbs_g: 42, fat_g: 0 }
    expect(rescaleItem(rice, 300)).toEqual({ ...rice, portion: '300 g', calories: 390, protein_g: 8, carbs_g: 84, fat_g: 0 })
    expect(rescaleItem({ ...rice, portion: '1 slice' }, 300).portion).toBe('1 slice')
    expect(scaleNutrition(rice, 0.5)).toEqual({ calories: 98, protein_g: 2, carbs_g: 21, fat_g: 0 })
    expect(blankItem()).toEqual({ name: '', portion: '', calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 })
  })
})

describe('estimate request', () => {
  it('needs a description or a JPEG', () => {
    expect(parseMeal({ description: ' two eggs ' })).toEqual({ description: 'two eggs', photo: null })
    expect(parseMeal({ photo: Buffer.from([0xff, 0xd8, 0xff]).toString('base64') }).photo).toHaveLength(3)
    expect(status(() => parseMeal({}))).toBe(400)
    expect(status(() => parseMeal(null))).toBe(400)
    expect(status(() => parseMeal({ photo: Buffer.from('<svg>').toString('base64') }))).toBe(400)
    expect(status(() => parseMeal({ description: 'x'.repeat(501) }))).toBe(400)
    expect(status(() => parseMeal({ photo: Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(900_001)]).toString('base64') }))).toBe(413)
  })
})

describe('model answer', () => {
  const item = { name: 'Rice', portion: '150 g', calories: 195.4, protein_g: 4, carbs_g: 42, fat_g: 0.4 }

  it('is rounded and kept in range', () => {
    const { items } = parseReport({ name: 'Rice', items: [{ ...item, fat_g: -1 }], note: 'Plain rice.' })
    expect(items[0]).toEqual({ ...item, calories: 195, fat_g: 0 })
  })

  it('is refused when it has no food or the wrong shape', () => {
    expect(status(() => parseReport({ name: '', items: [], note: '' }))).toBe(422)
    expect(status(() => parseReport(undefined))).toBe(502)
    expect(status(() => parseReport({ name: 'x', items: [{ name: 'Rice' }], note: '' }))).toBe(502)
  })

  it('reads tool input that arrived as JSON text', () => {
    const report = { name: 'Rice', items: [item], note: 'Plain rice.' }
    expect(parseReport(reportInput(JSON.stringify(report))).items[0].name).toBe('Rice')
    expect(status(() => parseReport(reportInput('not json')))).toBe(502)
  })
})
