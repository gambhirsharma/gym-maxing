import { AppIcon } from '../BrandMark'
import { AuthForm } from './AuthForm'
import './account.css'

/** Full-screen sign-in. The rest of the app stays closed until a session exists. */
export function AuthGate() {
  return (
    <div className="auth-gate">
      <AuthForm />
    </div>
  )
}

export function SessionCheck({ label = 'Checking sign-in…' }: { label?: string }) {
  return (
    <div className="auth-gate" role="status">
      <div className="auth-gate-wait">
        <AppIcon className="auth-logo" size={72} />
        <p className="auth-word">Gym<span>Maxing</span></p>
        <p className="muted">{label}</p>
      </div>
    </div>
  )
}
