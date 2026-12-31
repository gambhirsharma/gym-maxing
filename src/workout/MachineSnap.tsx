import { useEffect, useRef, useState } from 'react'
import { Camera, X } from '@phosphor-icons/react'
import { EXERCISE_BY_CODE } from '../muscles'
import { preparePhoto } from '../food/estimate'
import { identifyMachinePhoto } from './identifyMachine'
import type { MachineMatch } from './identifyMachine'

const CONFIDENT = 0.72

export function MachineSnap({ signedIn, onSignIn, onPick, onClose }: {
  signedIn: boolean
  onSignIn: () => void
  onPick: (code: string) => void
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [matches, setMatches] = useState<MachineMatch[] | null>(null)
  const [note, setNote] = useState('')
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])

  const close = () => {
    abort.current?.abort()
    onClose()
  }

  const run = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    setMatches(null)
    setBusy(true)
    const mine = new AbortController()
    abort.current = mine
    try {
      const photo = await preparePhoto(file)
      const { guess, error: failed } = await identifyMachinePhoto(photo, mine.signal)
      if (mine.signal.aborted) return
      if (!guess) {
        setError(failed)
        return
      }
      setNote(guess.note)
      if (guess.matches.length === 1 && guess.matches[0].confidence >= CONFIDENT) {
        onPick(guess.matches[0].code)
        return
      }
      setMatches(guess.matches)
      if (guess.matches.length === 0) setError('No matching machine. Pick it from the list.')
    } catch {
      setError('That photo couldn’t be opened. Try another one.')
    } finally {
      if (!mine.signal.aborted) setBusy(false)
    }
  }

  return (
    <div className="session-sheet" role="presentation" onClick={close}>
      <div className="session-sheet-card" role="dialog" aria-modal="true" aria-label="Identify a machine" onClick={(e) => e.stopPropagation()}>
        <h3>Snap a machine</h3>
        <p className="muted">The photo is sent for identification and not stored.</p>
        {!signedIn ? (
          <>
            <p className="muted">Sign in to identify a machine from a photo, or pick it from the catalog.</p>
            <button type="button" className="btn-log" onClick={onSignIn}>Sign in</button>
          </>
        ) : (
          <>
            <label className={busy ? 'btn-quiet food-pick disabled' : 'btn-quiet food-pick'}>
              <Camera size={18} aria-hidden /> {busy ? 'Identifying…' : 'Take picture'}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                disabled={busy}
                onChange={(e) => {
                  void run(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>
            {busy && <p className="muted" role="status">Looking at the photo…</p>}
            {note && <p className="muted">{note}</p>}
            {error && <p className="form-msg error" role="alert">{error}</p>}
            {matches && matches.length > 0 && (
              <ul className="machine-matches">
                {matches.map((m) => (
                  <li key={m.code}>
                    <button type="button" className="btn-quiet" onClick={() => onPick(m.code)}>
                      <b>{m.name}</b>
                      <small className="muted">{m.code} · {Math.round(m.confidence * 100)}%</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <label className="food-field">
          <span>Pick the machine</span>
          <select defaultValue="" onChange={(e) => e.target.value && onPick(e.target.value)} aria-label="Pick the machine from the catalog">
            <option value="">Choose from the catalog</option>
            {[...EXERCISE_BY_CODE.values()].map((ex) => (
              <option key={ex.code} value={ex.code}>{ex.code} · {ex.name_en}</option>
            ))}
          </select>
        </label>
        <button type="button" className="btn-quiet" onClick={close}>
          <X size={16} aria-hidden /> Close
        </button>
      </div>
    </div>
  )
}

export function machineName(code: string) {
  return EXERCISE_BY_CODE.get(code)?.name_en ?? code
}
