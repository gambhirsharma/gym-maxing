import data from '../data/exercises.json'

export type Exercise = {
  code: string
  name_it: string
  name_en: string
  group: string
  primary: string[]
  secondary: string[]
  equipment: string
  source: string
  note?: string
  /** Short setup cues: seat, grip, and range of motion. */
  setup_tips?: string[]
  /** Public path to a machine drawing, e.g. `/machines/chest-press.svg`. */
  image?: string
  /** How the weight is counted on this machine (see src/log/load.ts). */
  load_type: LoadType
  /** Smallest weight change, in kg, for the entered number. */
  step_kg: number
  min_kg?: number
  max_kg?: number
  /** Bar or sled weight added to plates_per_side loads. */
  bar_kg?: number
}

export type LoadType = 'stack' | 'plates_per_side' | 'dumbbell_each' | 'bodyweight' | 'assisted'

export const EXERCISES = data.exercises as Exercise[]
export const EXERCISE_BY_CODE = new Map(EXERCISES.map((e) => [e.code, e]))

/** Regions that exist as meshes on the 3D body. */
export type RegionId =
  | 'chestUpper' | 'chestLower'
  | 'frontDelt' | 'sideDelt' | 'rearDelt'
  | 'biceps' | 'triceps' | 'forearms'
  | 'traps' | 'rhomboids' | 'lats' | 'lowerBack' | 'rotatorCuff'
  | 'abs' | 'obliques' | 'hipFlexors'
  | 'glutes' | 'quads' | 'hamstrings' | 'calves'
  | 'serratus' | 'adductors' | 'shins' | 'neck'

export const REGION_LABEL: Record<RegionId, string> = {
  chestUpper: 'Upper chest',
  chestLower: 'Mid/lower chest',
  frontDelt: 'Front delts',
  sideDelt: 'Side delts',
  rearDelt: 'Rear delts',
  biceps: 'Biceps',
  triceps: 'Triceps',
  forearms: 'Forearms',
  traps: 'Traps',
  rhomboids: 'Mid back (rhomboids)',
  lats: 'Lats',
  lowerBack: 'Lower back',
  rotatorCuff: 'Rotator cuff',
  abs: 'Abs',
  obliques: 'Obliques',
  hipFlexors: 'Hip flexors',
  glutes: 'Glutes',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  calves: 'Calves',
  serratus: 'Serratus',
  adductors: 'Adductors (inner thigh)',
  shins: 'Shins',
  neck: 'Neck',
}

/** Muscle names used in exercises.json -> body regions. */
const MUSCLE_TO_REGIONS: Record<string, RegionId[]> = {
  chest: ['chestUpper', 'chestLower'],
  'upper chest': ['chestUpper'],
  'lower chest': ['chestLower'],
  'front delts': ['frontDelt'],
  'side delts': ['sideDelt'],
  'rear delts': ['rearDelt'],
  biceps: ['biceps'],
  brachialis: ['biceps'],
  triceps: ['triceps'],
  forearms: ['forearms'],
  traps: ['traps'],
  'upper back': ['traps', 'rhomboids'],
  'mid back': ['rhomboids'],
  lats: ['lats'],
  'rotator cuff': ['rotatorCuff'],
  abs: ['abs'],
  obliques: ['obliques'],
  'hip flexors': ['hipFlexors'],
  glutes: ['glutes'],
  quads: ['quads'],
  hamstrings: ['hamstrings'],
  calves: ['calves'],
}

export function regionsFor(muscle: string): RegionId[] {
  return MUSCLE_TO_REGIONS[muscle] ?? []
}

/** 2 = primary mover, 1 = secondary / assisting. */
export type Activation = { level: 1 | 2; primaryIn: string[]; secondaryIn: string[] }

export function computeActivation(codes: string[]): Map<RegionId, Activation> {
  const out = new Map<RegionId, Activation>()
  const get = (r: RegionId) => {
    let a = out.get(r)
    if (!a) out.set(r, (a = { level: 1, primaryIn: [], secondaryIn: [] }))
    return a
  }
  for (const code of codes) {
    const ex = EXERCISE_BY_CODE.get(code)
    if (!ex) continue
    for (const r of new Set(ex.primary.flatMap(regionsFor))) {
      const a = get(r)
      a.level = 2
      a.primaryIn.push(code)
    }
    for (const r of new Set(ex.secondary.flatMap(regionsFor))) {
      get(r).secondaryIn.push(code)
    }
  }
  return out
}
