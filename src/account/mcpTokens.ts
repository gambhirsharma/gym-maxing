import { backend, friendlyError } from './backend'

/** One row of public.mcp_tokens as the owner sees it (never the token itself). */
export type McpToken = { id: string; label: string; token_prefix: string; created_at: string; last_used_at: string | null }

/** The endpoint AI assistants connect to: the /api server next to this app. */
export const mcpEndpoint = () => `${window.location.origin}/api/mcp`

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function listTokens(userId: string) {
  const { data, error } = await backend()
    .from('mcp_tokens')
    .select('id, label, token_prefix, created_at, last_used_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  return { tokens: (data ?? []) as McpToken[], error: friendlyError(error) }
}

/**
 * Makes a new token in the browser and stores only its SHA-256 hash, so the server never sees
 * or keeps the token itself. Returns the token once; it can't be shown again.
 */
export async function createToken(userId: string, label: string) {
  const token = 'gmx_' + base64url(crypto.getRandomValues(new Uint8Array(32)))
  const { error } = await backend()
    .from('mcp_tokens')
    .insert({ user_id: userId, label: label.trim().slice(0, 40) || 'AI assistant', token_hash: await sha256Hex(token), token_prefix: token.slice(0, 8) })
  return { token: error ? null : token, error: friendlyError(error) }
}

export async function revokeToken(userId: string, id: string) {
  const { error } = await backend().from('mcp_tokens').delete().eq('user_id', userId).eq('id', id)
  return friendlyError(error)
}
