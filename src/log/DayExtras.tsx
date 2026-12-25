import { Plus } from '@phosphor-icons/react'
import { EXERCISE_BY_CODE } from '../muscles'
import type { DayPlan } from '../plan'
import { AddExercise } from './AddExercise'

const PULL_EXTRAS = [
  { code: 'B04', note: 'Extra pull' },
  { code: 'B13', note: 'Extra pull' },
  { code: 'B23', note: 'Extra pull' },
  { code: 'D01', note: 'Extra pull' },
  { code: 'D02', note: 'Extra pull' },
]

const AFTER = [
  { code: 'G01', note: 'Cardio after' },
  { code: 'E01', note: 'Legs if you want' },
  { code: 'E08', note: 'Legs if you want' },
]

function isPullDay(day: DayPlan) {
  return /pull/i.test(day.name) || day.exercises.some((c) => c.startsWith('B') || c.startsWith('D0'))
}

/** Leftover pull work, plus optional cardio or legs, that are not already on the day. */
export function suggestionsFor(day: DayPlan, exclude: string[]) {
  const taken = new Set([...day.exercises, ...exclude])
  const pool = [...(isPullDay(day) ? PULL_EXTRAS : []), ...AFTER]
  return pool.flatMap((item) => {
    const ex = EXERCISE_BY_CODE.get(item.code)
    if (!ex || taken.has(item.code)) return []
    taken.add(item.code)
    return [{ ...item, ex }]
  })
}

/** Suggestions and the full catalog picker, for anything extra on this workout day. */
export function DayExtras({ dayPlan, exclude, onAdd }: {
  dayPlan: DayPlan
  exclude: string[]
  onAdd: (code: string) => void
}) {
  const suggestions = suggestionsFor(dayPlan, exclude)
  return (
    <section className="day-extras">
      <h3>Optional extras<small>{suggestions.length}</small></h3>
      <p className="muted day-extras-lead">
        Add more if you feel like it: extra pull work, legs, or treadmill after the plan.
      </p>
      {suggestions.length > 0 && (
        <ul className="suggest-list">
          {suggestions.map(({ code, note, ex }) => (
            <li key={code}>
              <span className="code">{ex.code}</span>
              <span className="suggest-name">
                <b>{ex.name_en}</b>
                <small className="muted">{note} · {ex.name_it}</small>
              </span>
              <button className="pill" onClick={() => onAdd(code)} aria-label={`Add ${ex.name_en}`}>
                <Plus size={14} aria-hidden /> Add
              </button>
            </li>
          ))}
        </ul>
      )}
      <AddExercise label="Add any other machine" exclude={exclude} onAdd={onAdd} />
    </section>
  )
}
