import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { AppIcon } from '../BrandMark'
import { accountEstablished } from './onboarding'
import {
  EMPTY_PROFILE, GOALS, LEVELS, loadProfile, saveProfile, type Profile,
} from './profile'
import type { SessionUser } from './useSession'
import './account.css'

type Props = {
  user: SessionUser
  children: ReactNode
}

/** Holds the app until this signed-in user has a name and a training goal. */
export function AccountReady({ user, children }: Props) {
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    let alive = true
    setError(null)
    setProfile(undefined)
    loadProfile(user.id).then(({ profile: next, error: err }) => {
      if (!alive) return
      if (err && !next) {
        setError(err)
        setProfile(null)
        return
      }
      setProfile(next ?? { ...EMPTY_PROFILE, display_name: user.name ?? null })
    })
    return () => {
      alive = false
    }
  }, [user.id, user.name])

  useEffect(() => load(), [load])

  if (profile === undefined) {
    return (
      <div className="auth-gate" role="status">
        <div className="auth-gate-wait">
          <AppIcon className="auth-logo" size={72} />
          <p className="auth-word">Gym<span>Maxing</span></p>
          <p className="muted">Loading your account…</p>
        </div>
      </div>
    )
  }

  if (error && !accountEstablished(profile)) {
    return (
      <div className="auth-gate">
        <div className="auth-card">
          <h2>Couldn’t load your account</h2>
          <p className="muted">{error}</p>
          <button className="btn primary block" type="button" onClick={load}>Try again</button>
        </div>
      </div>
    )
  }

  if (!accountEstablished(profile)) {
    return <AccountSetup user={user} initial={profile ?? { ...EMPTY_PROFILE, display_name: user.name ?? null }} onDone={setProfile} />
  }

  return children
}

const STEPS = ['You', 'Goal', 'Schedule', 'Body'] as const

function AccountSetup({ user, initial, onDone }: { user: SessionUser; initial: Profile; onDone: (profile: Profile) => void }) {
  const [step, setStep] = useState(0)
  const [draft, setDraft] = useState<Profile>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = <K extends keyof Profile>(key: K, value: Profile[K]) => {
    setError(null)
    setDraft((d) => ({ ...d, [key]: value }))
  }

  const canNext =
    step === 0 ? Boolean(draft.display_name?.trim())
      : step === 1 ? Boolean(draft.goal)
        : true

  const finish = async (e?: FormEvent) => {
    e?.preventDefault()
    if (!draft.display_name?.trim() || !draft.goal) return
    setBusy(true)
    setError(null)
    const next = {
      ...draft,
      display_name: draft.display_name.trim(),
      home_gym: draft.home_gym?.trim() ? draft.home_gym.trim() : null,
    }
    const err = await saveProfile(user.id, next)
    setBusy(false)
    if (err) {
      setError(err)
      return
    }
    onDone(next)
  }

  return (
    <div className="auth-gate">
      <form className="auth-card setup-card" onSubmit={step === STEPS.length - 1 ? finish : (e) => { e.preventDefault(); if (canNext) setStep((s) => s + 1) }}>
        <div className="auth-brand">
          <AppIcon className="auth-logo" size={56} />
          <p className="auth-word">Gym<span>Maxing</span></p>
        </div>
        <p className="setup-kicker">Set up your account · {step + 1} of {STEPS.length}</p>
        <h2>{stepTitle(step)}</h2>
        <p className="muted">{stepHint(step)}</p>

        {step === 0 && (
          <>
            <label className="field">
              <span>Name</span>
              <input
                value={draft.display_name ?? ''}
                onChange={(e) => set('display_name', e.target.value)}
                autoComplete="name"
                maxLength={60}
                placeholder="What should we call you?"
                required
              />
            </label>
            <label className="field">
              <span>Home gym</span>
              <input
                value={draft.home_gym ?? ''}
                onChange={(e) => set('home_gym', e.target.value === '' ? null : e.target.value)}
                maxLength={80}
                placeholder="Where do you usually train?"
              />
            </label>
          </>
        )}

        {step === 1 && (
          <>
            <div className="choice-grid">
              {GOALS.map(([value, label]) => (
                <button type="button" key={value} className={`choice ${draft.goal === value ? 'active' : ''}`} aria-pressed={draft.goal === value} onClick={() => set('goal', value)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="choice-grid three">
              {LEVELS.map(([value, label, hint]) => (
                <button type="button" key={value} className={`choice ${draft.experience === value ? 'active' : ''}`} aria-pressed={draft.experience === value} onClick={() => set('experience', draft.experience === value ? null : value)}>
                  <b>{label}</b>
                  <small>{hint}</small>
                </button>
              ))}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="field">
              <span>Training days per week</span>
              <div className="day-picker" role="radiogroup" aria-label="Training days per week">
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <button type="button" key={n} role="radio" aria-checked={draft.training_days === n} className={draft.training_days === n ? 'active' : ''} onClick={() => set('training_days', draft.training_days === n ? null : n)}>
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <label className="field">
              <span>Typical session length</span>
              <select value={draft.session_minutes ?? ''} onChange={(e) => set('session_minutes', e.target.value === '' ? null : Number(e.target.value))}>
                <option value="">Not set</option>
                {[30, 45, 60, 75, 90, 120].map((m) => <option key={m} value={m}>{m} minutes</option>)}
              </select>
            </label>
          </>
        )}

        {step === 3 && (
          <div className="grid-2">
            <label className="field">
              <span>Height (cm)</span>
              <input
                type="number"
                inputMode="decimal"
                min={50}
                max={260}
                value={draft.height_cm ?? ''}
                onChange={(e) => set('height_cm', e.target.value === '' ? null : Number(e.target.value))}
              />
            </label>
            <label className="field">
              <span>Weight (kg)</span>
              <input
                type="number"
                inputMode="decimal"
                min={20}
                max={400}
                value={draft.weight_kg ?? ''}
                onChange={(e) => set('weight_kg', e.target.value === '' ? null : Number(e.target.value))}
              />
            </label>
          </div>
        )}

        {error && <p className="form-msg error" role="alert">{error}</p>}

        <div className="setup-actions">
          {step > 0 && (
            <button type="button" className="btn ghost" onClick={() => setStep((s) => s - 1)} disabled={busy}>
              Back
            </button>
          )}
          {step < STEPS.length - 1 ? (
            <button type="submit" className="btn primary" disabled={!canNext}>
              Continue
            </button>
          ) : (
            <button type="submit" className="btn primary" disabled={busy || !draft.display_name?.trim() || !draft.goal}>
              {busy ? 'Saving…' : 'Save and continue'}
            </button>
          )}
        </div>
        {step >= 2 && step < STEPS.length - 1 && (
          <button type="button" className="linkish" onClick={() => setStep((s) => s + 1)}>Skip for now</button>
        )}
        {step === STEPS.length - 1 && (
          <button type="button" className="linkish" onClick={() => void finish()} disabled={busy}>Skip body stats</button>
        )}
      </form>
    </div>
  )
}

function stepTitle(step: number) {
  if (step === 0) return 'Who is training?'
  if (step === 1) return 'What are you training for?'
  if (step === 2) return 'How often do you train?'
  return 'Body stats'
}

function stepHint(step: number) {
  if (step === 0) return 'This account is yours. Your plan and log stay with it.'
  if (step === 1) return 'Pick a goal so the plan matches how you want to train.'
  if (step === 2) return 'Used later to shape the week. You can change this in Profile.'
  return 'Optional. Used for load estimates. Only you can see this.'
}
