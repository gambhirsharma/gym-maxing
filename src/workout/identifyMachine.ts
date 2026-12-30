import { SESSION_ENDED, UNREACHABLE, backend, backendUrl } from '../account/backend'
import { abortAfter } from '../abort'
import { EXERCISE_BY_CODE } from '../muscles'
import { isNativeApp } from '../native'
export type MachineMatch = { code: string; name: string; confidence: number }
export type MachineGuess = { matches: MachineMatch[]; note: string }

function apiBase() {
  const configured = import.meta.env.GYM_API_URL as string
  return (configured || (isNativeApp() ? backendUrl : '')).replace(/\/+$/, '')
}

export async function identifyMachinePhoto(
  photoDataUrl: string,
  signal: AbortSignal,
): Promise<{ guess: MachineGuess | null; error: string | null }> {
  try {
    const { data } = await backend().auth.getSession()
    const token = data?.session?.access_token
    if (!token) return { guess: null, error: SESSION_ENDED }
    const response = await fetch(`${apiBase()}/api/machine/identify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ photo: photoDataUrl.split(',')[1] }),
      signal: abortAfter(signal, 45_000),
    })
    const body = (await response.json().catch(() => null)) as (Record<string, unknown> & { error?: string }) | null
    const guess = response.ok ? asGuess(body) : null
    if (guess) return { guess, error: null }
    return { guess: null, error: (typeof body?.error === 'string' && body.error) || UNREACHABLE }
  } catch {
    return { guess: null, error: UNREACHABLE }
  }
}

function asGuess(body: Record<string, unknown> | null): MachineGuess | null {
  if (!body || !Array.isArray(body.matches)) return null
  const seen = new Set<string>()
  const matches: MachineMatch[] = []
  for (const raw of body.matches) {
    if (!raw || typeof raw !== 'object') continue
    const row = raw as Record<string, unknown>
    const code = typeof row.code === 'string' ? row.code.toUpperCase() : ''
    if (!code || seen.has(code) || !EXERCISE_BY_CODE.has(code)) continue
    const confidence = typeof row.confidence === 'number' && Number.isFinite(row.confidence)
      ? Math.max(0, Math.min(1, row.confidence))
      : 0
    seen.add(code)
    matches.push({
      code,
      name: typeof row.name === 'string' && row.name.trim() ? row.name : EXERCISE_BY_CODE.get(code)!.name_en,
      confidence,
    })
  }
  matches.sort((a, b) => b.confidence - a.confidence)
  return { matches, note: typeof body.note === 'string' ? body.note : '' }
}
