import { EXERCISE_BY_CODE } from './muscles'
import type { CoachAdvice } from './coach'
import './coach.css'

const MAX_LINES = 4

export function CoachCard({ advice }: { advice: CoachAdvice }) {
  const lines = advice.exercises.slice(0, MAX_LINES)
  return (
    <section className="coach-card" aria-label="Daily coach">
      <h3 className="coach-title">{advice.title}</h3>
      <p className="coach-summary">{advice.summary}</p>
      {advice.caution && <p className="coach-caution">{advice.caution}</p>}
      {lines.length > 0 && (
        <ul className="coach-list">
          {lines.map((item) => {
            const ex = EXERCISE_BY_CODE.get(item.code)
            return (
              <li key={item.code} className="coach-line">
                <span className="coach-code">{item.code}</span>
                <span className="coach-line-body">
                  <b>{ex?.name_en ?? item.code}</b>
                  <small>
                    {item.suggestedSets} × {item.suggestedReps}
                    {item.suggestedWeightHint ? ` · ${item.suggestedWeightHint}` : ''}
                  </small>
                  <small className="coach-reason">{item.reason}</small>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      <p className="coach-disclaimer">{advice.disclaimer}</p>
    </section>
  )
}
