import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Minus, Plus, TrendUp, X } from '@phosphor-icons/react'
import type { Exercise } from '../muscles'
import { fromISODate } from '../plan'
import {
  LOAD_INPUT_LABEL, REP_TARGET, effectiveLoad, formatLoad, groupSessions, kg, nextSetDefaults, pickerRange,
  snapToStep, summarizeSession, type LoggedSet, type NewSet,
} from './load'
import type { WorkoutStore } from './store'

const shortDate = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' })

type Props = {
  ex: Exercise
  date: string
  store: WorkoutStore
  /** This exercise's sets on `date`, in the order they were logged. */
  sets: LoggedSet[]
  onAdd: (s: NewSet) => Promise<string | null>
  onDelete: (id: string) => Promise<string | null>
}

/**
 * Logs sets for one exercise on one date. After the first set ever, a row of weight chips is
 * centred on the last weight used, with that weight and its reps pre-selected, so one tap on
 * "Log set" repeats the last set.
 */
export function ExerciseLogger({ ex, date, store, sets, onAdd, onDelete }: Props) {
  const [past, setPast] = useState<LoggedSet[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    setPast(null)
    store.history(ex.code, { before: date }).then(({ sets, error }) => {
      if (!alive) return
      setPast(sets)
      setError(error)
    })
    return () => {
      alive = false
    }
  }, [store, ex.code, date])

  const sessions = useMemo(() => groupSessions(past ?? []).slice(0, 5), [past])
  const lastSession = sessions[0]?.sets
  const defaults = useMemo(() => nextSetDefaults(ex, lastSession), [ex, lastSession])

  // Today's last set wins over last session; otherwise start from last session.
  const lastToday = sets[sets.length - 1]
  const seedWeight = lastToday?.weight_kg ?? defaults.weight
  const seedReps = lastToday?.reps ?? defaults.reps
  const [weight, setWeight] = useState<number | null>(null)
  const [reps, setReps] = useState<number | null>(null)
  const seeded = useRef(false)
  useEffect(() => {
    if (past == null || seeded.current) return
    seeded.current = true
    setWeight(seedWeight ?? (ex.load_type === 'bodyweight' ? 0 : ex.min_kg ?? ex.step_kg * 4))
    setReps(seedReps ?? REP_TARGET)
  }, [past, seedWeight, seedReps, ex])

  const step = ex.step_kg || 2.5
  const hasHistory = seedWeight != null && !(ex.load_type === 'bodyweight' && !seedWeight)
  const chips = useMemo(() => (hasHistory ? pickerRange(ex, seedWeight ?? 0) : []), [hasHistory, ex, seedWeight])

  const chipRow = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    // Centre the selected chip in the row.
    const row = chipRow.current
    const sel = row?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (row && sel) row.scrollLeft = sel.offsetLeft - row.clientWidth / 2 + sel.clientWidth / 2
  }, [chips, weight])

  const log = async () => {
    if (weight == null || reps == null) return
    setBusy(true)
    const err = await onAdd({
      performed_on: date,
      exercise_code: ex.code,
      reps,
      weight_kg: weight,
      set_index: Math.max(0, ...sets.map((s) => s.set_index)) + 1,
    })
    setBusy(false)
    setError(err)
  }

  const remove = async (id: string) => setError(await onDelete(id))

  const bumpWeight = (dir: 1 | -1) =>
    setWeight((w) => Math.min(ex.max_kg ?? 1000, Math.max(0, snapToStep((w ?? 0) + dir * step, step))))
  const bumpReps = (dir: 1 | -1) => setReps((r) => Math.min(200, Math.max(0, (r ?? 0) + dir)))

  const showTotal = ex.load_type === 'plates_per_side' || ex.load_type === 'dumbbell_each'

  return (
    <div className="logger">
      {sets.length > 0 && (
        <ol className="logged">
          {sets.map((s, i) => (
            <li key={s.id}>
              <span className="set-no">{i + 1}</span>
              <span>
                <b>{s.reps ?? '?'}</b> reps · {formatLoad(ex, s.weight_kg)}
              </span>
              <button className="set-del" aria-label={`Delete set ${i + 1}`} onClick={() => remove(s.id)}>
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ol>
      )}

      {past == null ? (
        <p className="muted logger-note">Loading history…</p>
      ) : (
        <>
          {chips.length > 0 && (
            <div className="weight-chips" ref={chipRow} role="group" aria-label="Quick weight">
              {chips.map((w) => (
                <button
                  key={w}
                  aria-pressed={weight === w}
                  className={[w === seedWeight ? 'last' : '', w === defaults.suggested ? 'up' : ''].join(' ')}
                  onClick={() => setWeight(w)}
                >
                  {ex.load_type === 'assisted' ? `−${+w.toFixed(2)}` : +w.toFixed(2)}
                </button>
              ))}
            </div>
          )}

          {defaults.suggested != null && sets.length === 0 && (
            <button className="suggest" onClick={() => setWeight(defaults.suggested)}>
              <TrendUp size={15} aria-hidden />
              {REP_TARGET}+ reps on every set last time. Try {formatLoad(ex, defaults.suggested)}
            </button>
          )}

          <div className="steppers">
            <Stepper
              label={`${LOAD_INPUT_LABEL[ex.load_type]} (kg)`}
              value={weight}
              display={weight == null ? '–' : ex.load_type === 'assisted' && weight > 0 ? `−${+weight.toFixed(2)}` : String(+weight.toFixed(2))}
              hint={showTotal && weight != null ? `${kg(effectiveLoad(ex, weight))} total` : undefined}
              onDec={() => bumpWeight(-1)}
              onInc={() => bumpWeight(1)}
              onSet={(v) => setWeight(v == null ? null : Math.min(1000, Math.max(0, v)))}
            />
            <Stepper
              label="Reps"
              value={reps}
              display={reps == null ? '–' : String(reps)}
              onDec={() => bumpReps(-1)}
              onInc={() => bumpReps(1)}
              onSet={(v) => setReps(v == null ? null : Math.min(200, Math.max(0, Math.round(v))))}
            />
          </div>

          <button className="btn-log" onClick={log} disabled={busy || weight == null || reps == null}>
            <Plus size={16} aria-hidden /> {busy ? 'Saving…' : `Log set ${sets.length + 1}`}
          </button>

          {sessions.length > 0 && (
            <div className="history">
              <h4>Last sessions</h4>
              <ul>
                {sessions.map((s) => (
                  <li key={s.date}>
                    <span className="muted">{shortDate.format(fromISODate(s.date))}</span>
                    <span>{summarizeSession(ex, s.sets)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      {error && <p className="form-msg error" role="alert">{error}</p>}
    </div>
  )
}

function Stepper(props: {
  label: string
  value: number | null
  display: string
  hint?: string
  onDec: () => void
  onInc: () => void
  onSet: (v: number | null) => void
}) {
  const [text, setText] = useState<string | null>(null)
  return (
    <div className="stepper">
      <span className="stepper-label">{props.label}</span>
      <div className="stepper-row">
        <button aria-label={`Less ${props.label}`} onClick={props.onDec}>
          <Minus size={16} aria-hidden />
        </button>
        <input
          inputMode="decimal"
          aria-label={props.label}
          value={text ?? props.display}
          onFocus={(e) => {
            setText(props.value == null ? '' : String(props.value))
            requestAnimationFrame(() => e.target.select())
          }}
          onChange={(e) => {
            setText(e.target.value)
            const n = parseFloat(e.target.value.replace(',', '.'))
            props.onSet(Number.isFinite(n) ? n : null)
          }}
          onBlur={() => setText(null)}
        />
        <button aria-label={`More ${props.label}`} onClick={props.onInc}>
          <Plus size={16} aria-hidden />
        </button>
      </div>
      {props.hint && <small className="muted stepper-hint">{props.hint}</small>}
    </div>
  )
}
