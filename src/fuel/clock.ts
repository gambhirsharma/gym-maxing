import { fromISODate, toISODate } from '../plan'

/** Local clock as `HH:MM` (24-hour). */
export type Clock = string

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/
const pad = (n: number) => String(n).padStart(2, '0')

export function isClock(value: unknown): value is Clock {
  return typeof value === 'string' && CLOCK.test(value)
}

export function minutesOf(clock: Clock): number {
  const [h, m] = clock.split(':').map(Number)
  return h * 60 + m
}

export function clockFromMinutes(total: number): Clock {
  const wrapped = ((total % (24 * 60)) + 24 * 60) % (24 * 60)
  return `${pad(Math.floor(wrapped / 60))}:${pad(wrapped % 60)}`
}

/** Local `Date` for a calendar day and a clock time. */
export function atClock(date: string, clock: Clock): Date {
  const d = fromISODate(date)
  const [h, m] = clock.split(':').map(Number)
  d.setHours(h, m, 0, 0)
  return d
}

/** Move a date+clock by minutes. Can land on the previous or next calendar day. */
export function shiftClock(date: string, clock: Clock, deltaMin: number): { date: string; clock: Clock; at: Date } {
  const at = atClock(date, clock)
  at.setMinutes(at.getMinutes() + deltaMin)
  return {
    date: toISODate(at),
    clock: `${pad(at.getHours())}:${pad(at.getMinutes())}`,
    at,
  }
}

export function formatClock(clock: Clock): string {
  const [h, m] = clock.split(':').map(Number)
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(2000, 0, 1, h, m))
}

export function formatWhen(date: string, clock: Clock, today: string): string {
  const time = formatClock(clock)
  if (date === today) return time
  const label = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(fromISODate(date))
  return `${label} · ${time}`
}
