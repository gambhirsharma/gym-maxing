import { useEffect, useRef, useState } from 'react'
import { CaretDown, Check, CheckCircle, Moon, X } from '@phosphor-icons/react'
import { AddExercise } from '../log/AddExercise'
import { DateStrip } from '../log/DateStrip'
import type { LoggedSet } from '../log/load'
import type { WorkoutStore } from '../log/store'
import { SyncBanner } from '../log/SyncBanner'
import { EXERCISE_BY_CODE, REGION_LABEL, type RegionId } from '../muscles'
import { todayISO, type DayPlan, type Overrides, type WeekPlan } from '../plan'
import { targetFor, type Target, type Targets } from '../log/targets'
import type { Progress } from './progress'
import { SetCounter, type SetActions } from './SetCounter'
import './workout.css'

/** Full-screen workout: what to train on the date, one card per machine, and progress against the plan. */
export function WorkoutPage({ date, onDate, plan, overrides, dayPlan, muscles, progress, sets, targets, onTarget, store, actions, syncError, onSignIn, onAddExercise, onClose, embedded }: {
  date: string
  onDate: (d: string) => void
  plan: WeekPlan
  overrides: Overrides
  dayPlan: DayPlan
  /** Primary muscles of the day. */
  muscles: RegionId[]
  progress: Progress
  sets: LoggedSet[]
  targets: Targets
  onTarget: (code: string, t: Target) => void
  store: WorkoutStore | null
  actions: SetActions
  syncError: string | null
  onSignIn: () => void
  onAddExercise: (code: string) => void
  onClose: () => void
  embedded?: boolean
}) {
  const [open, setOpen] = useState<string | null>(null)
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => setOpen(null), [date])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    if (open) list.current?.querySelector(`[data-code="${open}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [open])

  const codes = dayPlan.exercises.filter((c) => EXERCISE_BY_CODE.has(c))
  const finished = codes.length > 0 && progress.percent === 100
  /** The next unfinished machine after this one, wrapping round to any skipped earlier. */
  const nextAfter = (code: string) => {
    const i = codes.indexOf(code)
    return [...codes.slice(i + 1), ...codes.slice(0, i)].find((c) => (progress.counts.get(c) ?? 0) < targetFor(targets, c).sets) ?? null
  }

  return (
    <div className={embedded ? 'workout-page embedded' : 'workout-page'} role={embedded ? undefined : 'dialog'} aria-modal={embedded ? undefined : true} aria-label="Workout">
      <header className="workout-top">
        <div className="workout-title">
          <div>
            <small className="muted">{date === todayISO() ? 'Today’s workout' : 'Workout'}</small>
            <h2>{dayPlan.name || 'Workout'}</h2>
          </div>
          {!embedded && (
          <button className="round" aria-label="Close workout" onClick={onClose} autoFocus>
            <X size={18} aria-hidden />
          </button>
          )}
        </div>
        {codes.length > 0 && (
          <>
            <div
              className="progress"
              role="progressbar"
              aria-label="Workout progress"
              aria-valuenow={progress.percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span style={{ width: `${progress.percent}%` }} />
            </div>
            <div className="progress-text">
              <span><b>{progress.doneSets}</b> of {progress.totalSets} sets</span>
              <span><b>{progress.doneExercises}</b> of {codes.length} machines</span>
              <b className="progress-pct">{progress.percent}%</b>
            </div>
          </>
        )}
      </header>

      <main className="workout-body">
        <DateStrip date={date} onDate={onDate} plan={plan} overrides={overrides} />
        <SyncBanner store={store} onSignIn={onSignIn} />
        {syncError && <p className="form-msg error" role="alert">{syncError}</p>}

        {muscles.length > 0 && (
          <section>
            <h3>Train {date === todayISO() ? 'today' : 'this day'}</h3>
            <div className="chips">
              {muscles.map((r) => <span key={r} className="chip p">{REGION_LABEL[r]}</span>)}
            </div>
          </section>
        )}

        {finished && (
          <p className="workout-done" role="status">
            <CheckCircle className="icon" size={24} weight="fill" aria-hidden />
            <span><b>Workout complete.</b> Every machine in the plan is done.</span>
          </p>
        )}

        <section>
          <h3>Machines<small>{codes.length}</small></h3>
          {codes.length === 0 && (
            <p className="muted empty">
              <Moon className="icon" size={16} aria-hidden /> Nothing planned. Pick another day, or add a machine below.
            </p>
          )}
          <ul className="machines" ref={list}>
            {codes.map((code) => {
              const ex = EXERCISE_BY_CODE.get(code)!
              const count = progress.counts.get(code) ?? 0
              const target = targetFor(targets, code)
              const done = count >= target.sets
              const isOpen = open === code
              const next = nextAfter(code)
              return (
                <li key={code} data-code={code} className={[isOpen ? 'open' : '', done ? 'done' : ''].join(' ')}>
                  <button className="machine" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : code)}>
                    <span className="code">{done ? <Check size={14} aria-label="Done" /> : ex.code}</span>
                    <span className="machine-name">
                      <b>{ex.name_en}</b>
                      <small className="muted">{ex.name_it !== ex.name_en ? `${ex.name_it} · ` : ''}{ex.primary.join(', ')}</small>
                      <span className="set-dots" aria-label={`${count} of ${target.sets} sets done`} role="img">
                        {Array.from({ length: target.sets }, (_, i) => <i key={i} className={i < count ? 'on' : ''} />)}
                        <small aria-hidden>{target.sets} × {target.reps}</small>
                      </span>
                    </span>
                    <CaretDown className="icon machine-caret" size={18} aria-hidden />
                  </button>
                  {isOpen && store && (
                    <SetCounter
                      key={`${store.kind}:${date}`}
                      ex={ex}
                      date={date}
                      store={store}
                      sets={sets.filter((s) => s.exercise_code === code)}
                      target={target}
                      onTarget={(t) => onTarget(code, t)}
                      actions={actions}
                      onNext={next ? () => setOpen(next) : null}
                    />
                  )}
                </li>
              )
            })}
          </ul>
        </section>

        <AddExercise label="Add a machine for this day" exclude={dayPlan.exercises} onAdd={onAddExercise} />
      </main>
    </div>
  )
}
