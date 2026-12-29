import { useState } from 'react'
import { CaretDown, Target as TargetIcon } from '@phosphor-icons/react'
import { Stepper } from './Stepper'
import { TARGET_MAX, type Target } from './targets'

/** "Target 3 × 10", which opens to change it. Changes save straight away. Cardio uses minutes. */
export function TargetEditor({ target, onChange, cardio }: { target: Target; onChange: (t: Target) => void; cardio?: boolean }) {
  const [open, setOpen] = useState(false)
  const set = (key: keyof Target, n: number | null) => {
    if (n == null) return // an empty box while typing
    const v = Math.min(TARGET_MAX[key], Math.max(1, Math.round(n)))
    if (v !== target[key]) onChange({ ...target, [key]: v })
  }
  const stepper = (key: keyof Target, label: string) => (
    <Stepper
      label={label}
      value={target[key]}
      display={String(target[key])}
      onDec={() => set(key, target[key] - 1)}
      onInc={() => set(key, target[key] + 1)}
      onSet={(n) => set(key, n)}
    />
  )
  return (
    <div className="target">
      <button className="pill" aria-expanded={open} onClick={() => setOpen(!open)}>
        <TargetIcon size={15} aria-hidden /> Target {cardio ? `${target.reps} min` : `${target.sets} × ${target.reps}`}
        <CaretDown className="target-caret" size={13} aria-hidden />
      </button>
      {open && (
        <>
          <div className="steppers">
            {cardio ? stepper('reps', 'Target minutes') : (
              <>
                {stepper('sets', 'Target sets')}
                {stepper('reps', 'Target reps')}
              </>
            )}
          </div>
          <small className="muted">Used every day this machine is in your plan.</small>
        </>
      )}
    </div>
  )
}
