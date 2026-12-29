import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, X } from '@phosphor-icons/react'
import type { Exercise } from '../muscles'
import { latestBodyWeight, normalizeBodyWeight } from './bodyWeight'
import {
  DEFAULT_SPEED_KMH, clampCalories, clampSpeed, clampTime, distanceKm, durationOf, estimateCalories, formatCardio, formatPace,
} from './cardio'
import { groupSessions, type LoggedSet, type NewSet } from './load'
import { Stepper } from './Stepper'
import { TargetEditor } from './TargetEditor'
import type { Target } from './targets'
import type { WorkoutStore } from './store'

type Props = {
  ex: Exercise
  date: string
  store: WorkoutStore
  sets: LoggedSet[]
  target: Target
  onTarget: (t: Target) => void
  onAdd: (s: NewSet) => Promise<string | null>
  onDelete: (id: string) => Promise<string | null>
  onUpdate?: (id: string, patch: { reps: number; weight_kg: number | null; duration_min: number; speed_kmh: number; calories: number | null }) => Promise<string | null>
  autosave?: boolean
}

const SAVE_DELAY = 400

/** Logs a treadmill block as time, speed and calories. Pace and distance are shown from those. */
export function CardioLogger({ ex, date, store, sets, target, onTarget, onAdd, onDelete, onUpdate, autosave }: Props) {
  const [past, setPast] = useState<LoggedSet[] | null>(null)
  const [weightKg, setWeightKg] = useState(75)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const current = sets[0] ?? null
  const [minutes, setMinutes] = useState<number | null>(null)
  const [speed, setSpeed] = useState<number | null>(null)
  const [calories, setCalories] = useState<number | null>(null)
  const seeded = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    let alive = true
    setPast(null)
    seeded.current = false
    Promise.all([
      store.history(ex.code, { before: date }),
      store.loadBodyWeights(),
    ]).then(([history, weights]) => {
      if (!alive) return
      setPast(history.sets)
      setError(history.error ?? weights.error)
      setWeightKg(normalizeBodyWeight(latestBodyWeight(weights.rows)?.weight_kg) ?? 75)
    })
    return () => {
      alive = false
    }
  }, [store, ex.code, date])

  const last = useMemo(() => groupSessions(past ?? [])[0]?.sets[0], [past])

  useEffect(() => {
    if (past == null || seeded.current) return
    seeded.current = true
    const source = current ?? last
    setMinutes(source ? durationOf(source) || target.reps : target.reps)
    setSpeed(source?.speed_kmh ?? DEFAULT_SPEED_KMH)
    setCalories(source?.calories ?? null)
  }, [past, current, last, target.reps])

  const payload = (mins: number, spd: number, kcal: number | null): NewSet => ({
    performed_on: date,
    exercise_code: ex.code,
    reps: Math.round(mins),
    weight_kg: 0,
    duration_min: mins,
    speed_kmh: spd,
    calories: kcal,
    set_index: current?.set_index ?? Math.max(0, ...sets.map((s) => s.set_index)) + 1,
  })

  const save = async (mins: number, spd: number, kcal: number | null) => {
    if (mins <= 0 || spd <= 0) return
    setBusy(true)
    const row = payload(mins, spd, kcal)
    const err = current && onUpdate
      ? await onUpdate(current.id, {
        reps: row.reps ?? 0,
        weight_kg: 0,
        duration_min: mins,
        speed_kmh: spd,
        calories: kcal,
      })
      : await onAdd(row)
    setBusy(false)
    setError(err)
  }

  const queueSave = (mins: number | null, spd: number | null, kcal: number | null) => {
    if (!autosave || mins == null || spd == null || mins <= 0 || spd <= 0) return
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void save(mins, spd, kcal), SAVE_DELAY)
  }

  useEffect(() => () => clearTimeout(timer.current), [])

  const bumpTime = (dir: 1 | -1) => {
    const next = clampTime((minutes ?? 0) + dir)
    setMinutes(next)
    queueSave(next, speed, calories)
  }
  const bumpSpeed = (dir: 1 | -1) => {
    const next = clampSpeed((speed ?? 0) + dir * 0.5)
    setSpeed(next)
    queueSave(minutes, next, calories)
  }
  const bumpCalories = (dir: 1 | -1) => {
    const next = clampCalories((calories ?? 0) + dir * 10)
    setCalories(next)
    queueSave(minutes, speed, next)
  }

  const estimated = minutes != null && speed != null ? estimateCalories(minutes, speed, weightKg) : 0
  const pace = speed != null ? formatPace(speed) : null
  const km = minutes != null && speed != null ? distanceKm(minutes, speed) : 0

  const log = async () => {
    if (minutes == null || speed == null) return
    const kcal = calories ?? (estimated || null)
    setCalories(kcal)
    await save(minutes, speed, kcal)
  }

  return (
    <div className="logger cardio-logger">
      <TargetEditor target={target} onChange={onTarget} cardio />
      {sets.length > 0 && (
        <ol className="logged">
          {sets.map((s) => (
            <li key={s.id}>
              <span className="set-no">1</span>
              <span>{formatCardio(s)}</span>
              <button className="set-del" aria-label="Delete treadmill block" onClick={() => void onDelete(s.id).then(setError)}>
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
          {last && sets.length === 0 && <p className="muted logger-note">Last time: {formatCardio(last)}</p>}
          <div className="steppers cardio">
            <Stepper
              label="Time (min)"
              value={minutes}
              display={minutes == null ? '–' : String(minutes)}
              onDec={() => bumpTime(-1)}
              onInc={() => bumpTime(1)}
              onSet={(v) => {
                const next = v == null ? null : clampTime(v)
                setMinutes(next)
                queueSave(next, speed, calories)
              }}
            />
            <Stepper
              label="Speed (km/h)"
              value={speed}
              display={speed == null ? '–' : String(speed)}
              hint={pace ?? undefined}
              onDec={() => bumpSpeed(-1)}
              onInc={() => bumpSpeed(1)}
              onSet={(v) => {
                const next = v == null ? null : clampSpeed(v)
                setSpeed(next)
                queueSave(minutes, next, calories)
              }}
            />
            <Stepper
              label="Calories"
              value={calories}
              display={calories == null ? '–' : String(calories)}
              hint={estimated ? `About ${estimated} kcal at ${weightKg} kg` : undefined}
              onDec={() => bumpCalories(-1)}
              onInc={() => bumpCalories(1)}
              onSet={(v) => {
                const next = v == null ? null : clampCalories(v)
                setCalories(next)
                queueSave(minutes, speed, next)
              }}
            />
          </div>
          <p className="muted logger-note">
            {km > 0 ? `${km} km` : 'Distance shows once time and speed are set'}
            {pace ? ` · ${pace}` : ''}
            {'. '}Copy calories from the treadmill, or leave them blank to use the estimate.
          </p>
          {(!autosave || !current) && (
            <button className="btn-log" onClick={() => void log()} disabled={busy || minutes == null || speed == null || minutes <= 0 || speed <= 0}>
              <Plus size={16} aria-hidden /> {busy ? 'Saving…' : current ? 'Update treadmill' : 'Log treadmill'}
            </button>
          )}
          {autosave && current && <p className="muted logger-note">{busy ? 'Saving…' : 'Saved as you change the numbers.'}</p>}
        </>
      )}
      {error && <p className="form-msg error" role="alert">{error}</p>}
    </div>
  )
}
