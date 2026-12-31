import { asISODate } from '../log/bodyWeight'

/** Calories and macros of one food or meal, in kcal and grams. */
export type Nutrition = { calories: number; protein_g: number; carbs_g: number; fat_g: number }
export const NUTRIENTS = ['calories', 'protein_g', 'carbs_g', 'fat_g'] as const

export type FoodSource = 'photo' | 'text' | 'manual'

/** One row of public.food_entries. */
export type FoodEntry = Nutrition & {
  id: string
  eaten_on: string
  name: string
  source: FoodSource
  created_at: string
  /** Edited estimate rows. Empty when the meal was entered by hand or the column is missing. */
  items: EstimatedItem[]
}

/** One food the model recognised in a meal. */
export type EstimatedItem = Nutrition & { name: string; portion: string }

/** What POST /api/food/estimate answers. */
export type Estimate = { name: string; items: EstimatedItem[]; note: string }

export const NAME_MAX = 120
export const DESCRIPTION_MAX = 500
export const CALORIES_MAX = 10_000
export const MACRO_MAX = 1_000
export const GOAL_MIN = 500
export const GOAL_MAX = 10_000

/** A whole amount within what the database accepts. Anything unusable is 0. */
export function clampAmount(raw: unknown, max: number) {
  const n = Number(raw)
  return Number.isFinite(n) ? Math.min(max, Math.max(0, Math.round(n))) : 0
}

export const cleanNutrition = (n: Partial<Record<keyof Nutrition, unknown>>): Nutrition => ({
  calories: clampAmount(n.calories, CALORIES_MAX),
  protein_g: clampAmount(n.protein_g, MACRO_MAX),
  carbs_g: clampAmount(n.carbs_g, MACRO_MAX),
  fat_g: clampAmount(n.fat_g, MACRO_MAX),
})

export function sumNutrition(rows: Nutrition[]): Nutrition {
  const total: Nutrition = { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }
  for (const row of rows) for (const key of NUTRIENTS) total[key] += row[key]
  return total
}

/** A usable daily goal in kcal, or null. */
export function normalizeGoal(raw: unknown): number | null {
  if (raw == null || raw === '') return null
  const n = Math.round(Number(raw))
  return n >= GOAL_MIN && n <= GOAL_MAX ? n : null
}

export function toFoodItems(raw: unknown): EstimatedItem[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const row = item as Record<string, unknown>
    const name = typeof row.name === 'string' ? row.name.trim().slice(0, 80) : ''
    if (!name) return []
    return [{
      name,
      portion: typeof row.portion === 'string' ? row.portion.slice(0, 40) : '',
      ...cleanNutrition(row),
    }]
  })
}

export function toFoodEntry(row: Record<string, unknown>): FoodEntry | null {
  const eaten_on = asISODate(row.eaten_on)
  if (!eaten_on || typeof row.id !== 'string' || typeof row.name !== 'string') return null
  return {
    ...cleanNutrition(row),
    id: row.id,
    eaten_on,
    name: row.name,
    source: row.source === 'photo' || row.source === 'text' ? row.source : 'manual',
    created_at: String(row.created_at ?? ''),
    items: toFoodItems(row.items),
  }
}

export const upsertFood = (rows: FoodEntry[], entry: FoodEntry) =>
  rows.some((r) => r.id === entry.id) ? rows.map((r) => (r.id === entry.id ? entry : r)) : [...rows, entry]

export const foodOn = (rows: FoodEntry[], date: string) =>
  rows.filter((r) => r.eaten_on === date).sort((a, b) => a.created_at.localeCompare(b.created_at))

/** Shown next to AI estimates and daily totals. */
export const ESTIMATE_DISCLAIMER = 'Estimate, not medical advice.'

const GRAMS_PORTION = /^\s*(\d+(?:[.,]\d+)?)\s*(?:g|grams?|grammes?)?\s*$/i

/**
 * Grams when the portion is a number, optionally followed by g/grams.
 * "1 slice" and "150 g cooked" are not gram amounts.
 */
export function parsePortionGrams(portion: string): number | null {
  const match = GRAMS_PORTION.exec(portion)
  if (!match) return null
  const n = Number(match[1].replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? n : null
}

export function formatPortionGrams(grams: number): string {
  const rounded = Math.round(grams * 10) / 10
  return `${rounded} g`
}

export function scaleNutrition(n: Nutrition, factor: number): Nutrition {
  if (!Number.isFinite(factor) || factor < 0) return cleanNutrition(n)
  return cleanNutrition({
    calories: n.calories * factor,
    protein_g: n.protein_g * factor,
    carbs_g: n.carbs_g * factor,
    fat_g: n.fat_g * factor,
  })
}

/** Rescales calories and macros when the portion is a gram amount. */
export function rescaleItem(item: EstimatedItem, grams: number): EstimatedItem {
  const from = parsePortionGrams(item.portion)
  if (from == null || !Number.isFinite(grams) || grams <= 0) return item
  return { ...item, portion: formatPortionGrams(grams), ...scaleNutrition(item, grams / from) }
}

export const blankItem = (): EstimatedItem => ({
  name: '', portion: '', calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0,
})
