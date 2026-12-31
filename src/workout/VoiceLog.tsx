import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react'
import { Check, Microphone, X } from '@phosphor-icons/react'
import { EXERCISES, EXERCISE_BY_CODE } from '../muscles'
import {
  parseVoiceLog,
  type VoiceHistorySet,
  type VoiceParseContext,
  type VoiceSet,
} from './voiceParse'
import { nativeSpeechReady, speechNativeAvailable, startNativeSpeech, stopNativeSpeech } from './nativeSpeech'
import './voice.css'

export type VoiceLogProps = {
  /** Called only after the user confirms the edited chips. Nothing is saved here. */
  onConfirm: (sets: VoiceSet[]) => void | Promise<string | null>
  onCancel?: () => void
  lastSession?: VoiceHistorySet[] | null
  lastSet?: VoiceHistorySet | null
  currentExercise?: string | null
  plannedCodes?: string[] | null
  disabled?: boolean
}

type SpeechRec = {
  lang: string
  continuous: boolean
  interimResults: boolean
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((ev: SpeechRecEvent) => void) | null
  onerror: ((ev: { error: string }) => void) | null
  onend: (() => void) | null
}

type SpeechRecEvent = {
  resultIndex: number
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>
}

type Draft = {
  exercise_code: string
  reps: string
  weight_kg: string
  setsCount: string
}

function speechCtor(): (new () => SpeechRec) | null {
  if (typeof window === 'undefined') return null
  const w = window as Window & {
    SpeechRecognition?: new () => SpeechRec
    webkitSpeechRecognition?: new () => SpeechRec
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

function toDraft(set: VoiceSet): Draft {
  return {
    exercise_code: set.exercise_code,
    reps: set.reps == null ? '' : String(set.reps),
    weight_kg: set.weight_kg == null ? '' : String(set.weight_kg),
    setsCount: String(set.setsCount ?? 1),
  }
}

function fromDraft(d: Draft): VoiceSet | null {
  if (!EXERCISE_BY_CODE.has(d.exercise_code)) return null
  const reps = d.reps.trim() === '' ? null : Number(d.reps)
  const weight = d.weight_kg.trim() === '' ? null : Number(d.weight_kg)
  const setsCount = Math.max(1, Math.round(Number(d.setsCount) || 1))
  if (reps == null || !Number.isFinite(reps) || reps <= 0) return null
  if (weight != null && !Number.isFinite(weight)) return null
  const row: VoiceSet = {
    exercise_code: d.exercise_code,
    reps: Math.round(reps),
    weight_kg: weight,
  }
  if (setsCount > 1) row.setsCount = setsCount
  return row
}

function chipLabel(d: Draft): string {
  const name = EXERCISE_BY_CODE.get(d.exercise_code)?.name_en ?? d.exercise_code
  const n = Math.max(1, Math.round(Number(d.setsCount) || 1))
  const reps = d.reps.trim() === '' ? '?' : d.reps
  const kg = d.weight_kg.trim() === '' ? null : d.weight_kg
  const load = kg == null ? '' : ` @ ${kg} kg`
  return n > 1 ? `${name}: ${n} x ${reps}${load}` : `${name}: ${reps}${load}`
}

/** Push-to-talk logger. Parses speech or typed text, then waits for Confirm. */
export function VoiceLog({
  onConfirm,
  onCancel,
  lastSession,
  lastSet,
  currentExercise,
  plannedCodes,
  disabled,
}: VoiceLogProps) {
  const ctx: VoiceParseContext = { lastSession, lastSet, currentExercise, plannedCodes }
  const recRef = useRef<SpeechRec | null>(null)
  const holdRef = useRef(false)
  const transcriptRef = useRef('')
  const ignoreEndRef = useRef(false)
  const [speechOk, setSpeechOk] = useState(() => speechNativeAvailable() || Boolean(speechCtor()))
  const [listening, setListening] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [typed, setTyped] = useState('')
  const [drafts, setDrafts] = useState<Draft[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [forceTyped, setForceTyped] = useState(false)

  useEffect(() => {
    if (speechNativeAvailable()) {
      void nativeSpeechReady().then(setSpeechOk)
      return
    }
    setSpeechOk(Boolean(speechCtor()))
  }, [])

  useEffect(() => () => {
    recRef.current?.abort()
    recRef.current = null
    void stopNativeSpeech()
  }, [])

  const applyParse = (text: string) => {
    const result = parseVoiceLog(text, ctx)
    transcriptRef.current = text
    setTranscript(text)
    if (result.error) {
      setDrafts(null)
      setError(result.error)
      return
    }
    setError(null)
    setDrafts(result.sets.map(toDraft))
  }

  const stopListening = () => {
    holdRef.current = false
    recRef.current?.stop()
    void stopNativeSpeech()
    setListening(false)
    if (speechNativeAvailable()) {
      const heard = transcriptRef.current
      if (heard.trim()) applyParse(heard)
    }
  }

  const startListening = () => {
    if (disabled) return
    if (speechNativeAvailable()) {
      ignoreEndRef.current = false
      setError(null)
      setDrafts(null)
      transcriptRef.current = ''
      setTranscript('')
      holdRef.current = true
      setListening(true)
      void startNativeSpeech((text) => {
        transcriptRef.current = text
        setTranscript(text)
      }).catch((err: unknown) => {
        holdRef.current = false
        setListening(false)
        setForceTyped(true)
        setError(err instanceof Error ? err.message : 'Voice input is not available. Type the set instead.')
      })
      return
    }
    const Ctor = speechCtor()
    if (!Ctor) return
    if (recRef.current) {
      ignoreEndRef.current = true
      recRef.current.abort()
    }
    const rec = new Ctor()
    rec.lang = 'en-US'
    rec.continuous = true
    rec.interimResults = true
    rec.onresult = (ev) => {
      let text = ''
      for (let i = 0; i < ev.results.length; i++) text += ev.results[i][0].transcript
      const next = text.trim()
      transcriptRef.current = next
      setTranscript(next)
    }
    rec.onerror = (ev) => {
      if (ev.error === 'aborted' || ev.error === 'no-speech') return
      setError(ev.error === 'not-allowed' ? 'Microphone permission is needed to log by voice.' : 'Could not hear that. Try again or type the set.')
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') setForceTyped(true)
      setListening(false)
      holdRef.current = false
    }
    rec.onend = () => {
      if (recRef.current && recRef.current !== rec) return
      setListening(false)
      recRef.current = null
      if (ignoreEndRef.current) {
        ignoreEndRef.current = false
        return
      }
      const heard = transcriptRef.current
      if (heard.trim()) applyParse(heard)
    }
    recRef.current = rec
    ignoreEndRef.current = false
    setError(null)
    setDrafts(null)
    transcriptRef.current = ''
    setTranscript('')
    try {
      rec.start()
      holdRef.current = true
      setListening(true)
    } catch {
      setForceTyped(true)
      setError('Voice input is not available. Type the set instead.')
    }
  }

  const onMicDown = (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    startListening()
  }

  const onMicUp = () => {
    if (holdRef.current) stopListening()
  }

  const reset = () => {
    ignoreEndRef.current = true
    recRef.current?.abort()
    recRef.current = null
    void stopNativeSpeech()
    holdRef.current = false
    transcriptRef.current = ''
    setListening(false)
    setTranscript('')
    setTyped('')
    setDrafts(null)
    setError(null)
  }

  const cancel = () => {
    reset()
    onCancel?.()
  }

  const confirm = async () => {
    if (!drafts?.length) return
    const sets = drafts.map(fromDraft)
    if (sets.some((s) => s == null)) {
      setError('Check the exercise, reps and weight before confirming.')
      return
    }
    const failed = await onConfirm(sets as VoiceSet[])
    if (failed) {
      setError(failed)
      return
    }
    reset()
  }

  const onTypedSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!typed.trim()) return
    applyParse(typed)
  }

  const showTyped = !speechOk || forceTyped
  const canConfirm = Boolean(drafts?.length)

  return (
    <section className="voice-log" aria-label="Voice logging">
      <div className="voice-log-head">
        <h3>Log by voice</h3>
        <small className="muted">{showTyped ? 'Type a set, then confirm. Nothing is saved until you tap Confirm.' : 'Hold the mic, then confirm. Nothing is saved until you tap Confirm.'}</small>
      </div>

      {showTyped ? (
        <form className="voice-fallback" onSubmit={onTypedSubmit}>
          <label className="voice-fallback-label" htmlFor="voice-typed">Type a set</label>
          <div className="voice-fallback-row">
            <input
              id="voice-typed"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="bench 8 reps 40 kilos"
              disabled={disabled}
              autoComplete="off"
            />
            <button type="submit" className="btn-log" disabled={disabled || !typed.trim()}>Parse</button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className={`voice-ptt${listening ? ' listening' : ''}`}
          aria-label={listening ? 'Release to stop listening' : 'Hold to talk'}
          aria-pressed={listening}
          disabled={disabled}
          onPointerDown={onMicDown}
          onPointerUp={onMicUp}
          onPointerCancel={onMicUp}
          onContextMenu={(e) => e.preventDefault()}
        >
          <Microphone className="icon" size={28} aria-hidden />
          <span>{listening ? 'Listening' : 'Hold to talk'}</span>
        </button>
      )}

      {!showTyped && (
        <button type="button" className="voice-type-instead" onClick={() => setForceTyped(true)} disabled={disabled}>
          Type instead
        </button>
      )}

      {transcript && (
        <label className="voice-transcript">
          <span>Heard</span>
          <input
            value={transcript}
            onChange={(e) => {
              transcriptRef.current = e.target.value
              setTranscript(e.target.value)
            }}
            onBlur={() => transcript.trim() && applyParse(transcript)}
            aria-label="Transcript"
            disabled={disabled || listening}
          />
        </label>
      )}

      {error && <p className="voice-error" role="alert">{error}</p>}

      {drafts && drafts.length > 0 && (
        <ul className="voice-chips">
          {drafts.map((d, i) => (
            <li key={`${d.exercise_code}-${i}`} className="voice-chip">
              <p className="voice-chip-label">{chipLabel(d)}</p>
              <label>
                <span>Exercise</span>
                <select
                  value={d.exercise_code}
                  aria-label={`Exercise for set ${i + 1}`}
                  onChange={(e) => setDrafts((rows) => rows?.map((row, j) => j === i ? { ...row, exercise_code: e.target.value } : row) ?? rows)}
                >
                  {EXERCISES.map((ex) => (
                    <option key={ex.code} value={ex.code}>{ex.code} · {ex.name_en}</option>
                  ))}
                </select>
              </label>
              <div className="voice-chip-nums">
                <label>
                  <span>Sets</span>
                  <input
                    inputMode="numeric"
                    aria-label={`Sets for set ${i + 1}`}
                    value={d.setsCount}
                    onChange={(e) => setDrafts((rows) => rows?.map((row, j) => j === i ? { ...row, setsCount: e.target.value } : row) ?? rows)}
                  />
                </label>
                <label>
                  <span>Reps</span>
                  <input
                    inputMode="numeric"
                    aria-label={`Reps for set ${i + 1}`}
                    value={d.reps}
                    onChange={(e) => setDrafts((rows) => rows?.map((row, j) => j === i ? { ...row, reps: e.target.value } : row) ?? rows)}
                  />
                </label>
                <label>
                  <span>kg</span>
                  <input
                    inputMode="decimal"
                    aria-label={`Weight for set ${i + 1}`}
                    value={d.weight_kg}
                    onChange={(e) => setDrafts((rows) => rows?.map((row, j) => j === i ? { ...row, weight_kg: e.target.value } : row) ?? rows)}
                  />
                </label>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="voice-actions">
          <button type="button" className="voice-cancel" onClick={cancel}>
            <X className="icon" size={16} aria-hidden />
            Cancel
          </button>
          <button type="button" className="btn-log" onClick={confirm} disabled={!canConfirm || disabled}>
            <Check className="icon" size={16} aria-hidden />
            Confirm
          </button>
      </div>
    </section>
  )
}
