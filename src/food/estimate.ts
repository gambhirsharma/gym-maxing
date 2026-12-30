import { SESSION_ENDED, UNREACHABLE, backend, backendUrl } from '../account/backend'
import { abortAfter } from '../abort'
import { isNativeApp } from '../native'
import { cleanNutrition, type Estimate, type EstimatedItem } from './food'
import type { TargetProfile } from './targets'

/**
 * The /api server sits next to the web app. The bundled iPhone app has no server of its own, so it
 * calls GYM_API_URL, or the backend's address when one host serves both (the Tailscale setup).
 */
function apiBase() {
  const configured = import.meta.env.GYM_API_URL as string
  return (configured || (isNativeApp() ? backendUrl : '')).replace(/\/+$/, '')
}

const PHOTO_SIDE = 1024

/** Shrinks a photo to a JPEG small enough to upload on gym Wi-Fi. This also drops its location data. */
export async function preparePhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    try {
      await img.decode()
    } catch {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve()
        img.onerror = () => reject(new Error('decode'))
      })
    }
    const scale = Math.min(1, PHOTO_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.8)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function estimateMeal(
  meal: { description: string; photo: string | null },
  signal: AbortSignal,
): Promise<{ estimate: Estimate | null; error: string | null }> {
  try {
    const { data } = await backend().auth.getSession()
    const token = data?.session?.access_token
    if (!token) return { estimate: null, error: SESSION_ENDED }
    const response = await fetch(`${apiBase()}/api/food/estimate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ description: meal.description, photo: meal.photo?.split(',')[1] }),
      signal: abortAfter(signal, 45_000),
    })
    const body = (await response.json().catch(() => null)) as (Record<string, unknown> & { error?: string }) | null
    const estimate = response.ok ? asEstimate(body) : null
    if (estimate) return { estimate, error: null }
    return { estimate: null, error: (typeof body?.error === 'string' && body.error) || UNREACHABLE }
  } catch {
    return { estimate: null, error: UNREACHABLE }
  }
}

function asEstimate(body: Record<string, unknown> | null): Estimate | null {
  if (!body || !Array.isArray(body.items)) return null
  const items: EstimatedItem[] = body.items.flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return []
    const row = raw as Record<string, unknown>
    const name = typeof row.name === 'string' ? row.name.trim() : ''
    if (!name) return []
    return [{
      name,
      portion: typeof row.portion === 'string' ? row.portion : '',
      ...cleanNutrition(row),
    }]
  })
  if (!items.length) return null
  return {
    name: typeof body.name === 'string' && body.name.trim() ? body.name.trim() : 'Meal',
    items,
    note: typeof body.note === 'string' ? body.note : '',
  }
}

const asNumber = (raw: unknown) => {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN
  return Number.isFinite(n) ? n : null
}

/**
 * Profile fields for suggested targets. Uses the signed-in session already available
 * to food estimates; returns null when there is no session or the row cannot be read.
 */
export async function loadTargetProfile(): Promise<TargetProfile | null> {
  try {
    const { data } = await backend().auth.getSession()
    const userId = data?.session?.user?.id as string | undefined
    if (!userId) return null
    const { data: row } = await backend()
      .from('profiles')
      .select('sex, birth_year, height_cm, weight_kg, training_days, goal')
      .eq('id', userId)
      .maybeSingle()
    if (!row || typeof row !== 'object') return null
    const r = row as Record<string, unknown>
    return {
      sex: typeof r.sex === 'string' ? r.sex : null,
      birth_year: asNumber(r.birth_year),
      height_cm: asNumber(r.height_cm),
      weight_kg: asNumber(r.weight_kg),
      training_days: asNumber(r.training_days),
      goal: typeof r.goal === 'string' ? r.goal : null,
    }
  } catch {
    return null
  }
}
