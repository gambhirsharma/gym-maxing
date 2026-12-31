import { useEffect, useRef, useState } from 'react'
import { Camera, CaretDown, Check, CheckCircle, Flag, Microphone, Moon, X } from '@phosphor-icons/react'
import { fromDisplayWeight, loadProfile, toDisplayWeight, type Units } from '../account/profile'
import { DayExtras } from '../log/DayExtras'
import { DateStrip } from '../log/DateStrip'
import { latestBodyWeight, normalizeBodyWeight } from '../log/bodyWeight'
import type { LoggedSet } from '../log/load'
import { localLatestWeight, type WorkoutStore } from '../log/store'
import { SyncBanner } from '../log/SyncBanner'
import { EXERCISE_BY_CODE, REGION_LABEL, type RegionId } from '../muscles'
import { todayISO, type DayPlan, type Overrides, type WeekPlan } from '../plan'
import { DEFAULT_SPEED_KMH, estimateCalories, targetLabel } from '../log/cardio'
import { targetFor, type Target, type Targets } from '../log/targets'
import type { Progress } from './progress'
import { BodyWeightStep, ConfirmEnd, ConfirmRemove } from './SessionSheets'
import { SetCounter, type SetActions } from './SetCounter'
import { keepAwake } from '../native'
import { writeHealthWeight } from '../health/nativeHealth'
import { MachineCard } from '../MachineCard'
import { MachineSnap } from './MachineSnap'
import { VoiceLog } from './VoiceLog'
import { WorkoutTimer } from './WorkoutTimer'
import type { VoiceSet } from './voiceParse'
import './workout.css'

type Undo = { label: string; run: () => Promise<string | null> }

/** Full-screen workout: what to train on the date, one card per machine, and progress against the plan. */
export function WorkoutPage({ date, onDate, plan, overrides, dayPlan, muscles, progress, sets, allSets, targets, onTarget, store, actions, syncError, onSignIn, onAddExercise, onRemoveExercise, onEndSession, sessionEnded, userId, onClose, embedded }: {
  date: string
  onDate: (d: string) => void
  plan: WeekPlan
  overrides: Overrides
  dayPlan: DayPlan
  /** Primary muscles of the day. */
  muscles: RegionId[]
  progress: Progress
  sets: LoggedSet[]
  allSets?: LoggedSet[]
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
  const [restSignal, setRestSignal] = useState(0)
  const [snap, setSnap] = useState(false)
  const [voice, setVoice] = useState(false)
  const [dayWeight, setDayWeight] = useState('')
  const [weightNote, setWeightNote] = useState<string | null>(null)
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (!store) {
      setDayWeight('')
      return
    }
    let alive = true
    void Promise.all([
      store.loadBodyWeights(),
      userId ? loadProfile(userId) : Promise.resolve({ profile: null, error: null }),
    ]).then(([weights, profile]) => {
      if (!alive) return
      const u = profile.profile?.units ?? 'metric'
      setUnits(u)
      const row = weights.rows.find((w) => w.measured_on === date)
      setDayWeight(row ? String(toDisplayWeight(row.weight_kg, u)) : '')
    })
    return () => {
      alive = false
    }
  }, [store, date, userId])
  useEffect(() => {
    setOpen(null)
    setSheet(null)
    setRemoving(null)
    setUndo(null)
    setEndError(null)
    setActionError(null)
  }, [date])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || sheet || removing) return
      if (snap) {
        setSnap(false)
        return
      }
      if (voice) {
        setVoice(false)
        return
      }
      if (document.querySelector('.pose-overlay')) return
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, sheet, removing, snap, voice])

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

  const codes = dayPlan.exercises.filter((c) => EXERCISE_BY_CODE.has(c))
  const finished = codes.length > 0 && progress.percent === 100
  const missing = codes.filter((c) => (progress.counts.get(c) ?? 0) === 0).map((c) => EXERCISE_BY_CODE.get(c)!.name_en)
  /** The next unfinished machine after this one, wrapping round to any skipped earlier. */
  const nextAfter = (code: string) => {
    const i = codes.indexOf(code)
    return [...codes.slice(i + 1), ...codes.slice(0, i)].find((c) => (progress.counts.get(c) ?? 0) < targetFor(targets, c).sets) ?? null
  }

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

  const lastSession = (allSets ?? sets)
    .filter((s) => s.performed_on < date)
    .map((s) => ({ exercise_code: s.exercise_code, reps: s.reps, weight_kg: s.weight_kg, performed_on: s.performed_on }))
  const openLast = (open ? sets.filter((s) => s.exercise_code === open).at(-1) : null) ?? sets.at(-1) ?? null

  const openMachine = (code: string) => {
    if (!dayPlan.exercises.includes(code)) onAddExercise(code)
    setOpen(code)
    setSnap(false)
  }

  const logVoice = async (rows: VoiceSet[]) => {
    setActionError(null)
    const nextIndex = new Map<string, number>()
    for (const set of sets) {
      nextIndex.set(set.exercise_code, Math.max(nextIndex.get(set.exercise_code) ?? 0, set.set_index))
    }
    let weightKg = lastKg
    if (weightKg == null && store) {
      const [{ rows: weights }, profile] = await Promise.all([
        store.loadBodyWeights(),
        userId ? loadProfile(userId) : Promise.resolve({ profile: null, error: null }),
      ])
      weightKg = latestBodyWeight(weights)?.weight_kg ?? profile.profile?.weight_kg ?? (store.kind === 'local' ? await localLatestWeight() : null)
    }
    for (const row of rows) {
      const count = row.setsCount ?? 1
      for (let i = 0; i < count; i++) {
        const cardio = row.exercise_code.startsWith('G')
        const minutes = cardio ? (row.reps ?? 0) : undefined
        const speed = cardio ? DEFAULT_SPEED_KMH : undefined
        const setIndex = (nextIndex.get(row.exercise_code) ?? 0) + 1
        nextIndex.set(row.exercise_code, setIndex)
        const result = await actions.add({
          performed_on: date,
          exercise_code: row.exercise_code,
          set_index: setIndex,
          reps: cardio ? 0 : (row.reps ?? 0),
          weight_kg: cardio ? 0 : row.weight_kg,
          duration_min: minutes,
          speed_kmh: speed,
          calories: cardio && minutes && speed && weightKg ? estimateCalories(minutes, speed, weightKg) : undefined,
        })
        if (result.error) {
          setActionError(result.error)
          return result.error
        }
      }
      if (!dayPlan.exercises.includes(row.exercise_code)) onAddExercise(row.exercise_code)
    }
    setVoice(false)
    setRestSignal((n) => n + 1)
    return null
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
        <WorkoutTimer date={date} today={todayISO()} restSignal={restSignal} />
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
        {store && (
          <form
            className="day-weight"
            onSubmit={(e) => {
              e.preventDefault()
              const kg = normalizeBodyWeight(fromDisplayWeight(Number(dayWeight.replace(',', '.')), units))
              if (kg == null) {
                setWeightNote('Enter a weight between 20 and 400 kg.')
                return
              }
              void store.saveBodyWeight({ measured_on: date, weight_kg: kg }).then((err) => {
                setWeightNote(err ?? 'Weight saved for this day.')
                if (!err) void writeHealthWeight(kg, date)
              })
            }}
          >
            <label>
              Weight
              <input
                inputMode="decimal"
                value={dayWeight}
                aria-label={`Body weight for ${date}`}
                placeholder={units === 'metric' ? 'kg' : 'lb'}
                onChange={(e) => setDayWeight(e.target.value)}
              />
              <span>{units === 'metric' ? 'kg' : 'lb'}</span>
            </label>
            <button type="submit" className="pill">Save</button>
            {weightNote && <small className="muted" role="status">{weightNote}</small>}
          </form>
        )}
        {syncError && <p className="form-msg error" role="alert">{syncError}</p>}
        {actionError && <p className="form-msg error" role="alert">{actionError}</p>}
        <div className="workout-tools">
          <button type="button" className="btn-quiet" onClick={() => setSnap(true)}>
            <Camera size={16} aria-hidden /> Snap machine
          </button>
          <button type="button" className="btn-quiet" onClick={() => setVoice(true)}>
            <Microphone size={16} aria-hidden /> Voice log
          </button>
        </div>
        {voice && (
          <VoiceLog
            plannedCodes={codes}
            currentExercise={open}
            lastSession={lastSession}
            lastSet={openLast ? { exercise_code: openLast.exercise_code, reps: openLast.reps, weight_kg: openLast.weight_kg } : null}
            onCancel={() => setVoice(false)}
            onConfirm={(rows) => logVoice(rows)}
          />
        )}

        {muscles.length > 0 && (
          <section>
            <h3>Train {date === todayISO() ? 'today' : 'this day'}</h3>
            <div className="chips">
              {muscles.map((r) => <span key={r} className="chip p">{REGION_LABEL[r]}</span>)}
            </div>
          </section>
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
                  <div className="machine-row">
                    <button className="machine" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : code)}>
                      <span className="code">{done ? <Check size={14} aria-label="Done" /> : ex.code}</span>
                      <span className="machine-name">
                        <b>{ex.name_en}</b>
                        <small className="muted">{ex.name_it !== ex.name_en ? `${ex.name_it} · ` : ''}{ex.primary.join(', ')}</small>
                        <span className="set-dots" aria-label={`${count} of ${target.sets} sets done`} role="img">
                          {Array.from({ length: target.sets }, (_, i) => <i key={i} className={i < count ? 'on' : ''} />)}
                          <small aria-hidden>{targetLabel(ex, target)}</small>
                        </span>
                      </span>
                      <CaretDown className="icon machine-caret" size={18} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="remove"
                      aria-label={`Remove ${ex.name_en} from this date’s workout`}
                      onClick={() => askRemove(code)}
                    >
                      <X className="icon" size={18} aria-hidden />
                    </button>
                  </div>
                  {isOpen && (
                    <MachineCard exercise={ex} />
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
                      onRest={() => setRestSignal((n) => n + 1)}
                    />
                  )}
                </li>
              )
            })}
          </ul>
        </section>

        <DayExtras dayPlan={dayPlan} exclude={dayPlan.exercises} onAdd={onAddExercise} />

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
      {snap && (
        <MachineSnap
          signedIn={Boolean(userId)}
          onSignIn={onSignIn}
          onPick={openMachine}
          onClose={() => setSnap(false)}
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
