import type { Point } from './angles'

/**
 * WASM is fetched from jsDelivr so the app does not vendor the ~13 MB binaries.
 *
 * Pin the version to the installed package, for example:
 *   https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm
 *
 * Local / offline alternative: copy `node_modules/@mediapipe/tasks-vision/wasm`
 * to `public/mediapipe/wasm` and pass `/mediapipe/wasm` to FilesetResolver.forVisionTasks.
 *
 * The pose model (.task) is downloaded from Google's MediaPipe model CDN.
 * Camera frames are never uploaded; inference stays on this device.
 */
export const VISION_WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm'

export const POSE_MODEL_CDN =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'

export type PoseLandmarkerHandle = {
  detect: (video: HTMLVideoElement, timestampMs: number) => Point[] | null
  close: () => void
}

type LandmarkLike = { x: number; y: number; z?: number; visibility?: number }

type PoseLandmarkerLike = {
  detectForVideo: (video: HTMLVideoElement, timestampMs: number) => { landmarks?: LandmarkLike[][] }
  close: () => void
}

type VisionModule = {
  FilesetResolver: {
    forVisionTasks: (wasmRoot: string) => Promise<unknown>
  }
  PoseLandmarker: {
    createFromOptions: (
      vision: unknown,
      options: {
        baseOptions: { modelAssetPath: string; delegate: 'GPU' | 'CPU' }
        runningMode: 'VIDEO'
        numPoses: number
        minPoseDetectionConfidence?: number
        minPosePresenceConfidence?: number
        minTrackingConfidence?: number
      },
    ) => Promise<PoseLandmarkerLike>
  }
}

export class PoseUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PoseUnavailableError'
  }
}

async function importTasksVision(): Promise<VisionModule> {
  try {
    // Lazy-load so the pose model is not part of the initial app bundle.
    const mod = (await import('@mediapipe/tasks-vision')) as VisionModule
    if (!mod?.FilesetResolver || !mod?.PoseLandmarker) {
      throw new PoseUnavailableError(
        'Pose tracking failed to load. Count reps by hand.',
      )
    }
    return mod
  } catch (err) {
    if (err instanceof PoseUnavailableError) throw err
    throw new PoseUnavailableError(
      'Pose tracking is not available. Install @mediapipe/tasks-vision, or count reps by hand.',
    )
  }
}

async function createWithDelegate(
  PoseLandmarker: VisionModule['PoseLandmarker'],
  vision: unknown,
  delegate: 'GPU' | 'CPU',
): Promise<PoseLandmarkerLike> {
  return PoseLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: POSE_MODEL_CDN, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  })
}

/** Load MediaPipe Pose Landmarker. Throws PoseUnavailableError with a message the UI can show. */
export async function createPoseLandmarker(): Promise<PoseLandmarkerHandle> {
  const { FilesetResolver, PoseLandmarker } = await importTasksVision()
  let vision: unknown
  try {
    vision = await FilesetResolver.forVisionTasks(VISION_WASM_CDN)
  } catch {
    throw new PoseUnavailableError(
      'Could not download the pose model. Check your connection, or count reps by hand.',
    )
  }

  let landmarker: PoseLandmarkerLike
  try {
    landmarker = await createWithDelegate(PoseLandmarker, vision, 'GPU')
  } catch {
    try {
      landmarker = await createWithDelegate(PoseLandmarker, vision, 'CPU')
    } catch {
      throw new PoseUnavailableError(
        'Could not start pose tracking on this device. Count reps by hand.',
      )
    }
  }

  return {
    detect(video, timestampMs) {
      const result = landmarker.detectForVideo(video, timestampMs)
      const pose = result.landmarks?.[0]
      return pose && pose.length > 0 ? pose : null
    },
    close() {
      landmarker.close()
    },
  }
}
