import { createClient } from '@aws-amplifygen3/backend-client-js'

/**
 * One Amplify Gen 3 backend client for the page (sign-in + Data API).
 * The URL and publishable key are inlined at build time by vite.config.ts.
 * With no backend configured (plain `pnpm dev`), accounts are simply disabled.
 */
const configuredUrl = import.meta.env.AMPLIFY_BACKEND_URL as string
// The local backend is on this machine's localhost. A phone on the tailnet can't reach that,
// so it goes through the dev / preview server's proxy instead (vite.config.ts).
const viaProxy = configuredUrl.startsWith('http://localhost:') && window.location.hostname.endsWith('.ts.net')
const url = configuredUrl && viaProxy ? window.location.origin : configuredUrl
const key = import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY as string

export const backendConfigured = Boolean(url && key)

let client: ReturnType<typeof createClient<any>> | undefined
export function backend() {
  if (!backendConfigured) throw new Error('Amplify backend is not configured')
  if (!client) client = createClient(url, key)
  return client
}

/** Turn an SDK error into a sentence a user can act on. */
export function friendlyError(error: { code?: string; status?: number; message?: string } | null | undefined) {
  if (!error) return null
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
    case 'EMAIL_NOT_VERIFIED':
      return 'Please verify your email first — check your inbox.'
  }
  if (error.status === 0) return 'Can’t reach the server. Check your connection and try again.'
  if (error.code === '23514') return 'One of the values is out of range.'
  return 'Something went wrong. Please try again.'
}
