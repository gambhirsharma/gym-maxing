import { useEffect, useRef, useState } from 'react'
import { Pause, Play, SkipForward, Timer } from '@phosphor-icons/react'
import { hapticRest } from '../native'
import {
  addRest, elapsedMs, finishClock, formatElapsed, formatRest, loadTimer, nextRestLength,
  resetClock, restLeftMs, restOver, saveTimer, setRestLength, skipRest, startClock, startRest,
  type TimerState,
} from './timer'

let audio: AudioContext | null = null

/** iOS only plays a later beep if the audio context was started from a tap. */
function unlockAudio() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
  } catch {
    /* audio blocked */
  }
}

function beep() {
  try {
    const ctx = audio ?? new AudioContext()
    audio = ctx
    if (ctx.state === 'suspended') void ctx.resume()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.value = 880
    gain.gain.value = 0.08
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.18)
  } catch {
    /* audio blocked */
  }
  void hapticRest()
}

/** Header clock. It ticks on its own interval so the workout page does not re-render every second. */
export function WorkoutTimer({ date, today, restSignal }: {
  date: string
  today: string
  /** Incremented by Next set / Next machine to start rest. */
  restSignal: number
}) {
  const [state, setState] = useState<TimerState>(() => loadTimer(today))
  const [now, setNow] = useState(() => Date.now())
  const announced = useRef(false)

  const persist = (next: TimerState) => {
    setState(next)
    saveTimer(next)
  }

  useEffect(() => {
    setState(loadTimer(today))
    announced.current = false
  }, [today, date])

  useEffect(() => {
    if (date !== today || restSignal <= 0) return
    unlockAudio()
    persist(startRest(loadTimer(today), Date.now()))
    announced.current = false
    // persist is stable enough for this signal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restSignal, date, today])

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [])

  const over = restOver(state, now)
  useEffect(() => {
    if (!over) {
      announced.current = false
      return
    }
    if (announced.current) return
    announced.current = true
    beep()
  }, [over])

  if (date !== today) return null

  const running = state.startedAt != null && state.endedAt == null
  const finished = state.startedAt != null && state.endedAt != null
  const resting = state.restUntil != null && state.restUntil > now
  const left = restLeftMs(state, now)
  const restWindow = Math.max(state.restLength * 1000, left)
  const restPct = restWindow > 0 ? Math.max(0, Math.min(100, Math.round(((restWindow - left) / restWindow) * 100))) : 0

  return (
    <div className="workout-timer">
      <div className="workout-timer-clock">
        <Timer size={16} aria-hidden />
        <b className="tabular">{finished ? `Done in ${formatElapsed(elapsedMs(state, now))}` : formatElapsed(elapsedMs(state, now))}</b>
        {!running && !finished && (
          <button type="button" className="pill" onClick={() => { unlockAudio(); persist(startClock(state, Date.now())) }}>
            <Play size={14} aria-hidden /> Start
          </button>
        )}
        {running && (
          <button type="button" className="pill" onClick={() => persist(finishClock(state, Date.now()))}>
            <Pause size={14} aria-hidden /> Finish
          </button>
        )}
        {finished && (
          <button type="button" className="pill" onClick={() => persist(resetClock(state))}>Reset</button>
        )}
        <button
          type="button"
          className="pill"
          aria-label={`Rest length ${state.restLength} seconds`}
          onClick={() => persist(setRestLength(state, nextRestLength(state.restLength)))}
        >
          {state.restLength}s
        </button>
        {!resting && !over && (
          <button type="button" className="pill" onClick={() => { unlockAudio(); persist(startRest(state, Date.now())); announced.current = false }}>
            Rest
          </button>
        )}
      </div>
      {(resting || over) && (
        <div className={over ? 'workout-rest is-over' : 'workout-rest'} role="status">
          <div className="progress" aria-hidden>
            <span style={{ width: `${over ? 100 : restPct}%` }} />
          </div>
          <b className="tabular">{over ? 'Rest over' : formatRest(left)}</b>
          <button type="button" className="pill" onClick={() => { unlockAudio(); persist(addRest(state, Date.now())); announced.current = false }}>+15s</button>
          <button type="button" className="pill" onClick={() => persist(skipRest(state))}>
            <SkipForward size={14} aria-hidden /> Skip
          </button>
        </div>
      )}
    </div>
  )
}
