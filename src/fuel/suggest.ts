import { formatWhen, minutesOf, shiftClock, type Clock } from './clock'

export type FuelGoal = string | null

export type MealKind = 'main' | 'top-up' | 'snack' | 'now'

export type MealStatus = 'upcoming' | 'now' | 'missed' | 'planned'

export type MealSuggestion = {
  kind: MealKind
  date: string
  clock: Clock
  when: string
  title: string
  why: string
  carbs_g: number
  protein_g: number
  fat_g: number
  kcal: number
  plate: string
  status: MealStatus
}

export type FuelPlan = {
  rest: boolean
  gymDate: string
  gymClock: Clock | null
  gymWhen: string | null
  weightKg: number
  weightGuessed: boolean
  headline: string
  meals: MealSuggestion[]
  note: string
}

export type SuggestInput = {
  date: string
  gymClock: Clock | null
  today: string
  now: Date
  weightKg: number | null
  sessionMinutes: number | null
  goal: FuelGoal
}

const DEFAULT_KG = 75
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const round1 = (n: number) => Math.round(n)
const kcalOf = (carbs: number, protein: number, fat: number) => round1(4 * carbs + 4 * protein + 9 * fat)

function carbFactor(goal: FuelGoal, sessionMinutes: number) {
  let f = 1
  if (goal === 'fat_loss') f = 0.8
  else if (goal === 'endurance') f = 1.25
  if (sessionMinutes >= 90) f *= 1.15
  return f
}

function portion(kg: number, carbsPerKg: number, proteinPerKg: number, fatG: number) {
  const carbs_g = round1(kg * carbsPerKg)
  const protein_g = round1(kg * proteinPerKg)
  const fat_g = round1(fatG)
  return { carbs_g, protein_g, fat_g, kcal: kcalOf(carbs_g, protein_g, fat_g) }
}

function riceChickenPlate(carbs: number, protein: number) {
  const rice = Math.max(40, Math.round((carbs * 0.7) / 0.28 / 10) * 10)
  const chicken = Math.max(60, Math.round(protein / 0.31 / 5) * 5)
  return `About ${rice} g cooked rice or pasta, ${chicken} g chicken or fish, vegetables, and a piece of fruit.`
}

function yogurtOatsPlate(carbs: number, protein: number) {
  const yogurt = Math.max(150, Math.round(protein / 0.1 / 10) * 10)
  const fruit = carbs >= 40 ? 'a banana or a handful of oats' : 'a banana or two rice cakes'
  return `About ${yogurt} g Greek yogurt or 2–3 eggs, plus ${fruit}.`
}

function snackPlate(carbs: number) {
  if (carbs <= 25) return 'A banana, a rice cake with honey, or a small sports drink. Keep fat and fibre low.'
  return 'A banana plus toast or a handful of dried fruit. Easy carbs, almost no fat.'
}

function statusOf(at: Date, now: Date, isTodayOrPast: boolean): MealStatus {
  if (!isTodayOrPast) return 'planned'
  const delta = at.getTime() - now.getTime()
  if (delta > 15 * 60_000) return 'upcoming'
  if (delta >= -20 * 60_000) return 'now'
  return 'missed'
}

function meal(
  kind: MealKind,
  date: string,
  clock: Clock,
  today: string,
  title: string,
  why: string,
  macros: { carbs_g: number; protein_g: number; fat_g: number; kcal: number },
  plate: string,
  at: Date,
  now: Date,
  live: boolean,
): MealSuggestion {
  return {
    kind, date, clock, when: formatWhen(date, clock, today), title, why, ...macros, plate,
    status: statusOf(at, now, live),
  }
}

/**
 * Pre-gym meals timed from the gym start. Amounts scale with body weight.
 * Morning sessions get a lighter, later plate so you are not asked to eat at 4am.
 */
export function suggestFuel(input: SuggestInput): FuelPlan {
  const weightGuessed = input.weightKg == null
  const weightKg = clamp(input.weightKg ?? DEFAULT_KG, 40, 180)
  const sessionMinutes = input.sessionMinutes && input.sessionMinutes > 0 ? input.sessionMinutes : 60
  const carbs = carbFactor(input.goal, sessionMinutes)

  if (!input.gymClock) {
    return {
      rest: true,
      gymDate: input.date,
      gymClock: null,
      gymWhen: null,
      weightKg,
      weightGuessed,
      headline: 'No gym today',
      meals: [],
      note: 'Eat your normal meals. If you added a session, set a gym time and the plate will move with it.',
    }
  }

  const live = input.date === input.today
  const gym = shiftClock(input.date, input.gymClock, 0)
  const morning = minutesOf(input.gymClock) < 10 * 60
  const meals: MealSuggestion[] = []

  if (morning) {
    const lightAt = shiftClock(input.date, input.gymClock, -90)
    const snackAt = shiftClock(input.date, input.gymClock, -25)
    if (minutesOf(lightAt.clock) >= 5 * 60 || lightAt.date < input.date) {
      const macros = portion(weightKg, 0.55 * carbs, 0.28, 8)
      meals.push(meal(
        'main', lightAt.date, lightAt.clock, input.today,
        'Light meal',
        'About 90 minutes before a morning session, so it can settle without a heavy stomach.',
        macros, yogurtOatsPlate(macros.carbs_g, macros.protein_g), lightAt.at, input.now, live,
      ))
    }
    const snack = portion(weightKg, 0.3 * carbs, 0.05, 2)
    meals.push(meal(
      'snack', snackAt.date, snackAt.clock, input.today,
      'Easy snack',
      'A small carb hit 25 minutes out. Skip it if the light meal already feels like enough.',
      snack, snackPlate(snack.carbs_g), snackAt.at, input.now, live,
    ))
  } else {
    let mainOffset = -180
    let mainAt = shiftClock(input.date, input.gymClock, mainOffset)
    if (mainAt.date === input.date && minutesOf(mainAt.clock) < 6 * 60 + 30) {
      mainOffset = -120
      mainAt = shiftClock(input.date, input.gymClock, mainOffset)
    }
    const topAt = shiftClock(input.date, input.gymClock, -60)
    const main = portion(weightKg, 1.0 * carbs, 0.35, Math.max(8, weightKg * 0.12))
    const top = portion(weightKg, 0.45 * carbs, 0.2, 4)
    meals.push(meal(
      'main', mainAt.date, mainAt.clock, input.today,
      'Main meal',
      `${Math.abs(mainOffset) / 60} hours before the gym: carbs for training, protein for muscle, fat kept moderate.`,
      main, riceChickenPlate(main.carbs_g, main.protein_g), mainAt.at, input.now, live,
    ))
    meals.push(meal(
      'top-up', topAt.date, topAt.clock, input.today,
      'Top-up',
      'About an hour out, if the main meal is sitting well. Mostly carbs, a little protein.',
      top, yogurtOatsPlate(top.carbs_g, top.protein_g), topAt.at, input.now, live,
    ))
  }

  const minutesToGym = (gym.at.getTime() - input.now.getTime()) / 60_000
  if (live && minutesToGym > 0 && minutesToGym <= 90 && meals.every((m) => m.status === 'missed')) {
    const nowMacros = minutesToGym >= 25
      ? portion(weightKg, 0.35 * carbs, 0.08, 2)
      : portion(weightKg, 0.2 * carbs, 0.02, 1)
    const nowClock = `${String(input.now.getHours()).padStart(2, '0')}:${String(input.now.getMinutes()).padStart(2, '0')}`
    meals.push(meal(
      'now', input.today, nowClock, input.today,
      minutesToGym >= 25 ? 'Eat now' : 'Only if you feel empty',
      minutesToGym >= 25
        ? 'The planned meals are already behind you. Eat a small easy plate now, then head in.'
        : 'Too close for a real meal. Water is enough if you ate earlier; otherwise a few easy carbs.',
      nowMacros, snackPlate(nowMacros.carbs_g), input.now, input.now, true,
    ))
  }

  const next = meals.find((m) => m.status === 'now' || m.status === 'upcoming' || m.status === 'planned')
  const headline = live
    ? next?.kind === 'now'
      ? next.title
      : next
        ? `Next: ${next.title.toLowerCase()} at ${next.when}`
        : minutesToGym <= 0
          ? 'Session time — eat after if you need recovery food'
          : 'Planned meals are done — keep water nearby'
    : `Gym at ${formatWhen(input.date, input.gymClock, input.today)}`

  return {
    rest: false,
    gymDate: input.date,
    gymClock: input.gymClock,
    gymWhen: formatWhen(input.date, input.gymClock, input.today),
    weightKg,
    weightGuessed,
    headline,
    meals,
    note: weightGuessed
      ? `Amounts use ${weightKg} kg until you log a body weight. This is a training aid, not medical advice.`
      : `Amounts use your ${weightKg} kg body weight. This is a training aid, not medical advice.`,
  }
}

/** The next meal still worth eating, for the home card. */
export function nextMeal(plan: FuelPlan): MealSuggestion | null {
  return plan.meals.find((m) => m.status === 'now' || m.status === 'upcoming' || m.status === 'planned') ?? null
}
