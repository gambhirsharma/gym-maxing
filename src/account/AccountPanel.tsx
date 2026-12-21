import { useEffect, useState, type FormEvent } from 'react'
import { backend, friendlyError } from './backend'
import { refreshSession, type SessionState } from './useSession'
import './account.css'

export type Profile = {
  display_name: string | null
  home_gym: string | null
  goal: string | null
  experience: string | null
  height_cm: number | null
  weight_kg: number | null
  training_days: number | null
}

const EMPTY: Profile = {
  display_name: null, home_gym: null, goal: null, experience: null,
  height_cm: null, weight_kg: null, training_days: null,
}

const GOALS = [
  ['strength', 'Strength'],
  ['hypertrophy', 'Build muscle'],
  ['fat_loss', 'Lose fat'],
  ['endurance', 'Endurance'],
  ['general', 'General fitness'],
] as const

const LEVELS = [
  ['beginner', 'Beginner'],
  ['intermediate', 'Intermediate'],
  ['advanced', 'Advanced'],
] as const

export function AccountPanel({ session, onClose }: { session: SessionState; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="account-title">
        <button className="modal-close" aria-label="Close" onClick={onClose}>×</button>
        {session.status === 'loading' && <p className="muted">Checking sign-in…</p>}
        {session.status === 'disabled' && (
          <>
            <h2 id="account-title">Accounts unavailable</h2>
            <p className="muted">
              No backend is configured. Start the app with <code>aws amplifygen3 local run</code> to enable sign-in.
            </p>
          </>
        )}
        {session.status === 'signed-out' && <AuthForm />}
        {session.status === 'signed-in' && session.user && <ProfileForm user={session.user} />}
      </div>
    </div>
  )
}

function AuthForm() {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setNotice(null)
    const auth = backend().auth
    if (mode === 'sign-in') {
      const { error } = await auth.signIn.email({ email, password })
      setError(friendlyError(error))
      if (!error) await refreshSession()
    } else {
      const { data, error } = await auth.signUp.email({ email, password, name: name.trim() || email.split('@')[0] })
      if (error) setError(friendlyError(error))
      else if (!data?.session) setNotice('Account created. Check your email to verify it, then sign in.')
      else await refreshSession()
    }
    setBusy(false)
  }

  return (
    <form className="account-form" onSubmit={submit}>
      <h2 id="account-title">{mode === 'sign-in' ? 'Sign in' : 'Create account'}</h2>
      <p className="muted">Save your profile and training details to your account.</p>

      <div className="segmented" role="tablist">
        <button type="button" role="tab" aria-selected={mode === 'sign-in'} className={mode === 'sign-in' ? 'active' : ''} onClick={() => setMode('sign-in')}>
          Sign in
        </button>
        <button type="button" role="tab" aria-selected={mode === 'sign-up'} className={mode === 'sign-up' ? 'active' : ''} onClick={() => setMode('sign-up')}>
          Create account
        </button>
      </div>

      {mode === 'sign-up' && (
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} />
        </label>
      )}
      <label>
        Email
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      </label>
      <label>
        Password
        <input
          type="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
        />
      </label>

      {error && <p className="form-error" role="alert">{error}</p>}
      {notice && <p className="form-notice" role="status">{notice}</p>}

      <button className="primary-btn" type="submit" disabled={busy}>
        {busy ? 'Please wait…' : mode === 'sign-in' ? 'Sign in' : 'Create account'}
      </button>
    </form>
  )
}

function ProfileForm({ user }: { user: { id: string; email?: string; name?: string } }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    let alive = true
    backend()
      .from('profiles')
      .select('display_name, home_gym, goal, experience, height_cm, weight_kg, training_days')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return
        if (error) setError(friendlyError(error))
        setProfile(data ? (data as Profile) : { ...EMPTY, display_name: user.name ?? null })
      })
    return () => {
      alive = false
    }
  }, [user.id, user.name])

  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => {
    setSaved(false)
    setProfile((p) => (p ? { ...p, [k]: v } : p))
  }
  const text = (v: string) => (v.trim() === '' ? null : v)
  const num = (v: string) => (v === '' ? null : Number(v))

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!profile) return
    setBusy(true)
    setError(null)
    const { error } = await backend()
      .from('profiles')
      .upsert({ id: user.id, ...profile, updated_at: new Date().toISOString() }, { onConflict: 'id' })
    setBusy(false)
    if (error) setError(friendlyError(error))
    else setSaved(true)
  }

  const signOut = async () => {
    setBusy(true)
    const { error } = await backend().auth.signOut()
    setBusy(false)
    if (error) setError(friendlyError(error))
    else await refreshSession()
  }

  const initials = (profile?.display_name || user.name || user.email || '?').slice(0, 1).toUpperCase()

  return (
    <form className="account-form" onSubmit={save}>
      <div className="profile-head">
        <span className="avatar lg">{initials}</span>
        <div>
          <h2 id="account-title">{profile?.display_name || user.name || 'Your profile'}</h2>
          <p className="muted">{user.email}</p>
        </div>
      </div>

      {!profile ? (
        <p className="muted">Loading profile…</p>
      ) : (
        <>
          <label>
            Display name
            <input value={profile.display_name ?? ''} maxLength={60} onChange={(e) => set('display_name', text(e.target.value))} />
          </label>
          <label>
            Home gym
            <input value={profile.home_gym ?? ''} maxLength={80} placeholder="e.g. McFit Roma" onChange={(e) => set('home_gym', text(e.target.value))} />
          </label>
          <div className="row">
            <label>
              Goal
              <select value={profile.goal ?? ''} onChange={(e) => set('goal', text(e.target.value))}>
                <option value="">—</option>
                {GOALS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <label>
              Experience
              <select value={profile.experience ?? ''} onChange={(e) => set('experience', text(e.target.value))}>
                <option value="">—</option>
                {LEVELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          </div>
          <div className="row">
            <label>
              Height (cm)
              <input type="number" min={50} max={260} step={0.1} value={profile.height_cm ?? ''} onChange={(e) => set('height_cm', num(e.target.value))} />
            </label>
            <label>
              Weight (kg)
              <input type="number" min={20} max={400} step={0.1} value={profile.weight_kg ?? ''} onChange={(e) => set('weight_kg', num(e.target.value))} />
            </label>
            <label>
              Days / week
              <input type="number" min={0} max={7} step={1} value={profile.training_days ?? ''} onChange={(e) => set('training_days', num(e.target.value))} />
            </label>
          </div>
        </>
      )}

      {error && <p className="form-error" role="alert">{error}</p>}
      {saved && <p className="form-notice" role="status">Profile saved.</p>}

      <div className="row actions">
        <button className="ghost-btn" type="button" onClick={signOut} disabled={busy}>Sign out</button>
        <button className="primary-btn" type="submit" disabled={busy || !profile}>
          {busy ? 'Saving…' : 'Save profile'}
        </button>
      </div>
    </form>
  )
}
