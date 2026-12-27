import { useState, type FormEvent } from 'react'
import { CheckCircle, Eye, EyeSlash, WarningCircle } from '@phosphor-icons/react'
import { AppIcon } from '../BrandMark'
import { backend, friendlyError } from './backend'
import { refreshSession } from './useSession'
import { isNativeApp } from '../native'

export function AuthForm() {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const switchMode = (m: typeof mode) => {
    setMode(m)
    setError(null)
    setNotice(null)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setNotice(null)
    const auth = backend().auth
    if (mode === 'sign-in') {
      const { error } = await auth.signIn.email({ email, password })
      if (error) setError(friendlyError(error))
      else await refreshSession()
    } else {
      const { data, error } = await auth.signUp.email({ email, password, name: name.trim() || email.split('@')[0] })
      if (error) setError(friendlyError(error))
      else if (!data?.session) setNotice('Account created. Check your email to verify it, then sign in.')
      else await refreshSession()
    }
    setBusy(false)
  }

  return (
    <form className="auth-card" onSubmit={submit}>
      <div className="auth-brand">
        <AppIcon className="auth-logo" size={72} />
        <p className="auth-word">Gym<span>Maxing</span></p>
      </div>
      <h2>{mode === 'sign-in' ? 'Welcome back' : 'Create your account'}</h2>
      <p className="muted">
        {mode === 'sign-in'
          ? (isNativeApp()
            ? 'Sign in to open your plan and workout log. Only this account can use them.'
            : 'Sign in to see your profile and training settings.')
          : (isNativeApp()
            ? 'Create an account so your plan, log, and profile stay yours.'
            : 'Save your profile, body stats and training preferences.')}
      </p>

      <div className="segmented" role="tablist">
        <button type="button" role="tab" aria-selected={mode === 'sign-in'} className={mode === 'sign-in' ? 'active' : ''} onClick={() => switchMode('sign-in')}>
          Sign in
        </button>
        <button type="button" role="tab" aria-selected={mode === 'sign-up'} className={mode === 'sign-up' ? 'active' : ''} onClick={() => switchMode('sign-up')}>
          Create account
        </button>
      </div>

      {mode === 'sign-up' && (
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} placeholder="What should we call you?" />
        </label>
      )}
      <label className="field">
        <span>Email</span>
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" />
      </label>
      <label className="field">
        <span>Password</span>
        <div className="input-with-action">
          <input
            type={showPw ? 'text' : 'password'}
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
          />
          <button type="button" className="link-btn" onClick={() => setShowPw((s) => !s)} aria-label={showPw ? 'Hide password' : 'Show password'}>
            {showPw ? <EyeSlash className="icon" size={18} aria-hidden /> : <Eye className="icon" size={18} aria-hidden />}
          </button>
        </div>
        {mode === 'sign-up' && <small className="muted">At least 8 characters.</small>}
      </label>

      {error && <p className="form-msg error" role="alert"><WarningCircle className="icon" size={15} aria-hidden /> {error}</p>}
      {notice && <p className="form-msg ok" role="status"><CheckCircle className="icon" size={15} aria-hidden /> {notice}</p>}

      <button className="btn primary block" type="submit" disabled={busy}>
        {busy ? 'Please wait…' : mode === 'sign-in' ? 'Sign in' : 'Create account'}
      </button>
    </form>
  )
}
