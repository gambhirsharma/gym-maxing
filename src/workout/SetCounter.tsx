import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Camera, Check, CloudCheck, DeviceMobile, Minus, Plus, TrendUp, WarningCircle, X } from '@phosphor-icons/react'
import type { Exercise } from '../muscles'
import { CardioLogger } from '../log/CardioLogger'
import { isCardio } from '../log/cardio'
import {
  LOAD_INPUT_LABEL, effectiveLoad, formatLoad, groupSessions, kg, nextSetDefaults, snapToStep,
  summarizeSession, type LoggedSet, type NewSet,
} from '../log/load'
import { useSync } from '../log/offline'
import { SET_GONE, type SetPatch, type WorkoutStore } from '../log/store'
import { Stepper } from '../log/Stepper'
import { TargetEditor } from '../log/TargetEditor'
import type { Target } from '../log/targets'
import { hapticRep, hapticSet } from '../native'
import { PoseCounter } from './pose/PoseCounter'

const SAVE_DELAY = 400
/** Shortcuts around the target, e.g. 10 → 6, 8, 10, 12, 15. */
const quickReps = (target: number) => {
  const near = [target - 4, target - 2, target, target + 2, target + 5].filter((n) => n > 0)
  for (let n = target + 7; near.length < 5; n += 2) near.push(n)
  return near
}

/** One set being counted. It keeps its own values, so a late save can't touch the set after it. */
type Slot = { id: string | null; reps: number; weight: number | null; saved: { reps: number; weight: number | null } | null }
const emptySlot = (weight: number | null): Slot => ({ id: null, reps: 0, weight, saved: null })

export type SetActions = {
  add: (s: NewSet) => Promise<{ set: LoggedSet | null; error: string | null }>
  update: (id: string, patch: SetPatch) => Promise<string | null>
  remove: (id: string) => Promise<string | null>
}

/** Counts reps for one machine. Every change saves by itself; there is no save button. */
type CounterProps = {
  ex: Exercise
  date: string
  store: WorkoutStore
  /** This exercise's sets on `date`, in the order they were logged. */
  sets: LoggedSet[]
  target: Target
  onTarget: (t: Target) => void
  actions: SetActions
  /** Goes to the next unfinished machine; null when this is the last one. */
  onNext: (() => void) | null
  /** Starts the rest timer after Next set or Next machine. */
  onRest?: () => void
}

export function SetCounter(props: CounterProps) {
  if (isCardio(props.ex)) {
    return (
      <div className="counter">
        <CardioLogger
          ex={props.ex}
          date={props.date}
          store={props.store}
          sets={props.sets}
          target={props.target}
          onTarget={props.onTarget}
          onAdd={async (s) => (await props.actions.add(s)).error}
          onDelete={props.actions.remove}
          onUpdate={props.actions.update}
          autosave
        />
        {props.onNext && props.sets.some((s) => (s.duration_min ?? s.reps ?? 0) > 0) && (
          <div className="counter-actions">
            <button className="btn-log" onClick={() => { props.onRest?.(); props.onNext?.() }}>Next machine <ArrowRight size={16} aria-hidden /></button>
          </div>
        )}
      </div>
    )
  }
  return <StrengthSetCounter {...props} />
}

function StrengthSetCounter({ ex, date, store, sets, target, onTarget, actions, onNext, onRest }: CounterProps) {
  const [past, setPast] = useState<LoggedSet[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [camera, setCamera] = useState(false)
  const slot = useRef<Slot>(emptySlot(null))
  const [, rerender] = useState(0)
  const sync = useSync(store)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const latest = useRef({ sets, actions })
  latest.current = { sets, actions }

  useEffect(() => {
    let alive = true
    store.history(ex.code, { before: date }).then(({ sets, error }) => {
      if (!alive) return
      setPast(sets)
      setError(error)
    })
    return () => {
      alive = false
    }
  }, [store, ex.code, date])

  const lastSession = useMemo(() => groupSessions(past ?? [])[0], [past])
  const defaults = useMemo(() => nextSetDefaults(ex, lastSession?.sets, target.reps), [ex, lastSession, target.reps])

  // Start from today's last weight, then last session's, then the machine's lightest.
  useEffect(() => {
    if (past == null || slot.current.weight != null) return
    const today = latest.current.sets.at(-1)?.weight_kg
    slot.current.weight = today ?? defaults.weight ?? (ex.load_type === 'bodyweight' ? 0 : ex.min_kg ?? ex.step_kg * 4)
    rerender((n) => n + 1)
  }, [past, defaults, ex])

  /** Saves one slot. Saves run one after another, so an update never overtakes its insert. */
  const save = useCallback((s: Slot) => {
    clearTimeout(timer.current)
    queue.current = queue.current.then(async () => {
      const { reps, weight } = s
      if (s.saved ? s.saved.reps === reps && s.saved.weight === weight : reps === 0) {
        setStatus((x) => (x === 'saving' ? 'saved' : x))
        return
      }
      const { sets, actions } = latest.current
      let err: string | null
      if (s.id && reps === 0) {
        err = await actions.remove(s.id)
        if (!err) Object.assign(s, { id: null, saved: null })
      } else if (s.id) {
        err = await actions.update(s.id, { reps, weight_kg: weight })
        if (!err) s.saved = { reps, weight }
        if (err === SET_GONE) {
          // Deleted somewhere else, but still being counted here: save it as a new set.
          Object.assign(s, { id: null, saved: null })
          return void save(s)
        }
      } else {
        const r = await actions.add({
          performed_on: date,
          exercise_code: ex.code,
          reps,
          weight_kg: weight,
          set_index: Math.max(0, ...sets.map((x) => x.set_index)) + 1,
        })
        err = r.error
        if (r.set) Object.assign(s, { id: r.set.id, saved: { reps, weight } })
      }
      setError(err)
      setStatus(err ? 'idle' : 'saved')
    })
    return queue.current
  }, [date, ex.code])

  const change = (patch: Partial<Pick<Slot, 'reps' | 'weight'>>) => {
    const s = slot.current
    Object.assign(s, patch)
    rerender((n) => n + 1)
    if (s.reps === 0 && !s.id) return
    setStatus('saving')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void save(s), SAVE_DELAY)
  }

  // Don't lose the last taps when the machine is closed or the phone is locked.
  useEffect(() => {
    const flush = () => void save(slot.current)
    const onHide = () => document.visibilityState === 'hidden' && flush()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [save])

  const switchTo = (next: Slot) => {
    void save(slot.current)
    if (next.reps === 0 && slot.current.reps > 0) void hapticSet()
    slot.current = next
    rerender((n) => n + 1)
  }
  const edit = (s: LoggedSet) => {
    if (s.id === slot.current.id) return
    const values = { reps: s.reps ?? 0, weight: s.weight_kg }
    switchTo({ id: s.id, ...values, saved: values })
  }
  const removeSet = async (id: string) => {
    if (slot.current.id === id) {
      change({ reps: 0 })
      return
    }
    setError(await actions.remove(id))
  }

  const { id, reps, weight } = slot.current
  const uploading = id != null && sync.waiting.has(id)
  const stuck = uploading && (sync.connection !== 'ok' || sync.refused != null)
  const at = id ? sets.findIndex((s) => s.id === id) : -1
  const setNo = at >= 0 ? at + 1 : sets.length + 1
  // Counts the set on screen from the first tap, before its save returns.
  const done = sets.length + (reps > 0 && at < 0 ? 1 : 0)
  const complete = done >= target.sets
  const step = ex.step_kg || 2.5
  const bumpWeight = (dir: 1 | -1) =>
    change({ weight: Math.min(ex.max_kg ?? 1000, Math.max(0, snapToStep((weight ?? 0) + dir * step, step))) })
  const setReps = (n: number) => {
    const next = Math.min(200, Math.max(0, n))
    if (next > reps) void hapticRep()
    change({ reps: next })
  }
  const showTotal = ex.load_type === 'plates_per_side' || ex.load_type === 'dumbbell_each'

  if (past == null) return <p className="muted counter-loading">Loading your last session…</p>

  const nextSet = (
    <button key="set" className={complete ? 'btn-quiet' : 'btn-log'} disabled={reps === 0} onClick={() => { onRest?.(); switchTo(emptySlot(weight)) }}>
      <Plus size={16} aria-hidden /> {complete ? 'Extra set' : 'Next set'}
    </button>
  )
  return (
    <div className="counter">
      <TargetEditor target={target} onChange={onTarget} />
      {lastSession && <p className="muted counter-last">Last time: {summarizeSession(ex, lastSession.sets)}</p>}

      <div className="counter-head">
        <b>Set {setNo}{setNo <= target.sets && <span className="muted"> of {target.sets}</span>}</b>
        <span className="save-state" role="status">
          {status === 'saving' || (status === 'saved' && uploading && !stuck)
            ? <span className="muted">Saving…</span>
            : status === 'saved' && (stuck
              ? <><DeviceMobile size={15} aria-hidden /> Saved on this device</>
              : <><CloudCheck size={15} aria-hidden /> Saved</>)}
        </span>
      </div>

      <div className="rep-counter">
        <button aria-label="One rep less" disabled={reps === 0} onClick={() => setReps(reps - 1)}>
          <Minus size={24} aria-hidden />
        </button>
        <div aria-live="polite"><b>{reps}</b><small className="muted">of {target.reps} reps</small></div>
        <button className="plus" aria-label="One rep more" onClick={() => setReps(reps + 1)}>
          <Plus size={28} aria-hidden />
        </button>
      </div>
      <button type="button" className="btn-quiet" onClick={() => setCamera(true)}>
        <Camera size={16} aria-hidden /> Count with camera
      </button>
      {camera && (
        <PoseCounter
          exercise={ex}
          initialReps={reps}
          onConfirm={(n) => { setReps(n); setCamera(false) }}
          onClose={() => setCamera(false)}
        />
      )}

      <div className="quick-reps" role="group" aria-label="Set reps to">
        {quickReps(target.reps).map((n) => (
          <button key={n} aria-pressed={reps === n} aria-label={`${n} reps`} onClick={() => setReps(n)}>{n}</button>
        ))}
      </div>

      <Stepper
        label={`${LOAD_INPUT_LABEL[ex.load_type]} (kg)`}
        value={weight}
        display={weight == null ? '–' : ex.load_type === 'assisted' && weight > 0 ? `−${+weight.toFixed(2)}` : String(+weight.toFixed(2))}
        hint={showTotal && weight != null ? `${kg(effectiveLoad(ex, weight))} total` : undefined}
        onDec={() => bumpWeight(-1)}
        onInc={() => bumpWeight(1)}
        // An empty box while typing keeps the last weight.
        onSet={(v) => v != null && change({ weight: Math.min(ex.max_kg ?? 1000, Math.max(0, v)) })}
      />
      {defaults.suggested != null && sets.length === 0 && weight !== defaults.suggested && (
        <button className="suggest" onClick={() => change({ weight: defaults.suggested })}>
          <TrendUp size={15} aria-hidden />
          {target.reps}+ reps on every set last time. Try {formatLoad(ex, defaults.suggested)}
        </button>
      )}

      {error && (
        <p className="form-msg error" role="alert">
          <WarningCircle className="icon" size={16} aria-hidden /> {error}
          <button className="pill" onClick={() => { setStatus('saving'); void save(slot.current) }}>Try again</button>
        </p>
      )}

      <div className="counter-actions">
        {nextSet}
        {complete && onNext && (
          <button className="btn-log" onClick={() => { onRest?.(); onNext() }}>Next machine <ArrowRight size={16} aria-hidden /></button>
        )}
      </div>

      {sets.length > 0 && (
        <ol className="logged counter-sets" aria-label="Sets done">
          {sets.map((s, i) => (
            <li key={s.id} className={s.id === id ? 'current' : ''}>
              <button className="counter-set" aria-label={`Edit set ${i + 1}`} onClick={() => edit(s)}>
                <span className="set-no">{s.id === id ? i + 1 : <Check size={12} aria-hidden />}</span>
                <span><b>{s.reps ?? '?'}</b> reps · {formatLoad(ex, s.weight_kg)}</span>
              </button>
              <button className="set-del" aria-label={`Delete set ${i + 1}`} onClick={() => void removeSet(s.id)}>
                <X size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
