import type { Point } from './angles'

/**
 * Prefer the bundled pose model and WASM so a gym iPhone can count reps without
 * the CDN. The CDN is the fallback when those files were not copied into the build.
 * Camera frames are never uploaded; inference stays on this device.
 */
export const VISION_WASM_LOCAL = '/mediapipe/wasm'
export const POSE_MODEL_LOCAL = '/mediapipe/pose_landmarker_lite.task'
export const VISION_WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm'
export const POSE_MODEL_CDN =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'

export function poseAssetPlan() {
  return [
    { wasm: VISION_WASM_LOCAL, model: POSE_MODEL_LOCAL },
    { wasm: VISION_WASM_CDN, model: POSE_MODEL_CDN },
  ]
}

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
  modelAssetPath: string,
  delegate: 'GPU' | 'CPU',
): Promise<PoseLandmarkerLike> {
  return PoseLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  })
}

async function createLandmarker(mod: VisionModule, wasm: string, model: string) {
  const vision = await mod.FilesetResolver.forVisionTasks(wasm)
  try {
    return await createWithDelegate(mod.PoseLandmarker, vision, model, 'GPU')
  } catch {
    return await createWithDelegate(mod.PoseLandmarker, vision, model, 'CPU')
  }
}

/** Load MediaPipe Pose Landmarker. Throws PoseUnavailableError with a message the UI can show. */
export async function createPoseLandmarker(): Promise<PoseLandmarkerHandle> {
  const mod = await importTasksVision()
  let landmarker: PoseLandmarkerLike | null = null
  for (const assets of poseAssetPlan()) {
    try {
      landmarker = await createLandmarker(mod, assets.wasm, assets.model)
      break
    } catch {
      landmarker = null
    }
  }
  if (!landmarker) {
    throw new PoseUnavailableError(
      'Could not start pose tracking on this device. Count reps by hand.',
    )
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
