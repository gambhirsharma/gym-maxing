import { createClient } from '@aws-amplifygen3/backend-client-js'
import { isNativeApp } from '../native'
import { nativeAuthMode, resolveBackendUrl } from './backendUrl'

/**
 * One Amplify Gen 3 backend client for the page (sign-in + Data API).
 * The URL and publishable key are inlined at build time by vite.config.ts.
 * With no backend configured (plain `pnpm dev`), accounts are simply disabled.
 */
const configuredUrl = import.meta.env.AMPLIFY_BACKEND_URL as string
const page = typeof window === 'undefined' ? { hostname: '', origin: '' } : window.location
const url = resolveBackendUrl(configuredUrl, page.hostname, page.origin)
const key = import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY as string

export const backendUrl = url
export const backendConfigured = Boolean(url && key)

let client: ReturnType<typeof createClient<any>> | undefined
export function backend() {
  if (!backendConfigured) throw new Error('Amplify backend is not configured')
  if (!client) {
    const authMode = nativeAuthMode(typeof window !== 'undefined' && isNativeApp(), url, page.hostname)
    client = authMode ? createClient(url, key, { auth: { authMode } }) : createClient(url, key)
  }
  return client
}

/** The request never got an answer: retrying later can work. */
export const UNREACHABLE = 'Can’t reach the server. Check your connection and try again.'
export const SESSION_ENDED = 'You’ve been signed out. Sign in again to save your changes.'

/**
 * Turn an SDK error into a sentence a user can act on. Data API errors carry their HTTP status on
 * the response, not the error, so pass it as `status`.
 */
export function friendlyError(error: { code?: string; status?: number; message?: string } | null | undefined, status?: number) {
  if (!error) return null
  if (status === 0 || status === 408 || status === 429 || (status && status >= 500)) return UNREACHABLE
  if (status === 401) return SESSION_ENDED
  switch (error.code) {
    case 'INVALID_EMAIL_OR_PASSWORD':
      return 'Wrong email or password.'
    case 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL':
      return 'An account with that email already exists. Try signing in.'
    case 'PASSWORD_TOO_SHORT':
      return 'Password is too short (at least 8 characters).'
    case 'PASSWORD_TOO_LONG':
      return 'Password is too long.'
    case 'INVALID_EMAIL':
      return 'That email address doesn’t look right.'
    case 'INVALID_ORIGIN':
      return 'This page isn’t allowed to sign in. Open the app from the usual address and try again.'
    case 'EMAIL_NOT_VERIFIED':
      return 'Please verify your email first — check your inbox.'
  }
  if (error.status === 0) return UNREACHABLE
  if (error.code === '23514') return 'One of the values is out of range.'
  return 'Something went wrong. Please try again.'
}
