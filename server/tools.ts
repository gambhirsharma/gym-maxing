import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { EXERCISES, EXERCISE_BY_CODE, type Exercise } from '../src/muscles'
import { DAYS, addDays, isISODate, resolveDay, toISODate, weekStart, type DayId, type WeekPlan } from '../src/plan'
import { LOAD_INPUT_LABEL, formatLoad, groupSessions, nextSetDefaults, summarizeSession } from '../src/log/load'
import { normalizeBodyWeight } from '../src/log/bodyWeight'
import { targetFor } from '../src/log/targets'
import type { UserData } from './data'

export const SERVER_INSTRUCTIONS = `GymMaxing is the user's gym training app: a weekly plan (Mon–Sun), per-date changes to it, and a log of sets (reps × weight).

Exercises are identified by catalog codes like "A01" (A chest, B back, C shoulders, D arms, E legs, F core, G cardio). Never invent a code:
call list_exercises (whole catalog, best for a routine with many exercises) or search_exercises first. When a name could match
more than one exercise, or matches none, ask the user instead of guessing. Exercises not in the catalog can't be stored; tell the user which ones were skipped.

How weight_kg is read depends on the exercise's load_type:
- stack: the weight on the pin
- plates_per_side: plates on ONE side (the app adds the other side and the bar)
- dumbbell_each: one dumbbell
- bodyweight: added weight, 0 for none
- assisted: the counterweight (assistance)
Treadmill (G01) is logged with duration_min, speed_kmh and calories. Pace and distance come from time and speed. Older treadmill rows stored minutes in reps.
Convert pounds to kg (1 lb = 0.4536 kg) before logging.

Dates are YYYY-MM-DD in the user's local calendar. Always pass "date" explicitly (today's date if the user means today); the server's clock is UTC.

To import a routine the user pastes or attaches (Markdown, text, a spreadsheet export): map every exercise to a code, show the user the plan you
are about to save (day → name → exercises), and call set_weekly_plan only after they confirm. If the file also lists past workouts with dates
and weights, offer to log them with log_sets. Before overwriting, call get_week to see the current plan.`

const code = z
  .string()
  .regex(/^[A-Ga-g]\d{2}$/, 'An exercise code like "A01"')
  .transform((c) => c.toUpperCase())
const isoDate = z.string().refine(isISODate, 'A date as YYYY-MM-DD')
const exerciseList = z.array(code).max(40)
const sessionShape = z.object({ name: z.string().max(40), exercises: exerciseList })

const json = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] })
const problem = (message: string) => ({ content: [{ type: 'text' as const, text: message }], isError: true })
const unknownCodes = (codes: string[]) => codes.filter((c) => !EXERCISE_BY_CODE.has(c))
const today = () => toISODate(new Date())

/** Catalog entry as the assistant needs it. */
function describe(ex: Exercise) {
  return {
    code: ex.code,
    name: ex.name_en,
    name_it: ex.name_it,
    group: ex.group,
    equipment: ex.equipment,
    load_type: ex.load_type,
    weight_kg_means: LOAD_INPUT_LABEL[ex.load_type].toLowerCase(),
    primary: ex.primary,
  }
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const words = (s: string) => fold(s).split(/[^a-z0-9]+/).filter(Boolean)

/** Simple fuzzy match over code, English and Italian names, equipment and muscles. */
export function searchCatalog(query: string, limit = 5) {
  const q = fold(query.trim())
  const qWords = words(query)
  const scored = EXERCISES.map((ex) => {
    if (fold(ex.code) === q) return { ex, score: 1000 }
    const names = [ex.name_en, ex.name_it].map(fold)
    let score = 0
    if (names.some((n) => n === q)) score += 200
    if (names.some((n) => n.includes(q) && q.length > 2)) score += 80
    const hay = new Set(words([ex.name_en, ex.name_it, ex.equipment, ex.group, ...ex.primary].join(' ')))
    for (const w of qWords) {
      if (hay.has(w)) score += 20
      else if ([...hay].some((h) => h.length > 3 && (h.startsWith(w) || w.startsWith(h)))) score += 8
    }
    return { ex, score }
  })
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ ex, score }) => ({ ...describe(ex), score }))
}

function namedDay(plan: { name: string; exercises: string[] }) {
  return {
    name: plan.name,
    exercises: plan.exercises.map((c) => ({ code: c, name: EXERCISE_BY_CODE.get(c)?.name_en ?? 'unknown' })),
  }
}

export function createMcpServer(user: UserData) {
  const server = new McpServer({ name: 'gymmaxing', version: '1.0.0' }, { instructions: SERVER_INSTRUCTIONS })

  // ---------- Catalog ----------

  server.registerTool(
    'list_exercises',
    {
      title: 'List exercises',
      description:
        'The whole exercise catalog (about 60 entries) with codes, names, equipment and load_type. Call this before importing a routine, to map every exercise in one go.',
      inputSchema: { group: z.enum(['chest', 'back', 'shoulders', 'biceps', 'triceps', 'legs', 'core', 'cardio']).optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ group }) => json(EXERCISES.filter((e) => !group || e.group === group).map(describe)),
  )

  server.registerTool(
    'search_exercises',
    {
      title: 'Search exercises',
      description:
        'Find catalog exercises by name (English or Italian), code, equipment or muscle, best match first. Use it to turn a name like "lat pulldown" into a code. If the top results are close or none fit, ask the user.',
      inputSchema: { query: z.string().min(1).max(100), limit: z.number().int().min(1).max(20).default(5) },
      annotations: { readOnlyHint: true },
    },
    async ({ query, limit }) => json(searchCatalog(query, limit)),
  )

  // ---------- Plan ----------

  server.registerTool(
    'get_week',
    {
      title: 'Get the plan for a week',
      description:
        "The user's weekly template (what each weekday normally trains) and what is actually planned on each date of the week containing `date`, including per-date changes.",
      inputSchema: { date: isoDate.optional().describe('Any date in the week; defaults to today (UTC)') },
      annotations: { readOnlyHint: true },
    },
    async ({ date }) => {
      const start = weekStart(date ?? today())
      const [{ plan, saved }, overrides] = await Promise.all([user.plan(), user.overrides(start, addDays(start, 6))])
      return json({
        template_saved: saved,
        weekly_template: Object.fromEntries(DAYS.map((d) => [d, namedDay(plan[d])])),
        dates: DAYS.map((_, i) => {
          const iso = addDays(start, i)
          const r = resolveDay(plan, overrides, iso)
          return { date: iso, weekday: DAYS[i], changed_for_this_date: r.overridden, ...namedDay(r) }
        }),
      })
    },
  )

  server.registerTool(
    'get_plan',
    {
      title: 'Get the planned session for a date',
      description: 'What the user plans to train on one date (a per-date change wins over the weekly template).',
      inputSchema: { date: isoDate.describe('YYYY-MM-DD') },
      annotations: { readOnlyHint: true },
    },
    async ({ date }) => {
      const [{ plan }, overrides] = await Promise.all([user.plan(), user.overrides(date, date)])
      const r = resolveDay(plan, overrides, date)
      return json({ date, changed_for_this_date: r.overridden, ...namedDay(r) })
    },
  )

  server.registerTool(
    'set_weekly_plan',
    {
      title: 'Save the weekly plan (import a routine)',
      description:
        'Save the weekly template, e.g. from a routine the user shared as Markdown or text. Give each weekday a name ("Push", "Legs", "Rest") and its exercise codes in order. Days you leave out keep their current plan unless replace_all is true (then they become rest days). Show the user the plan and get their OK before calling this.',
      inputSchema: {
        days: z
          .object(Object.fromEntries(DAYS.map((d) => [d, sessionShape.optional()])) as Record<DayId, z.ZodOptional<typeof sessionShape>>)
          .refine((d) => Object.values(d).some(Boolean), 'Give at least one day'),
        replace_all: z.boolean().default(false),
      },
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    async ({ days, replace_all }) => {
      const all = Object.values(days).flatMap((d) => d?.exercises ?? [])
      const bad = unknownCodes(all)
      if (bad.length) return problem(`Unknown exercise codes: ${bad.join(', ')}. Nothing was saved. Use search_exercises to find the right codes.`)
      const { plan } = await user.plan()
      const next: WeekPlan = replace_all
        ? (Object.fromEntries(DAYS.map((d) => [d, { name: 'Rest', exercises: [] }])) as unknown as WeekPlan)
        : structuredClone(plan)
      for (const d of DAYS) {
        const v = days[d as DayId]
        if (v) next[d] = { name: v.name, exercises: [...new Set(v.exercises)] }
      }
      await user.savePlan(next)
      return json({ saved: true, weekly_template: Object.fromEntries(DAYS.map((d) => [d, namedDay(next[d])])) })
    },
  )

  server.registerTool(
    'set_date_session',
    {
      title: 'Change the plan for one date',
      description:
        'Plan a specific date differently from the weekly template: a moved or extra session, or a skipped day (empty exercises, e.g. name "Skipped"). To move a session, set it on the new date and skip the old one.',
      inputSchema: { date: isoDate, name: z.string().max(40), exercises: exerciseList },
      annotations: { idempotentHint: true },
    },
    async ({ date, name, exercises }) => {
      const bad = unknownCodes(exercises)
      if (bad.length) return problem(`Unknown exercise codes: ${bad.join(', ')}. Nothing was saved.`)
      await user.saveOverride({ date, name, exercises: [...new Set(exercises)] })
      return json({ saved: true, date, ...namedDay({ name, exercises }) })
    },
  )

  server.registerTool(
    'clear_date_session',
    {
      title: 'Use the weekly plan again for a date',
      description: 'Remove a per-date change, so the date follows the weekly template again.',
      inputSchema: { date: isoDate },
      annotations: { idempotentHint: true },
    },
    async ({ date }) => {
      await user.deleteOverride(date)
      return json({ cleared: true, date })
    },
  )

  // ---------- Log ----------

  server.registerTool(
    'log_sets',
    {
      title: 'Log sets',
      description:
        'Record sets the user did, e.g. "chest press 3×10 at 40 kg" is three entries {exercise_code:"A01", reps:10, weight_kg:40}. One entry per set, in the order done. weight_kg follows the exercise\'s load_type (see server instructions); use 0 for bodyweight only. For the treadmill (G01) send duration_min, speed_kmh and calories instead of reps and weight. Sets are added after any already logged that day.',
      inputSchema: {
        date: isoDate.describe('The day the sets were done, YYYY-MM-DD'),
        sets: z
          .array(
            z.object({
              exercise_code: code,
              reps: z.number().int().min(0).max(200).optional(),
              weight_kg: z.number().min(0).max(1000).nullable().default(0),
              rpe: z.number().min(1).max(10).optional(),
              duration_min: z.number().min(0).max(300).optional(),
              speed_kmh: z.number().min(0).max(30).optional(),
              calories: z.number().int().min(0).max(5000).optional(),
            }),
          )
          .min(1)
          .max(100),
      },
    },
    async ({ date, sets }) => {
      const bad = unknownCodes(sets.map((s) => s.exercise_code))
      if (bad.length) return problem(`Unknown exercise codes: ${[...new Set(bad)].join(', ')}. Nothing was logged.`)
      const normalized = []
      for (const s of sets) {
        const ex = EXERCISE_BY_CODE.get(s.exercise_code)
        const cardio = ex?.group === 'cardio' || s.exercise_code.startsWith('G')
        if (cardio) {
          const duration = s.duration_min ?? s.reps
          if (duration == null || duration <= 0) return problem(`Treadmill sets need duration_min (or minutes in reps). Nothing was logged.`)
          normalized.push({
            ...s,
            reps: Math.round(duration),
            weight_kg: 0,
            duration_min: duration,
            speed_kmh: s.speed_kmh ?? null,
            calories: s.calories ?? null,
          })
        } else {
          if (s.reps == null) return problem(`Strength sets need reps. Nothing was logged.`)
          normalized.push({ ...s, reps: s.reps, weight_kg: s.weight_kg == null ? 0 : Math.round(s.weight_kg * 100) / 100 })
        }
      }
      const saved = await user.addSets(date, normalized, 'mcp')
      const byExercise = groupBy(saved, (s) => s.exercise_code)
      return json({
        logged: saved.length,
        date,
        summary: [...byExercise].map(([c, list]) => {
          const ex = EXERCISE_BY_CODE.get(c)!
          return `${ex.name_en} (${c}): ${summarizeSession(ex, list)}`
        }),
        set_ids: saved.map((s) => s.id),
      })
    },
  )

  server.registerTool(
    'get_history',
    {
      title: 'Exercise history',
      description:
        "The user's recent sessions of one exercise, with the weight and reps to try next (one step heavier when every set last time reached the rep target), and the user's sets and reps target.",
      inputSchema: { exercise_code: code, sessions: z.number().int().min(1).max(20).default(5) },
      annotations: { readOnlyHint: true },
    },
    async ({ exercise_code, sessions }) => {
      const ex = EXERCISE_BY_CODE.get(exercise_code)
      if (!ex) return problem(`Unknown exercise code ${exercise_code}.`)
      const grouped = groupSessions(await user.sets({ code: exercise_code, limit: 400 })).slice(0, sessions)
      const target = targetFor(await user.targets(), exercise_code)
      const next = nextSetDefaults(ex, grouped[0]?.sets, target.reps)
      return json({
        exercise: describe(ex),
        target,
        sessions: grouped.map((g) => ({ date: g.date, summary: summarizeSession(ex, g.sets) })),
        next: next.weight == null ? null : {
          last_weight: formatLoad(ex, next.weight),
          last_reps: next.reps,
          suggested_weight_kg: next.suggested,
        },
      })
    },
  )

  server.registerTool(
    'get_workout_log',
    {
      title: 'Workout log',
      description: 'Every set logged between two dates (inclusive), grouped by date and exercise. Includes set ids for delete_sets.',
      inputSchema: { from: isoDate, to: isoDate },
      annotations: { readOnlyHint: true },
    },
    async ({ from, to }) => {
      if (from > to) return problem('"from" must be on or before "to".')
      const sets = await user.sets({ from, to, limit: 2000 })
      return json(
        [...groupBy(sets, (s) => s.performed_on)].map(([date, list]) => ({
          date,
          exercises: [...groupBy(list, (s) => s.exercise_code)].map(([c, l]) => {
            const ex = EXERCISE_BY_CODE.get(c)
            return {
              code: c,
              name: ex?.name_en,
              summary: ex ? summarizeSession(ex, l) : undefined,
              sets: l.map((s) => ({ id: s.id, set: s.set_index, reps: s.reps, weight_kg: s.weight_kg, duration_min: s.duration_min, speed_kmh: s.speed_kmh, calories: s.calories, rpe: s.rpe })),
            }
          }),
        })),
      )
    },
  )

  server.registerTool(
    'delete_sets',
    {
      title: 'Delete logged sets',
      description: 'Delete sets by id (from log_sets or get_workout_log), e.g. to fix a mistake. Confirm with the user first.',
      inputSchema: { ids: z.array(z.string().uuid()).min(1).max(200) },
      annotations: { destructiveHint: true },
    },
    async ({ ids }) => json({ deleted: await user.deleteSets(ids) }),
  )

  server.registerTool(
    'log_body_weight',
    {
      title: 'Log body weight',
      description: 'Save one body weight in kg for a date. Replaces any earlier weigh-in on that date.',
      inputSchema: {
        date: isoDate,
        weight_kg: z.number().min(20).max(400),
      },
    },
    async ({ date, weight_kg }) => {
      const kg = normalizeBodyWeight(weight_kg)
      if (kg == null) return problem('Enter a body weight between 20 and 400 kg.')
      await user.saveBodyWeight({ measured_on: date, weight_kg: kg })
      return json({ saved: true, date, weight_kg: kg })
    },
  )

  server.registerTool(
    'get_body_weights',
    {
      title: 'Get body weights',
      description: 'Dated body weights, newest first.',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => json({ body_weights: await user.bodyWeights() }),
  )

  server.registerTool(
    'export_my_data',
    {
      title: 'Export my data',
      description: "Everything stored for the user: weekly plan, per-date changes, every logged set (up to 2000 sets) and dated body weights, as JSON. Same content as the app's Account → Your data export.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const [{ plan, saved }, overrides, sets, bodyWeights] = await Promise.all([
        user.plan(), user.overrides(), user.sets({ limit: 2000 }), user.bodyWeights(),
      ])
      return json({
        format: 'gymmaxing-export',
        version: 1,
        exported_at: new Date().toISOString(),
        plan: saved ? plan : null,
        plan_overrides: overrides,
        workout_sets: [...sets].sort((a, b) => a.performed_on.localeCompare(b.performed_on)),
        body_weights: bodyWeights,
      })
    },
  )

  // ---------- Prompts: ready-made flows a client can offer as slash commands ----------

  server.registerPrompt(
    'import_routine',
    {
      title: 'Import a routine into GymMaxing',
      description: 'Turn a routine written in Markdown or plain text into your GymMaxing weekly plan.',
      argsSchema: { routine: z.string().describe('The routine: paste the text or the contents of your .md / .txt file') },
    },
    ({ routine }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Import this training routine into my GymMaxing weekly plan.

1. Call get_week to see my current plan, and list_exercises for the catalog.
2. Work out which weekday each session belongs to. If the routine numbers days ("Day 1, Day 2") instead of naming weekdays, spread them over the week with rest days in between and tell me which days you picked.
3. Map every exercise to a catalog code. List any that don't match, or that could match more than one, and ask me.
4. Show me the plan as a table (day, session name, exercises with codes) and wait for my OK.
5. Then save it with set_weekly_plan. If the routine also has dated workouts with weights, ask whether to log them with log_sets.

Routine:
---
${routine}
---`,
          },
        },
      ],
    }),
  )

  server.registerPrompt(
    'log_workout',
    {
      title: 'Log a workout',
      description: 'Describe what you did in your own words; it gets logged as sets.',
      argsSchema: {
        workout: z.string().describe('e.g. "chest press 3x10 at 40, then butterfly 3x12 at 30"'),
        date: z.string().optional().describe('YYYY-MM-DD, defaults to today'),
      },
    },
    ({ workout, date }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Log this workout in GymMaxing for ${date || "today (use my local date)"}.
Find each exercise's code with search_exercises (ask me if a match is unclear), read the weights by each exercise's load_type, then call log_sets once with every set and show me the summary it returns.

Workout: ${workout}`,
          },
        },
      ],
    }),
  )

  return server
}

function groupBy<T>(items: T[], key: (t: T) => string) {
  const m = new Map<string, T[]>()
  for (const i of items) m.set(key(i), [...(m.get(key(i)) ?? []), i])
  return m
}
