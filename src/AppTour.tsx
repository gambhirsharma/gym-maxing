import { useEffect, useState } from 'react'
import type { TabId } from './nav/TabBar'
import { TOUR_STEPS } from './tour'

type Props = {
  onTab: (tab: TabId) => void
  onDone: () => void
}

/** Overlay tour shown the first time this account opens the app. */
export function AppTour({ onTab, onDone }: Props) {
  const [index, setIndex] = useState(0)
  const step = TOUR_STEPS[index]
  const last = index === TOUR_STEPS.length - 1

  useEffect(() => {
    onTab(step.tab)
  }, [step.tab, onTab])

  return (
    <div className="app-tour" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <div className="app-tour-card">
        <p className="setup-kicker">App tour · {index + 1} of {TOUR_STEPS.length}</p>
        <h2 id="tour-title">{step.title}</h2>
        <p>{step.body}</p>
        <div className="setup-actions">
          <button type="button" className="btn ghost" onClick={onDone}>Skip tour</button>
          {index > 0 && (
            <button type="button" className="btn ghost" onClick={() => setIndex((i) => i - 1)}>Back</button>
          )}
          <button
            type="button"
            className="btn primary"
            onClick={() => (last ? onDone() : setIndex((i) => i + 1))}
          >
            {last ? 'Start training' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  )
}
