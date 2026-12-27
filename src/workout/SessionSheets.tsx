import { useEffect, useId, useState, type ReactNode } from 'react'
import { fromDisplayWeight, toDisplayWeight, type Units } from '../account/profile'
import { BODY_WEIGHT_MAX, BODY_WEIGHT_MIN, normalizeBodyWeight } from '../log/bodyWeight'
import { Stepper } from '../log/Stepper'

/** Dimmed overlay for confirmations and the end-of-session step. */
export function Sheet({ title, children, onClose }: {
  title: string
  children: ReactNode
  onClose: () => void
}) {
  const id = useId()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="session-sheet" role="presentation" onClick={onClose}>
      <div
        className="session-sheet-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id={id}>{title}</h3>
        {children}
      </div>
    </div>
  )
}

export function ConfirmEnd({ missing, onCancel, onConfirm }: {
  missing: string[]
  onCancel: () => void
  onConfirm: () => void
}) {
  const n = missing.length
  return (
    <Sheet title="End this workout?" onClose={onCancel}>
      <p>
        {n === 1
          ? `${missing[0]} has no logged sets.`
          : `${n} planned machines have no logged sets: ${missing.join(', ')}.`}
        {' '}End the session anyway?
      </p>
      <div className="session-sheet-actions">
        <button type="button" className="btn-quiet" onClick={onCancel}>Keep going</button>
        <button type="button" className="btn-log" onClick={onConfirm}>End anyway</button>
      </div>
    </Sheet>
  )
}

export function ConfirmRemove({ name, sets, onCancel, onKeep, onDelete }: {
  name: string
  sets: number
  onCancel: () => void
  onKeep: () => void
  onDelete: () => void
}) {
  return (
    <Sheet title={`Remove ${name}?`} onClose={onCancel}>
      <p>
        This only changes this date’s workout. {sets} logged {sets === 1 ? 'set stays' : 'sets stay'} unless you delete {sets === 1 ? 'it' : 'them'}.
      </p>
      <div className="session-sheet-actions stacked">
        <button type="button" className="btn-log" onClick={onKeep}>Keep the sets</button>
        <button type="button" className="btn-quiet danger" onClick={onDelete}>Delete the sets</button>
        <button type="button" className="btn-quiet" onClick={onCancel}>Cancel</button>
      </div>
    </Sheet>
  )
}

export function BodyWeightStep({ units, initialKg, busy, error, onSkip, onSave }: {
  units: Units
  initialKg: number | null
  busy: boolean
  error: string | null
  onSkip: () => void
  onSave: (kg: number) => void
}) {
  const [kg, setKg] = useState<number | null>(initialKg)
  const display = toDisplayWeight(kg, units)
  const shown = display == null ? '' : String(display)
  const save = () => {
    const metric = normalizeBodyWeight(kg)
    if (metric == null) return
    onSave(metric)
  }
  const nudge = (dir: 1 | -1) => {
    const step = units === 'metric' ? 0.1 : 0.2
    const current = kg ?? initialKg ?? (units === 'metric' ? 70 : fromDisplayWeight(154, 'imperial') ?? 70)
    setKg(normalizeBodyWeight(current + dir * (units === 'metric' ? 0.1 : step)) ?? current)
  }
  return (
    <Sheet title="Body weight" onClose={onSkip}>
      <p className="muted">Optional. Saved against this date so you can chart it later. Skip if you didn’t weigh in.</p>
      <Stepper
        label={units === 'metric' ? 'Weight (kg)' : 'Weight (lb)'}
        value={display}
        display={shown}
        hint={`${units === 'metric' ? BODY_WEIGHT_MIN : 44}–${units === 'metric' ? BODY_WEIGHT_MAX : 880} ${units === 'metric' ? 'kg' : 'lb'}`}
        onDec={() => nudge(-1)}
        onInc={() => nudge(1)}
        onSet={(v) => setKg(fromDisplayWeight(v, units))}
      />
      {error && <p className="form-msg error" role="alert">{error}</p>}
      <div className="session-sheet-actions">
        <button type="button" className="btn-quiet" onClick={onSkip} disabled={busy}>Skip</button>
        <button type="button" className="btn-log" onClick={save} disabled={busy || normalizeBodyWeight(kg) == null}>
          {busy ? 'Saving…' : 'Save and finish'}
        </button>
      </div>
    </Sheet>
  )
}
