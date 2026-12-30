import { useEffect, useRef, useState } from 'react'
import { CaretDown, Check, CheckCircle, Flag, Moon, X } from '@phosphor-icons/react'
import { loadProfile, type Units } from '../account/profile'
import { DayExtras } from '../log/DayExtras'
import { DateStrip } from '../log/DateStrip'
import { latestBodyWeight, normalizeBodyWeight } from '../log/bodyWeight'
import type { LoggedSet } from '../log/load'
import { localLatestWeight, type WorkoutStore } from '../log/store'
import { SyncBanner } from '../log/SyncBanner'
import { EXERCISE_BY_CODE, REGION_LABEL, type RegionId } from '../muscles'
import { dayIdOf, todayISO, type DayPlan, type Overrides, type WeekPlan } from '../plan'
import { targetLabel } from '../log/cardio'
import { targetFor, type Target, type Targets } from '../log/targets'
import type { Progress } from './progress'
import { alreadyDoneLabel, alreadyDoneShort, muscleAlreadyDone, substituteCodes, trainedRegions } from './musclesDone'
import { BodyWeightStep, ConfirmEnd, ConfirmRemove } from './SessionSheets'
import { SetCounter, type SetActions } from './SetCounter'
import { keepAwake } from '../native'
import './workout.css'

type Undo = { label: string; run: () => Promise<string | null> }

/** Full-screen workout: what to train on the date, one card per machine, and progress against the plan. */
export function WorkoutPage({ date, onDate, plan, overrides, dayPlan, muscles, progress, sets, targets, onTarget, store, actions, syncError, onSignIn, onAddExercise, onRemoveExercise, onEndSession, sessionEnded, userId, onClose, embedded }: {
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
  /** Drops the machine from this date only. `deleteSets` also removes sets already logged for it. */
  onRemoveExercise: (code: string, deleteSets: boolean) => Promise<{ undo: () => Promise<string | null>; error: string | null }>
  /** Marks this date's session done, optionally saving body weight, then leaves the page. */
  onEndSession: (weightKg: number | null) => Promise<string | null>
  sessionEnded: boolean
  userId?: string
  onClose: () => void
  embedded?: boolean
}) {
  const [open, setOpen] = useState<string | null>(null)
  const [sheet, setSheet] = useState<'incomplete' | 'weight' | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [undo, setUndo] = useState<Undo | null>(null)
  const [units, setUnits] = useState<Units>('metric')
  const [lastKg, setLastKg] = useState<number | null>(null)
  const [ending, setEnding] = useState(false)
  const [endError, setEndError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    setOpen(null)
    setSheet(null)
    setRemoving(null)
    setUndo(null)
    setEndError(null)
    setActionError(null)
  }, [date])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !sheet && !removing && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, sheet, removing])

  useEffect(() => {
    if (open) list.current?.querySelector(`[data-code="${open}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [open])

  useEffect(() => {
    if (!undo) return
    const t = setTimeout(() => setUndo(null), 8000)
    return () => clearTimeout(t)
  }, [undo])

  useEffect(() => {
    void keepAwake(true)
    return () => { void keepAwake(false) }
  }, [])

  const planned = dayPlan.exercises.filter((c) => EXERCISE_BY_CODE.has(c))
  const extraLogged = [...new Set(sets.map((s) => s.exercise_code))].filter((c) => !planned.includes(c) && EXERCISE_BY_CODE.has(c))
  const codes = [...planned, ...extraLogged]
  const substitutes = substituteCodes(
    plan[dayIdOf(date)]?.exercises ?? [],
    planned,
    sets.map((s) => s.exercise_code),
  )
  const trained = trainedRegions(sets)
  const finished = planned.length > 0 && progress.percent === 100
  const missing = planned.filter((c) => (progress.counts.get(c) ?? 0) === 0).map((c) => {
    const name = EXERCISE_BY_CODE.get(c)!.name_en
    const flag = muscleAlreadyDone(c, sets, substitutes)
    return flag ? `${name} (${alreadyDoneLabel(flag)})` : name
  })
  /** The next unfinished machine after this one, wrapping round to any skipped earlier. */
  const nextAfter = (code: string) => {
    const i = codes.indexOf(code)
    const unfinished = (c: string) => {
      const n = planned.includes(c)
        ? (progress.counts.get(c) ?? 0)
        : sets.filter((s) => s.exercise_code === c && ((s.reps ?? 0) > 0 || (s.duration_min ?? 0) > 0)).length
      return n < targetFor(targets, c).sets
    }
    return [...codes.slice(i + 1), ...codes.slice(0, i)].find(unfinished) ?? null
  }
  const anyMuscleDone = planned.some((c) => muscleAlreadyDone(c, sets, substitutes))

  const startEnd = async () => {
    setEndError(null)
    if (store) {
      const [{ rows }, profile] = await Promise.all([
        store.loadBodyWeights(),
        userId ? loadProfile(userId) : Promise.resolve({ profile: null, error: null }),
      ])
      const latest = latestBodyWeight(rows)?.weight_kg ?? profile.profile?.weight_kg ?? (store.kind === 'local' ? await localLatestWeight() : null)
      setLastKg(normalizeBodyWeight(latest))
      setUnits(profile.profile?.units ?? 'metric')
    } else {
      setLastKg(null)
    }
    setSheet(missing.length > 0 && !sessionEnded ? 'incomplete' : 'weight')
  }

  const finish = async (weightKg: number | null) => {
    setEnding(true)
    setEndError(null)
    const error = await onEndSession(weightKg)
    setEnding(false)
    if (error) setEndError(error)
    else setSheet(null)
  }

  const remove = async (code: string, deleteSets: boolean) => {
    const ex = EXERCISE_BY_CODE.get(code)
    setRemoving(null)
    setActionError(null)
    const { undo: run, error } = await onRemoveExercise(code, deleteSets)
    if (error) {
      setActionError(error)
      return
    }
    if (open === code) setOpen(null)
    setUndo({ label: `${ex?.name_en ?? 'Machine'} removed from today`, run })
  }

  const askRemove = (code: string) => {
    const logged = sets.filter((s) => s.exercise_code === code).length
    if (logged > 0) setRemoving(code)
    else void remove(code, false)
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
        {planned.length > 0 && (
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
              <span><b>{progress.doneExercises}</b> of {planned.length} machines</span>
              <b className="progress-pct">{progress.percent}%</b>
            </div>
          </>
        )}
      </header>

      <main className="workout-body">
        <DateStrip date={date} onDate={onDate} plan={plan} overrides={overrides} />
        <SyncBanner store={store} onSignIn={onSignIn} />
        {syncError && <p className="form-msg error" role="alert">{syncError}</p>}
        {actionError && <p className="form-msg error" role="alert">{actionError}</p>}

        {muscles.length > 0 && (
          <section>
            <h3>Train {date === todayISO() ? 'today' : 'this day'}</h3>
            <div className="chips">
              {muscles.map((r) => (
                <span key={r} className={trained.has(r) ? 'chip p done' : 'chip p'}>
                  {trained.has(r) ? `${REGION_LABEL[r]} · done` : REGION_LABEL[r]}
                </span>
              ))}
            </div>
          </section>
        )}

        {anyMuscleDone && (
          <p className="muted workout-swap" role="status">
            A muscle you already trained is marked done on the assigned machine. Remove that machine from today if you used a different one.
          </p>
        )}

        {(finished || sessionEnded) && (
          <p className="workout-done" role="status">
            <CheckCircle className="icon" size={24} weight="fill" aria-hidden />
            <span>
              {sessionEnded
                ? <><b>Session ended.</b> {finished ? 'Every machine in the plan is done.' : 'You can still log sets for this date.'}</>
                : <><b>Workout complete.</b> Every machine in the plan is done.</>}
            </span>
          </p>
        )}

        <section>
          <h3>Machines<small>{planned.length}</small></h3>
          {codes.length === 0 && (
            <p className="muted empty">
              <Moon className="icon" size={16} aria-hidden /> Nothing planned. Pick another day, or add a machine below.
            </p>
          )}
          <ul className="machines" ref={list}>
            {codes.map((code) => {
              const ex = EXERCISE_BY_CODE.get(code)!
              const inPlan = planned.includes(code)
              const loggedCount = sets.filter((s) => s.exercise_code === code && ((s.reps ?? 0) > 0 || (s.duration_min ?? 0) > 0)).length
              const count = inPlan ? (progress.counts.get(code) ?? 0) : loggedCount
              const target = targetFor(targets, code)
              const done = count >= target.sets
              const flag = inPlan ? muscleAlreadyDone(code, sets, substitutes) : null
              const isOpen = open === code
              const next = nextAfter(code)
              return (
                <li key={code} data-code={code} className={[isOpen ? 'open' : '', done ? 'done' : '', flag ? 'already-done' : ''].join(' ')}>
                  <div className="machine-row">
                    <button className="machine" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : code)}>
                      <span className="code">{done ? <Check size={14} aria-label="Done" /> : ex.code}</span>
                      <span className="machine-name">
                        <b>{ex.name_en}</b>
                        <small className="muted">{inPlan ? '' : 'Logged, not in the plan · '}{ex.name_it !== ex.name_en ? `${ex.name_it} · ` : ''}{ex.primary.join(', ')}</small>
                        {flag && <small className="muscle-done">{alreadyDoneShort(flag)}</small>}
                        <span className="set-dots" aria-label={`${count} of ${target.sets} sets done`} role="img">
                          {Array.from({ length: target.sets }, (_, i) => <i key={i} className={i < count ? 'on' : ''} />)}
                          <small aria-hidden>{targetLabel(ex, target)}</small>
                        </span>
                      </span>
                      <CaretDown className="icon machine-caret" size={18} aria-hidden />
                    </button>
                    {inPlan && (
                      <button
                        type="button"
                        className="remove"
                        aria-label={`Remove ${ex.name_en} from this date’s workout`}
                        onClick={() => askRemove(code)}
                      >
                        <X className="icon" size={18} aria-hidden />
                      </button>
                    )}
                  </div>
                  {flag && (
                    <div className="muscle-done-bar">
                      <span>{alreadyDoneLabel(flag)}. You can drop the assigned machine from today.</span>
                      <button type="button" className="pill" onClick={() => askRemove(code)}>
                        Remove from today
                      </button>
                    </div>
                  )}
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

        <DayExtras dayPlan={dayPlan} exclude={[...dayPlan.exercises, ...extraLogged]} onAdd={onAddExercise} />

        <button type="button" className="end-workout" onClick={() => void startEnd()} disabled={!store}>
          <Flag className="icon" size={18} aria-hidden />
          {sessionEnded ? 'Update and finish' : 'End workout'}
        </button>
      </main>

      {undo && (
        <div className="undo-bar" role="status">
          <span>{undo.label}</span>
          <button
            type="button"
            className="pill"
            onClick={() => {
              const run = undo.run
              setUndo(null)
              void run().then((err) => err && setActionError(err))
            }}
          >
            Undo
          </button>
        </div>
      )}

      {sheet === 'incomplete' && (
        <ConfirmEnd
          missing={missing}
          onCancel={() => setSheet(null)}
          onConfirm={() => setSheet('weight')}
        />
      )}
      {sheet === 'weight' && (
        <BodyWeightStep
          units={units}
          initialKg={lastKg}
          busy={ending}
          error={endError}
          onSkip={() => void finish(null)}
          onSave={(kg) => void finish(kg)}
        />
      )}
      {removing && (
        <ConfirmRemove
          name={EXERCISE_BY_CODE.get(removing)?.name_en ?? 'this machine'}
          sets={sets.filter((s) => s.exercise_code === removing).length}
          onCancel={() => setRemoving(null)}
          onKeep={() => void remove(removing, false)}
          onDelete={() => void remove(removing, true)}
        />
      )}
    </div>
  )
}
