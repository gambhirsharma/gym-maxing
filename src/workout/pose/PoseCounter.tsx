import { useCallback, useEffect, useRef, useState } from 'react'
import { CameraRotate, Minus, Plus, X } from '@phosphor-icons/react'
import { smoothAngle, type Point } from './angles'
import { cameraErrorMessage, openCamera, stopStream, type FacingMode } from './camera'
import { drawSkeleton } from './draw'
import { checkForm, poseExerciseFor, poseReady, thresholdsOf, trackedAngle, type PoseExercise } from './exercises'
import { createPoseLandmarker, PoseUnavailableError, type PoseLandmarkerHandle } from './landmarker'
import { createRepMachine, stepRepMachine, type RepMachineState } from './repMachine'
import { hapticRep } from '../../native'
import './pose.css'

const CUE_COOLDOWN_MS = 4000
const NOTICE = 'Not medical advice. Stop if it hurts.'

export type PoseCounterExercise = {
  code: string
  name_en: string
  group?: string
}

export type PoseCounterProps = {
  /** Catalog exercise. Pose rules are picked from the name (squat, curl, raise, otherwise press). */
  exercise: PoseCounterExercise
  /** Count shown when the overlay opens. Defaults to 0. */
  initialReps?: number
  /** Called with the confirmed rep count. The parent writes this into the current set. */
  onConfirm: (reps: number) => void
  onClose: () => void
}

function speak(text: string) {
  if (typeof window === 'undefined' || !window.speechSynthesis) return
  window.speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.rate = 1.05
  window.speechSynthesis.speak(utterance)
}

/** Full-screen camera overlay that counts reps on-device. Frames are never uploaded. */
export function PoseCounter({ exercise, initialReps = 0, onConfirm, onClose }: PoseCounterProps) {
  const rules: PoseExercise = poseExerciseFor(exercise)
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const landmarkerRef = useRef<PoseLandmarkerHandle | null>(null)
  const machineRef = useRef<RepMachineState>(createRepMachine())
  const countingRef = useRef(false)
  const angleRef = useRef<number | null>(null)
  const lastCueAt = useRef(0)
  const cueRef = useRef<string | null>(null)
  const repsRef = useRef(Math.max(0, Math.min(200, initialReps)))
  const rafRef = useRef(0)
  const lastVideoTime = useRef(-1)

  const [facing, setFacing] = useState<FacingMode>('user')
  const [reps, setReps] = useState(() => Math.max(0, Math.min(200, initialReps)))
  const [counting, setCounting] = useState(false)
  const [status, setStatus] = useState('Starting camera…')
  const [error, setError] = useState<string | null>(null)
  const [cue, setCue] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  countingRef.current = counting

  const setCount = (n: number) => {
    const next = Math.max(0, Math.min(200, n))
    repsRef.current = next
    setReps(next)
  }
  const bump = (dir: 1 | -1) => setCount(repsRef.current + dir)
  const showCue = (next: string | null) => {
    if (cueRef.current === next) return
    cueRef.current = next
    setCue(next)
  }

  const stopMedia = useCallback(() => {
    cancelAnimationFrame(rafRef.current)
    landmarkerRef.current?.close()
    landmarkerRef.current = null
    stopStream(streamRef.current)
    streamRef.current = null
    const video = videoRef.current
    if (video) video.srcObject = null
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    let alive = true
    setReady(false)
    setCounting(false)
    setError(null)
    showCue(null)
    lastVideoTime.current = -1
    setStatus('Starting camera…')

    ;(async () => {
      try {
        const stream = await openCamera(facing)
        if (!alive) {
          stopStream(stream)
          return
        }
        streamRef.current = stream
        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        video.muted = true
        video.playsInline = true
        await video.play()
        if (!alive) return
        setStatus('Loading pose model…')
        const landmarker = await createPoseLandmarker()
        if (!alive) {
          landmarker.close()
          return
        }
        landmarkerRef.current = landmarker
        setReady(true)
        setStatus(rules.cameraHint)
      } catch (err) {
        if (!alive) return
        stopMedia()
        const message =
          err instanceof PoseUnavailableError ? err.message : cameraErrorMessage(err)
        setError(message)
        setStatus('Count reps by hand.')
        setReady(false)
      }
    })()

    return () => {
      alive = false
      stopMedia()
    }
  }, [facing, rules.cameraHint, stopMedia])

  useEffect(() => {
    if (!ready) return
    const video = videoRef.current
    const canvas = canvasRef.current
    const landmarker = landmarkerRef.current
    if (!video || !canvas || !landmarker) return

    const tick = () => {
      rafRef.current = requestAnimationFrame(tick)
      if (video.readyState < 2) return
      if (video.currentTime === lastVideoTime.current) return
      lastVideoTime.current = video.currentTime

      const w = video.videoWidth || canvas.clientWidth
      const h = video.videoHeight || canvas.clientHeight
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      let landmarks: Point[] | null = null
      try {
        landmarks = landmarker.detect(video, performance.now())
      } catch {
        landmarks = null
      }
      drawSkeleton(ctx, landmarks, w, h)

      if (!landmarks || !poseReady(rules, landmarks)) {
        if (countingRef.current) showCue('Step back so the joints are in frame')
        return
      }

      const raw = trackedAngle(rules, landmarks)
      const angle = raw == null ? null : smoothAngle(angleRef.current, raw)
      angleRef.current = angle

      const flags = checkForm(rules, landmarks, angle)
      showCue(flags[0]?.label ?? null)

      if (countingRef.current && flags[0]) {
        const now = performance.now()
        if (now - lastCueAt.current >= CUE_COOLDOWN_MS) {
          speak(flags[0].speech)
          lastCueAt.current = now
        }
      }

      if (!countingRef.current || angle == null) return
      const prev = machineRef.current.reps
      machineRef.current = stepRepMachine(machineRef.current, angle, thresholdsOf(rules))
      if (machineRef.current.reps > prev) {
        const next = Math.min(200, repsRef.current + 1)
        setCount(next)
        if (!window.speechSynthesis?.speaking) speak(String(next))
        void hapticRep()
      }
    }

    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [ready, rules])

  const start = () => {
    machineRef.current = createRepMachine()
    angleRef.current = null
    setCounting(true)
    showCue(null)
    setStatus('Counting. Finish the full range of each rep.')
  }

  const stop = () => {
    setCounting(false)
    setStatus('Stopped. Edit the count if needed, then confirm.')
  }

  const finish = () => {
    stopMedia()
    onConfirm(reps)
  }

  return (
    <div className="pose-overlay" role="dialog" aria-modal="true" aria-labelledby="pose-title">
      <div className="pose-top">
        <div>
          <h2 id="pose-title">Count with camera</h2>
          <small className="muted">{exercise.name_en} · {rules.name}</small>
        </div>
        <button className="round" aria-label="Close camera counter" onClick={onClose}>
          <X size={18} aria-hidden />
        </button>
      </div>
      <p className="pose-notice">{NOTICE}</p>

      <div className={`pose-stage${facing === 'user' ? ' mirror' : ''}`}>
        <video ref={videoRef} playsInline muted autoPlay disablePictureInPicture />
        <canvas ref={canvasRef} aria-hidden />
        {cue && <p className="pose-cue" role="status">{cue}</p>}
        <div className="pose-count" aria-live="polite">
          <b>{reps}</b>
          <small>reps</small>
        </div>
      </div>

      <p className="pose-hint">{rules.cameraHint}</p>
      {error && <p className="pose-error" role="alert">{error}</p>}
      {!error && <p className="pose-status">{status}</p>}

      <div className="pose-controls">
        <div className="pose-manual">
          <button aria-label="One rep less" disabled={reps === 0} onClick={() => bump(-1)}>
            <Minus size={22} aria-hidden />
          </button>
          <button className="plus" aria-label="One rep more" onClick={() => bump(1)}>
            <Plus size={24} aria-hidden />
          </button>
          <button
            className="round"
            aria-label={facing === 'user' ? 'Use rear camera' : 'Use front camera'}
            onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}
          >
            <CameraRotate size={18} aria-hidden />
          </button>
        </div>
        <div className="pose-row">
          {counting ? (
            <button className="btn-quiet" onClick={stop}>Stop</button>
          ) : (
            <button className="btn-log" onClick={start} disabled={!ready}>Start</button>
          )}
          <button className="btn-log" onClick={finish}>Use {reps} reps</button>
        </div>
      </div>
    </div>
  )
}
