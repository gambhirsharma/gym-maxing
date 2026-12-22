import { useEffect, useSyncExternalStore } from 'react'
import { backend, backendConfigured } from './backend'

export type SessionUser = { id: string; email?: string; name?: string }
export type SessionState = { status: 'loading' | 'signed-out' | 'signed-in' | 'disabled'; user: SessionUser | null }

// A tiny app-wide store: `backend().auth` has no change subscription, so every
// sign-in / sign-up / sign-out calls refreshSession() to re-read the session.
let state: SessionState = backendConfigured ? { status: 'loading', user: null } : { status: 'disabled', user: null }
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l))

export async function refreshSession() {
  if (!backendConfigured) return
  let user: SessionUser | null = null
  try {
    const { data } = await backend().auth.getSession()
    user = data?.session?.user ?? null
  } catch {
    /* unreachable backend: treat as signed out */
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
