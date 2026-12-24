import { useEffect, useSyncExternalStore } from 'react'
import { forgetCachedData } from '../log/offline'
import { backend, backendConfigured } from './backend'

export type SessionUser = { id: string; email?: string; name?: string }
export type SessionState = { status: 'loading' | 'signed-out' | 'signed-in' | 'disabled'; user: SessionUser | null }

// A tiny app-wide store: `backend().auth` has no change subscription, so every
// sign-in / sign-up / sign-out calls refreshSession() to re-read the session.
let state: SessionState = backendConfigured ? { status: 'loading', user: null } : { status: 'disabled', user: null }
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l))

// Who was signed in last. With no connection the session can't be checked, and treating that as
// signed out would send the workout to the signed-out log.
const LAST_USER = 'gymx.user.v1'
function rememberUser(user: SessionUser | null) {
  try {
    if (user) localStorage.setItem(LAST_USER, JSON.stringify({ id: user.id, email: user.email, name: user.name }))
    else localStorage.removeItem(LAST_USER)
  } catch {
    /* storage blocked */
  }
}
function lastUser(): SessionUser | null {
  try {
    return JSON.parse(localStorage.getItem(LAST_USER) ?? 'null') as SessionUser | null
  } catch {
    return null
  }
}

export async function refreshSession() {
  if (!backendConfigured) return
  let user: SessionUser | null = null
  try {
    // A stalled connection shouldn't hold the page on its loading state.
    const { data, error } = await Promise.race([
      backend().auth.getSession(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 10_000)),
    ])
    user = data?.session?.user ?? null
    if (user) rememberUser(user)
    else if (error) user = lastUser()
    else {
      rememberUser(null)
      forgetCachedData()
    }
  } catch {
    user = lastUser()
  }
  state = user ? { status: 'signed-in', user } : { status: 'signed-out', user: null }
  listeners.forEach((l) => l())
}

/** The signed-in user. Starts as `loading` and resolves without blocking the page. */
export function useSession(): SessionState {
  useEffect(() => {
    if (state.status === 'loading') void refreshSession()
  }, [])
  return useSyncExternalStore(subscribe, () => state)
}
