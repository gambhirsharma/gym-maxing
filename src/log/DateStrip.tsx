import { useRef } from 'react'
import { CalendarBlank, CaretLeft, CaretRight } from '@phosphor-icons/react'
import { DAYS, DAY_LABEL, addDays, fromISODate, resolveDay, todayISO, weekStart, type Overrides, type WeekPlan } from '../plan'

const monthFmt = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' })

/** One week of dates with the session planned on each; arrows and a date picker reach any other date. */
export function DateStrip({ date, onDate, plan, overrides }: { date: string; onDate: (d: string) => void; plan: WeekPlan; overrides: Overrides }) {
  const today = todayISO()
  const start = weekStart(date)
  const picker = useRef<HTMLInputElement>(null)

  const openPicker = () => {
    const el = picker.current
    if (!el) return
    try {
      el.showPicker()
    } catch {
      el.focus()
    }
  }

  return (
    <div className="date-strip">
      <div className="date-strip-head">
        <b>{monthFmt.format(fromISODate(date))}</b>
        <div className="date-strip-nav">
          {weekStart(today) !== start && (
            <button className="pill" onClick={() => onDate(today)}>Today</button>
          )}
          <button className="round" aria-label="Previous week" onClick={() => onDate(addDays(date, -7))}>
            <CaretLeft size={16} aria-hidden />
          </button>
          <button className="round" aria-label="Next week" onClick={() => onDate(addDays(date, 7))}>
            <CaretRight size={16} aria-hidden />
          </button>
          <span className="round date-pick">
            <CalendarBlank size={16} aria-hidden />
            <input
              ref={picker}
              type="date"
              aria-label="Pick a date"
              value={date}
              onClick={openPicker}
              onChange={(e) => e.target.value && onDate(e.target.value)}
            />
          </span>
        </div>
      </div>
      <nav className="days">
        {DAYS.map((d, i) => {
          const iso = addDays(start, i)
          const planned = resolveDay(plan, overrides, iso)
          return (
            <button
              key={iso}
              className={[iso === date ? 'active' : '', planned.overridden ? 'changed' : ''].join(' ')}
              aria-current={iso === date ? 'date' : undefined}
              aria-label={`${DAY_LABEL[d]} ${fromISODate(iso).getDate()}, ${planned.name || 'no session'}`}
              onClick={() => onDate(iso)}
            >
              <small className="wd">{DAY_LABEL[d]}</small>
              <b>{fromISODate(iso).getDate()}</b>
              <small>{planned.name || '—'}</small>
              {iso === today && <span className="dot" />}
            </button>
          )
        })}
      </nav>
    </div>
  )
}
