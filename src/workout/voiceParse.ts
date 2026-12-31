import { EXERCISES, EXERCISE_BY_CODE } from '../muscles'

/** One parsed group of identical sets. `setsCount` is omitted when it is 1. */
export type VoiceSet = {
  exercise_code: string
  reps: number | null
  weight_kg: number | null
  setsCount?: number
}

/** Minimal set shape used as history for relative phrases. */
export type VoiceHistorySet = {
  exercise_code: string
  reps: number | null
  weight_kg: number | null
  /** Day the set was logged. Same-as-last-time keeps only the latest day. */
  performed_on?: string
}

export type VoiceParseContext = {
  /** Previous session, used by "same as last time". */
  lastSession?: VoiceHistorySet[] | null
  /** Most recent set, used by "one more set" and "add 5 kilos". */
  lastSet?: VoiceHistorySet | null
  /** Open machine, used when the phrase names no exercise. */
  currentExercise?: string | null
  /** Today's plan, used only to break an otherwise tied alias. */
  plannedCodes?: string[] | null
}

export type VoiceParseResult = {
  sets: VoiceSet[]
  error: string | null
}

const KG_PER_LB = 0.45359237
const round2 = (n: number) => Math.round(n * 100) / 100

const ONES: Record<string, number> = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
}
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
}

/** Spoken names that are unique enough for this gym's catalog. */
const CURATED_ALIASES: Record<string, string[]> = {
  A01: ['bench', 'bench press', 'chest press', 'vertical chest press', 'chest press machine'],
  A02: ['pec deck', 'butterfly', 'pec fly', 'machine fly'],
  A03: ['dip machine', 'seated dip', 'seated dips'],
  A04: ['push ups', 'pushups', 'push up', 'press ups'],
  A06: ['dumbbell press', 'flat dumbbell press', 'db press', 'flat db press'],
  A10: ['incline dumbbell press', 'incline press', 'incline db press'],
  A16: ['dumbbell fly', 'dumbbell flies', 'dumbbell flyes', 'flat fly', 'chest fly'],
  A18: ['incline fly', 'incline dumbbell fly', 'incline flies'],
  A19: ['barbell pullover', 'lying pullover'],
  A20: ['dips', 'parallel dips', 'parallel bar dips'],
  A21: ['cable crossover', 'crossover', 'cross over', 'cable fly'],
  B01: ['seated row', 'close grip row', 'row machine'],
  B02: ['lat pulldown', 'lat pull down', 'pulldown', 'pull down', 'lat machine', 'lat pull'],
  B04: ['assisted pull up', 'assisted pullup', 'pull up machine', 'assisted pull ups', 'pull up', 'pull ups', 'pullup'],
  B12: ['dumbbell row', 'one arm row', 'single arm row'],
  B13: ['t bar row', 'tbar row', 't-bar row'],
  B21: ['pullover machine'],
  B23: ['dual high row', 'high row'],
  C01: ['reverse pec deck', 'reverse butterfly', 'rear delt machine'],
  C02: ['shoulder press', 'machine shoulder press', 'overhead press'],
  C03: ['lateral raise machine', 'deltoid machine', 'machine lateral raise'],
  C06: ['dumbbell shoulder press', 'seated dumbbell press', 'db shoulder press'],
  C09: ['upright row', 'ez bar upright row'],
  C11: ['lateral raise', 'lateral raises', 'side raise', 'side raises', 'dumbbell lateral raise'],
  C15: ['rear delt raise', 'rear delt fly', 'bent over rear delt'],
  C16: ['front raise', 'front raises'],
  D01: ['biceps machine', 'curl machine', 'machine curl'],
  D02: ['barbell curl', 'bb curl'],
  D04: ['dumbbell curl', 'db curl', 'standing curl'],
  D05: ['incline curl', 'incline dumbbell curl'],
  D06: ['preacher curl', 'ez bar preacher curl', 'scott curl'],
  D08: ['concentration curl'],
  D10: ['reverse curl'],
  D11: ['triceps machine', 'tricep machine', 'machine triceps'],
  D14: ['kickback', 'kick back', 'dumbbell kickback'],
  D16: ['skull crusher', 'skull crushers', 'lying triceps extension'],
  D18: ['overhead triceps extension', 'dumbbell overhead extension'],
  D20: ['bench dips', 'bench dip'],
  D21: ['supported triceps', 'supported triceps machine'],
  E01: ['leg press', 'seated leg press'],
  E04: ['leg extension', 'leg extensions', 'quad extension'],
  E05: ['leg curl', 'lying leg curl', 'hamstring curl'],
  E08: ['45 leg press', '45 degree leg press', 'forty five leg press'],
  E14: ['squat', 'hack squat', 'hack'],
  E16: ['calf raise', 'seated calf raise', 'calf raises'],
  E17: ['calf press'],
  F11: ['side bend', 'dumbbell side bend'],
  F12: ['crunch', 'decline crunch', 'bench crunch'],
  F17: ['leg raise', 'captains chair', "captain's chair", 'knee raise'],
  F20: ['oblique crunch', 'side crunch'],
  G01: ['treadmill', 'tapis roulant', 'running machine', 'run'],
}

const fail = (error: string): VoiceParseResult => ({ sets: [], error })

/** Words that can appear in a set phrase without naming a machine. */
const FILLER = new Set([
  'a', 'an', 'the', 'and', 'then', 'of', 'on', 'at', 'for', 'with', 'to', 'by', 'x',
  'rep', 'reps', 'repetition', 'repetitions', 'set', 'sets',
  'kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms', 'lb', 'lbs', 'pound', 'pounds',
  'min', 'mins', 'minute', 'minutes', 'log', 'logged', 'did', 'do', 'please',
  'same', 'as', 'last', 'time', 'session', 'before', 'repeat', 'again', 'one', 'more',
  'another', 'add', 'plus', 'up',
])

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Lowercase, strip accents, keep digits/decimals, turn × into x. */
export function normalizeVoiceText(raw: string): string {
  return fold(raw)
    .replace(/×/g, 'x')
    .replace(/(\d)\s*[x]\s*(\d)/g, '$1 x $2')
    .replace(/[^a-z0-9.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function stripParens(name: string): string {
  return name.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
}

function buildAliasIndex(): { alias: string; code: string }[] {
  const owners = new Map<string, Set<string>>()
  const add = (alias: string, code: string) => {
    const key = normalizeVoiceText(alias)
    if (!key || key.length < 2) return
    const set = owners.get(key) ?? new Set<string>()
    set.add(code)
    owners.set(key, set)
  }

  for (const ex of EXERCISES) {
    add(ex.code, ex.code)
    add(ex.name_en, ex.code)
    add(ex.name_it, ex.code)
    add(stripParens(ex.name_en), ex.code)
    add(stripParens(ex.name_it), ex.code)
    for (const part of ex.name_en.split('/')) add(part, ex.code)
    for (const part of ex.name_it.split('/')) add(part, ex.code)
  }
  for (const [code, aliases] of Object.entries(CURATED_ALIASES)) {
    if (!EXERCISE_BY_CODE.has(code)) continue
    for (const alias of aliases) add(alias, code)
  }

  const out: { alias: string; code: string }[] = []
  for (const [alias, codes] of owners) {
    if (codes.size !== 1) continue
    out.push({ alias, code: [...codes][0] })
  }
  return out.sort((a, b) => b.alias.length - a.alias.length || a.alias.localeCompare(b.alias))
}

const ALIASES = buildAliasIndex()

function wordsToNumbers(text: string): string {
  const tokens = text.split(' ').filter(Boolean)
  const out: string[] = []
  for (let i = 0; i < tokens.length; i++) {
    const tens = TENS[tokens[i]]
    const ones = ONES[tokens[i]]
    if (tens != null) {
      const next = ONES[tokens[i + 1]]
      if (next != null && next > 0 && next < 10) {
        out.push(String(tens + next))
        i++
      } else out.push(String(tens))
      continue
    }
    if (tokens[i] === 'hundred' && out.length && /^\d+$/.test(out[out.length - 1])) {
      out[out.length - 1] = String(Number(out[out.length - 1]) * 100)
      continue
    }
    // Keep "one" in names such as "one arm row" and "one-arm preacher curl".
    if (tokens[i] === 'one' && tokens[i + 1] === 'arm') {
      out.push(tokens[i])
      continue
    }
    if (ones != null && tokens[i] !== 'oh') {
      out.push(String(ones))
      continue
    }
    out.push(tokens[i])
  }
  return out.join(' ')
}

function padCode(letter: string, digits: string): string {
  return `${letter.toUpperCase()}${digits.padStart(2, '0')}`
}

type ExerciseHit = { code: string; alias: string }

function findCodeToken(text: string): ExerciseHit | null {
  const m = text.match(/\b([a-g])\s*0*(\d{1,2})\b/)
  if (!m) return null
  const code = padCode(m[1], m[2])
  return EXERCISE_BY_CODE.has(code) ? { code, alias: m[0] } : null
}

function findAlias(text: string): { hit: ExerciseHit | null; ambiguous: string[] } {
  const padded = ` ${text} `
  const hits: ExerciseHit[] = []
  for (const { alias, code } of ALIASES) {
    if (padded.includes(` ${alias} `)) hits.push({ code, alias })
  }
  if (!hits.length) return { hit: null, ambiguous: [] }
  const longest = hits[0].alias.length
  const top = hits.filter((h) => h.alias.length === longest)
  const codes = [...new Set(top.map((h) => h.code))]
  if (codes.length === 1) return { hit: top[0], ambiguous: [] }
  return { hit: null, ambiguous: codes }
}

function resolveExercise(
  text: string,
  ctx: VoiceParseContext | undefined,
  allowCurrent: boolean,
): { code: string; alias: string | null } | { error: string } {
  const coded = findCodeToken(text)
  if (coded) return { code: coded.code, alias: coded.alias }

  const { hit, ambiguous } = findAlias(text)
  if (hit) return { code: hit.code, alias: hit.alias }
  if (ambiguous.length) {
    const planned = (ctx?.plannedCodes ?? []).filter((c) => ambiguous.includes(c))
    if (planned.length === 1) return { code: planned[0], alias: null }
    const names = ambiguous.map((c) => EXERCISE_BY_CODE.get(c)?.name_en ?? c).join(', ')
    return { error: `Which exercise: ${names}?` }
  }

  const unknownWords = text.split(' ').filter((w) => w && !/^\d/.test(w) && !FILLER.has(w) && !/^[a-g]$/.test(w))
  if (unknownWords.length) return { error: 'Unknown exercise. Name a machine from the catalog.' }

  if (allowCurrent && ctx?.currentExercise && EXERCISE_BY_CODE.has(ctx.currentExercise)) {
    return { code: ctx.currentExercise, alias: null }
  }
  return { error: 'Unknown exercise. Name a machine from the catalog.' }
}

function takeNumber(text: string, re: RegExp): { value: number; rest: string } | null {
  const m = text.match(re)
  if (!m || m.index == null) return null
  const value = Number(m[1])
  if (!Number.isFinite(value)) return null
  const rest = `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim()
  return { value, rest }
}

function parseWeight(text: string): { weight: number | null; rest: string } {
  const lb = takeNumber(text, /(\d+(?:\.\d+)?)\s*(?:lbs?|pounds?)\b/)
  if (lb) return { weight: round2(lb.value * KG_PER_LB), rest: lb.rest }
  const kg = takeNumber(text, /(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilos?|kilograms?)\b/)
  if (kg) return { weight: kg.value, rest: kg.rest }
  const at = takeNumber(text, /(?:\bat\b|@)\s*(\d+(?:\.\d+)?)/)
  if (at) return { weight: at.value, rest: at.rest }
  return { weight: null, rest: text }
}

function parseSetsAndReps(text: string): { setsCount: number; reps: number | null; rest: string } {
  const by = text.match(/\b(\d+)\s*(?:x|by)\s*(\d+)\b/)
  if (by && by.index != null) {
    const rest = `${text.slice(0, by.index)} ${text.slice(by.index + by[0].length)}`.replace(/\s+/g, ' ').trim()
    return { setsCount: Number(by[1]), reps: Number(by[2]), rest }
  }
  const setsOf = text.match(/\b(\d+)\s*sets?(?:\s+of)?\s+(\d+)\b/)
  if (setsOf && setsOf.index != null) {
    const rest = `${text.slice(0, setsOf.index)} ${text.slice(setsOf.index + setsOf[0].length)}`.replace(/\s+/g, ' ').trim()
    return { setsCount: Number(setsOf[1]), reps: Number(setsOf[2]), rest }
  }
  const repsWord = takeNumber(text, /(\d+(?:\.\d+)?)\s*(?:reps?|repetitions?)\b/)
  if (repsWord) return { setsCount: 1, reps: repsWord.value, rest: repsWord.rest }
  const setsWord = takeNumber(text, /(\d+)\s*sets?\b/)
  if (setsWord) return { setsCount: setsWord.value, reps: null, rest: setsWord.rest }
  return { setsCount: 1, reps: null, rest: text }
}

function leftoverNumbers(text: string): number[] {
  return [...text.matchAll(/\b(\d+(?:\.\d+)?)\b/g)].map((m) => Number(m[1])).filter((n) => Number.isFinite(n))
}

function asVoiceSet(code: string, reps: number | null, weight: number | null, setsCount: number): VoiceSet {
  const row: VoiceSet = { exercise_code: code, reps, weight_kg: weight }
  if (setsCount > 1) row.setsCount = setsCount
  return row
}

function groupHistory(rows: VoiceHistorySet[]): VoiceSet[] {
  const out: VoiceSet[] = []
  for (const row of rows) {
    const prev = out[out.length - 1]
    if (
      prev &&
      prev.exercise_code === row.exercise_code &&
      prev.reps === row.reps &&
      prev.weight_kg === row.weight_kg
    ) {
      prev.setsCount = (prev.setsCount ?? 1) + 1
    } else {
      out.push({ exercise_code: row.exercise_code, reps: row.reps, weight_kg: row.weight_kg })
    }
  }
  return out
}

function lastSetFrom(ctx: VoiceParseContext | undefined, code?: string | null): VoiceHistorySet | null {
  if (ctx?.lastSet && (!code || ctx.lastSet.exercise_code === code)) return ctx.lastSet
  const session = ctx?.lastSession ?? []
  for (let i = session.length - 1; i >= 0; i--) {
    if (!code || session[i].exercise_code === code) return session[i]
  }
  if (ctx?.lastSet && !code) return ctx.lastSet
  return null
}

function parseSameAsLast(text: string, ctx: VoiceParseContext | undefined): VoiceParseResult | null {
  if (!/\b(same as last(?: time| session)?|same as before|repeat last(?: time| session)?)\b/.test(text)) return null
  const session = ctx?.lastSession ?? []
  if (!session.length) return fail('No last session to copy.')

  const named = resolveExercise(text, ctx, false)
  let rows = session
  if (!('error' in named)) rows = session.filter((s) => s.exercise_code === named.code)
  else if (ctx?.currentExercise) rows = session.filter((s) => s.exercise_code === ctx.currentExercise)
  const latest = [...new Set(rows.map((s) => s.performed_on).filter((d): d is string => Boolean(d)))].sort().at(-1)
  if (latest) rows = rows.filter((s) => !s.performed_on || s.performed_on === latest)
  if (!rows.length) return fail('Last session has no sets for that exercise.')
  return { sets: groupHistory(rows), error: null }
}

function parseOneMore(text: string, ctx: VoiceParseContext | undefined): VoiceParseResult | null {
  if (!/\b((?:one|another|1) more set|again|repeat(?: that| set)?)\b/.test(text)) return null
  // A phrase that already names reps or weight is a new set, even if it also says again.
  const rest = text.replace(/\b((?:one|another|1) more set|again|repeat(?: that| set)?)\b/g, ' ')
  if (/\d/.test(rest) || /\b(?:reps?|sets?|kg|kilos?|lbs?|pounds?)\b/.test(rest)) return null
  const named = resolveExercise(text, ctx, true)
  const code = 'error' in named ? ctx?.currentExercise ?? ctx?.lastSet?.exercise_code ?? null : named.code
  const last = lastSetFrom(ctx, code)
  if (!last) return fail('No previous set to repeat.')
  if (!EXERCISE_BY_CODE.has(last.exercise_code)) return fail('Unknown exercise. Name a machine from the catalog.')
  return { sets: [asVoiceSet(last.exercise_code, last.reps, last.weight_kg, 1)], error: null }
}

function parseAddWeight(numbered: string, ctx: VoiceParseContext | undefined): VoiceParseResult | null {
  // "pull up 8" is the assisted pull-up machine, not "add 8 kg".
  const add = numbered.match(/\b(?:add|plus)\s+(\d+(?:\.\d+)?)\s*(kg|kgs|kilos?|kilograms?|lbs?|pounds?)?\b/)
    ?? numbered.match(/(?<!\bpull )\bup\s+(\d+(?:\.\d+)?)\s*(kg|kgs|kilos?|kilograms?|lbs?|pounds?)?\b/)
  if (!add) return null
  const amount = Number(add[1])
  if (!Number.isFinite(amount)) return fail('Could not read the weight change.')
  const unit = add[2] ?? 'kg'
  const delta = /lb|pound/.test(unit) ? round2(amount * KG_PER_LB) : amount
  const named = resolveExercise(numbered, ctx, true)
  const code = 'error' in named ? ctx?.currentExercise ?? ctx?.lastSet?.exercise_code ?? null : named.code
  const last = lastSetFrom(ctx, code)
  if (!last) return fail('No previous set to change the weight on.')
  const next = round2((last.weight_kg ?? 0) + delta)
  return { sets: [asVoiceSet(last.exercise_code, last.reps, next, 1)], error: null }
}

function parseOnePhrase(raw: string, ctx: VoiceParseContext | undefined): VoiceParseResult {
  const named = resolveExercise(raw, ctx, true)
  if ('error' in named) return fail(named.error)

  let rest = raw
  if (named.alias) rest = ` ${raw} `.replace(` ${named.alias} `, ' ').replace(/\s+/g, ' ').trim()
  rest = rest.replace(new RegExp(`\\b${named.code.toLowerCase()}\\b`), ' ').replace(/\s+/g, ' ').trim()
  rest = rest.replace(/\b([a-g])\s*0*\d{1,2}\b/, ' ').replace(/\s+/g, ' ').trim()

  const weight = parseWeight(rest)
  rest = weight.rest
  const counted = parseSetsAndReps(rest)
  rest = counted.rest

  let reps = counted.reps
  let setsCount = counted.setsCount
  let kg = weight.weight
  const leftover = leftoverNumbers(rest)

  if (reps == null && leftover.length >= 1) {
    reps = leftover[0]
    leftover.shift()
  }
  if (kg == null && leftover.length >= 1) {
    kg = leftover[0]
    leftover.shift()
  }
  if (reps == null && leftover.length === 0 && counted.reps == null) {
    const mins = takeNumber(raw, /(\d+(?:\.\d+)?)\s*(?:min|mins|minutes?)\b/)
    if (mins) reps = mins.value
  }

  const ex = EXERCISE_BY_CODE.get(named.code)!
  const cardio = ex.group === 'cardio' || ex.equipment === 'cardio'
  if (reps == null && cardio) return fail('Say how many minutes.')
  if (reps == null && !cardio) return fail('Could not find reps.')
  if (reps != null && (reps < 0 || reps > 500)) return fail('Reps are out of range.')
  if (setsCount < 1 || setsCount > 20) return fail('Set count is out of range.')
  if (kg != null && (kg < 0 || kg > 500)) return fail('Weight is out of range.')

  if (reps != null) reps = Math.round(reps)
  return { sets: [asVoiceSet(named.code, reps, kg, setsCount)], error: null }
}

function splitPhrases(text: string): string[] {
  return text
    .split(/\b(?:then|after that|followed by)\b/)
    .map((p) => p.trim())
    .filter(Boolean)
}

/**
 * Parse an English gym phrase into catalog sets.
 * Unknown exercises are rejected; relative phrases need `context`.
 */
export function parseVoiceLog(transcript: string, context?: VoiceParseContext): VoiceParseResult {
  const normalized = normalizeVoiceText(transcript)
  if (!normalized) return fail('Say an exercise, reps and weight.')

  const numbered = wordsToNumbers(normalized)
  const relative = parseSameAsLast(normalized, context) ?? parseOneMore(numbered, context)
  if (relative) return relative
  const added = parseAddWeight(numbered, context)
  if (added) return added

  const parts = splitPhrases(numbered)
  const sets: VoiceSet[] = []
  for (const part of parts) {
    const parsed = parseOnePhrase(part, context)
    if (parsed.error) return parsed
    sets.push(...parsed.sets)
  }
  if (!sets.length) return fail('Could not parse that phrase.')
  return { sets, error: null }
}
