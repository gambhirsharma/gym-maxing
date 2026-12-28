import { SESSION_ENDED, UNREACHABLE, backend, backendUrl } from '../account/backend'
import { isNativeApp } from '../native'
import type { Estimate } from './food'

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
    await img.decode()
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
      signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]),
    })
    const body = (await response.json().catch(() => null)) as (Estimate & { error?: string }) | null
    if (response.ok && body) return { estimate: body, error: null }
    return { estimate: null, error: body?.error ?? UNREACHABLE }
  } catch {
    return { estimate: null, error: UNREACHABLE }
  }
}
