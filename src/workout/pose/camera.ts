export type FacingMode = 'user' | 'environment'

export class CameraError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'CameraError'
    this.code = code
  }
}

/** Human-readable reason the camera could not start. Safe to call with any thrown value. */
export function cameraErrorMessage(err: unknown): string {
  if (err instanceof CameraError && err.message) return err.message

  const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : ''
  const message = err instanceof Error ? err.message : ''

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Camera permission was denied. Allow camera access, or count reps by hand.'
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No camera was found on this device. Count reps by hand.'
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'The camera is already in use or could not be started. Close other apps using it, or count reps by hand.'
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return 'This camera cannot open with the requested settings. Try the other camera, or count reps by hand.'
  }
  if (name === 'SecurityError') {
    return 'The camera needs a secure page (HTTPS). Count reps by hand if this page cannot use the camera.'
  }
  if (name === 'AbortError') {
    return 'Opening the camera was interrupted. Try again, or count reps by hand.'
  }
  if (name === 'NotSupportedError' || name === 'TypeError') {
    return 'This browser cannot open a camera. Count reps by hand.'
  }
  if (typeof window !== 'undefined' && typeof navigator !== 'undefined' && !window.isSecureContext) {
    return 'The camera needs a secure page (HTTPS). Count reps by hand if this page cannot use the camera.'
  }
  if (message) {
    if (/count reps by hand/i.test(message)) return message
    return `${message} Count reps by hand if the camera stays unavailable.`
  }
  return 'The camera could not be opened. Count reps by hand.'
}

export function stopStream(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((track) => track.stop())
}

/**
 * Open the front (`user`) or rear (`environment`) camera.
 * Audio is never requested. Frames stay on this device.
 */
export async function openCamera(facing: FacingMode): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new CameraError('unsupported', 'This browser cannot open a camera. Count reps by hand.')
  }
  if (!window.isSecureContext) {
    throw new CameraError('insecure', cameraErrorMessage({ name: 'SecurityError' }))
  }

  const tryOpen = (mode: FacingMode | 'any') =>
    navigator.mediaDevices.getUserMedia({
      audio: false,
      video:
        mode === 'any'
          ? { width: { ideal: 1280 }, height: { ideal: 720 } }
          : {
              facingMode: { ideal: mode },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
    })

  try {
    return await tryOpen(facing)
  } catch (first) {
    // Some devices reject a facingMode constraint even when a camera exists.
    const name = first && typeof first === 'object' && 'name' in first ? String((first as { name: unknown }).name) : ''
    if (name === 'OverconstrainedError' || name === 'NotFoundError') {
      try {
        return await tryOpen('any')
      } catch (second) {
        throw new CameraError(name || 'camera', cameraErrorMessage(second))
      }
    }
    throw new CameraError(name || 'camera', cameraErrorMessage(first))
  }
}
