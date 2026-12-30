import { useId, useState } from 'react'
import type { Exercise } from './muscles'
import './machineCard.css'

/** Shared drawing used when an exercise has no image of its own. */
export const MACHINE_IMAGE_FALLBACK = '/machines/bodyweight.svg'

/** Resolve the drawing path for a machine card, falling back to the bodyweight figure. */
export function machineImageSrc(ex: Pick<Exercise, 'image'>): string {
  const src = ex.image?.trim()
  return src ? src : MACHINE_IMAGE_FALLBACK
}

type Props = {
  exercise: Exercise
  /** Start with setup tips expanded. Mobile still collapses them behind the toggle. */
  defaultOpen?: boolean
}

/**
 * Machine card: drawing, English and Italian names, muscles, and setup tips.
 * Tips sit behind a toggle so the card stays short on a phone.
 */
export function MachineCard({ exercise, defaultOpen = false }: Props) {
  const [open, setOpen] = useState(defaultOpen)
  const tipsId = useId()
  const src = machineImageSrc(exercise)
  const tips = exercise.setup_tips ?? []
  const italian = exercise.name_it !== exercise.name_en ? exercise.name_it : null

  return (
    <article className={open ? 'machine-card is-open' : 'machine-card'}>
      <img
        className="machine-card-art"
        src={src}
        alt={`${exercise.name_en} setup`}
        width={200}
        height={140}
      />
      <div className="machine-card-copy">
        <p className="machine-card-code">{exercise.code}</p>
        <h3 className="machine-card-name">{exercise.name_en}</h3>
        {italian && <p className="machine-card-it">{italian}</p>}
        <p className="machine-card-muscles">
          <span>{exercise.primary.join(', ')}</span>
          {exercise.secondary.length > 0 && (
            <span className="machine-card-secondary"> · {exercise.secondary.join(', ')}</span>
          )}
        </p>
        {tips.length > 0 && (
          <>
            <button
              type="button"
              className="machine-card-toggle"
              aria-expanded={open}
              aria-controls={tipsId}
              onClick={() => setOpen((v) => !v)}
            >
              {open ? 'Hide setup' : 'Setup tips'}
            </button>
            <ol id={tipsId} className="machine-card-tips">
              {tips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ol>
          </>
        )}
      </div>
    </article>
  )
}
