import { BODY_WEIGHT_MAX, BODY_WEIGHT_MIN } from '../log/bodyWeight'

/** Parsed slice of an Apple Health export.xml, ready to preview and import. */
export type HealthWeight = { date: string; kg: number }
export type HealthRestingHr = { date: string; bpm: number }
export type HealthSteps = { date: string; count: number }
export type HealthSleep = { date: string; hours: number }

export type HealthExportResult = {
  weights: HealthWeight[]
  restingHr: HealthRestingHr[]
  steps: HealthSteps[]
  sleepHours: HealthSleep[]
  warnings: string[]
}

const BODY_MASS = 'HKQuantityTypeIdentifierBodyMass'
const STEP_COUNT = 'HKQuantityTypeIdentifierStepCount'
const RESTING_HR = 'HKQuantityTypeIdentifierRestingHeartRate'
const SLEEP = 'HKCategoryTypeIdentifierSleepAnalysis'

/** International avoirdupois pound. */
const KG_PER_LB = 0.45359237
const WINDOW_DAYS = 90

const ASLEEP = new Set([
  'HKCategoryValueSleepAnalysisAsleep',
  'HKCategoryValueSleepAnalysisAsleepUnspecified',
  'HKCategoryValueSleepAnalysisAsleepCore',
  'HKCategoryValueSleepAnalysisAsleepDeep',
  'HKCategoryValueSleepAnalysisAsleepREM',
])
const IN_BED = 'HKCategoryValueSleepAnalysisInBed'
const AWAKE = 'HKCategoryValueSleepAnalysisAwake'

const round2 = (n: number) => Math.round(n * 100) / 100
const round1 = (n: number) => Math.round(n * 10) / 10

type Attrs = Record<string, string>

type SleepChunk = { date: string; hours: number; kind: 'asleep' | 'inBed' }

/**
 * Read recent body mass, resting heart rate, daily steps and sleep from Apple Health export XML.
 * Unknown record types are ignored. Dates are capped to the last 90 days of the newest stamp in the file.
 */
export function parseHealthExport(xml: string): HealthExportResult {
  const warnings: string[] = []
  if (typeof xml !== 'string' || xml.trim() === '') {
    return empty(['The file is empty.'])
  }

  const weightsByDay = new Map<string, { kg: number; stamp: string }>()
  const hrByDay = new Map<string, { bpm: number; stamp: string }>()
  const stepsByDaySource = new Map<string, Map<string, number>>()
  const sleepChunks: SleepChunk[] = []

  let convertedLb = 0
  let skippedUnit = 0
  let skippedValue = 0
  let undated = 0
  let sawRecord = false

  for (const attrs of scanRecords(xml)) {
    sawRecord = true
    const type = attrs.type
    if (!type) continue

    if (type === BODY_MASS) {
      const date = calendarDate(attrs.startDate ?? attrs.endDate ?? attrs.creationDate)
      if (!date) {
        undated++
        continue
      }
      const raw = Number(attrs.value)
      if (!Number.isFinite(raw) || raw <= 0) {
        skippedValue++
        continue
      }
      const converted = massToKg(raw, attrs.unit)
      if (converted == null) {
        skippedUnit++
        continue
      }
      if (converted < BODY_WEIGHT_MIN || converted > BODY_WEIGHT_MAX) {
        skippedValue++
        continue
      }
      const kg = round2(converted)
      if (isPound(attrs.unit)) convertedLb++
      const stamp = attrs.startDate ?? attrs.endDate ?? date
      const prev = weightsByDay.get(date)
      if (!prev || stamp >= prev.stamp) weightsByDay.set(date, { kg, stamp })
      continue
    }

    if (type === RESTING_HR) {
      const date = calendarDate(attrs.startDate ?? attrs.endDate ?? attrs.creationDate)
      if (!date) {
        undated++
        continue
      }
      const bpm = Number(attrs.value)
      if (!Number.isFinite(bpm) || bpm <= 0 || bpm > 250) {
        skippedValue++
        continue
      }
      const stamp = attrs.startDate ?? attrs.endDate ?? date
      const prev = hrByDay.get(date)
      if (!prev || stamp >= prev.stamp) hrByDay.set(date, { bpm: round1(bpm), stamp })
      continue
    }

    if (type === STEP_COUNT) {
      const date = calendarDate(attrs.startDate ?? attrs.endDate ?? attrs.creationDate)
      if (!date) {
        undated++
        continue
      }
      const count = Number(attrs.value)
      if (!Number.isFinite(count) || count < 0) {
        skippedValue++
        continue
      }
      const source = attrs.sourceName || attrs.source || ''
      let bySource = stepsByDaySource.get(date)
      if (!bySource) {
        bySource = new Map()
        stepsByDaySource.set(date, bySource)
      }
      bySource.set(source, (bySource.get(source) ?? 0) + count)
      continue
    }

    if (type === SLEEP) {
      const value = attrs.value ?? ''
      if (value === AWAKE) continue
      const kind: SleepChunk['kind'] | null = ASLEEP.has(value) ? 'asleep' : value === IN_BED || value === '' ? 'inBed' : null
      if (!kind) continue
      const start = parseStamp(attrs.startDate)
      const end = parseStamp(attrs.endDate)
      if (start == null || end == null || end <= start) {
        skippedValue++
        continue
      }
      const hours = (end - start) / 3_600_000
      if (hours > 24) {
        skippedValue++
        continue
      }
      const date = calendarDate(attrs.endDate) ?? calendarDate(attrs.startDate)
      if (!date) {
        undated++
        continue
      }
      sleepChunks.push({ date, hours, kind })
    }
  }

  if (!sawRecord) warnings.push('No Health records were found in this file.')
  if (convertedLb) warnings.push(`Converted ${convertedLb} weight ${convertedLb === 1 ? 'reading' : 'readings'} from lb to kg.`)
  if (skippedUnit) warnings.push(`Skipped ${skippedUnit} weight ${skippedUnit === 1 ? 'reading' : 'readings'} with an unknown unit.`)
  if (skippedValue) warnings.push(`Skipped ${skippedValue} ${skippedValue === 1 ? 'record' : 'records'} with an unusable value.`)
  if (undated) warnings.push(`Skipped ${undated} ${undated === 1 ? 'record' : 'records'} without a date.`)

  const stepsByDay = new Map<string, number>()
  for (const [date, bySource] of stepsByDaySource) {
    let best = 0
    for (const total of bySource.values()) if (total > best) best = total
    stepsByDay.set(date, Math.round(best))
  }

  const asleep = sleepChunks.filter((c) => c.kind === 'asleep')
  const sleepSource = asleep.length ? asleep : sleepChunks.filter((c) => c.kind === 'inBed')
  const sleepByDay = new Map<string, number>()
  for (const chunk of sleepSource) sleepByDay.set(chunk.date, (sleepByDay.get(chunk.date) ?? 0) + chunk.hours)

  const dates = [
    ...weightsByDay.keys(),
    ...hrByDay.keys(),
    ...stepsByDay.keys(),
    ...sleepByDay.keys(),
  ]
  const newest = dates.length ? dates.reduce((a, b) => (a > b ? a : b)) : null
  const cutoff = newest ? shiftDate(newest, -(WINDOW_DAYS - 1)) : null

  const inWindow = (date: string) => cutoff == null || date >= cutoff
  let dropped = 0
  const keep = (date: string) => {
    if (inWindow(date)) return true
    dropped++
    return false
  }

  const weights = [...weightsByDay.entries()]
    .filter(([date]) => keep(date))
    .map(([date, row]) => ({ date, kg: row.kg }))
    .sort(byDate)
  const restingHr = [...hrByDay.entries()]
    .filter(([date]) => keep(date))
    .map(([date, row]) => ({ date, bpm: row.bpm }))
    .sort(byDate)
  const steps = [...stepsByDay.entries()]
    .filter(([date]) => keep(date))
    .map(([date, count]) => ({ date, count }))
    .sort(byDate)
  const sleepHours = [...sleepByDay.entries()]
    .filter(([date]) => keep(date))
    .map(([date, hours]) => ({ date, hours: round2(hours) }))
    .sort(byDate)

  if (cutoff && dropped) {
    warnings.push(`Kept the last ${WINDOW_DAYS} days through ${newest}.`)
  }

  if (!weights.length && !restingHr.length && !steps.length && !sleepHours.length && sawRecord) {
    warnings.push('No weight, resting heart rate, steps, or sleep records were found.')
  }

  return { weights, restingHr, steps, sleepHours, warnings }
}

function empty(warnings: string[]): HealthExportResult {
  return { weights: [], restingHr: [], steps: [], sleepHours: [], warnings }
}

function byDate<T extends { date: string }>(a: T, b: T) {
  return a.date.localeCompare(b.date)
}

function isPound(unit: string | undefined) {
  const u = (unit ?? '').trim().toLowerCase()
  return u === 'lb' || u === 'lbs'
}

function massToKg(value: number, unit: string | undefined): number | null {
  const u = (unit ?? 'kg').trim().toLowerCase()
  if (u === 'kg' || u === '') return value
  if (u === 'lb' || u === 'lbs') return value * KG_PER_LB
  return null
}

/** Calendar day from an Apple Health timestamp (`YYYY-MM-DD HH:MM:SS ±HHMM`). */
function calendarDate(raw: string | undefined): string | null {
  if (!raw) return null
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim())
  return m ? m[1] : null
}

function parseStamp(raw: string | undefined): number | null {
  if (!raw) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}):(\d{2}))?(?:\s*([+-])(\d{2}):?(\d{2}))?/.exec(raw.trim())
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  const h = Number(m[4] ?? 0)
  const mi = Number(m[5] ?? 0)
  const s = Number(m[6] ?? 0)
  let utc = Date.UTC(y, mo - 1, d, h, mi, s)
  if (m[7]) {
    const offsetMin = Number(m[8]) * 60 + Number(m[9])
    utc += (m[7] === '+' ? -1 : 1) * offsetMin * 60_000
  }
  return Number.isFinite(utc) ? utc : null
}

function shiftDate(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return dt.toISOString().slice(0, 10)
}

/** Yield attribute maps for each `<Record>` tag, including records with nested children. */
function* scanRecords(xml: string): Generator<Attrs> {
  let i = 0
  while (i < xml.length) {
    const start = nextRecord(xml, i)
    if (start < 0) return
    const tagEnd = xml.indexOf('>', start)
    if (tagEnd < 0) return
    const open = xml.slice(start, tagEnd + 1)
    yield parseAttrs(open)
    if (open.endsWith('/>')) {
      i = tagEnd + 1
      continue
    }
    const close = xml.indexOf('</Record>', tagEnd + 1)
    i = close < 0 ? tagEnd + 1 : close + 9
  }
}

function nextRecord(xml: string, from: number): number {
  let i = from
  while (i < xml.length) {
    const rec = xml.indexOf('<Record', i)
    const cmt = xml.indexOf('<!--', i)
    if (rec < 0) return -1
    if (cmt >= 0 && cmt < rec) {
      const end = xml.indexOf('-->', cmt + 4)
      i = end < 0 ? xml.length : end + 3
      continue
    }
    const next = xml.charAt(rec + 7)
    if (next === '' || next === '>' || next === '/' || /\s/.test(next)) return rec
    i = rec + 7
  }
  return -1
}

function parseAttrs(tag: string): Attrs {
  const attrs: Attrs = {}
  const re = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  let m: RegExpExecArray | null
  while ((m = re.exec(tag))) attrs[m[1]] = decodeXml(m[2] ?? m[3] ?? '')
  return attrs
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}
