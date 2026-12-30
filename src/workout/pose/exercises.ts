import { jointAngle, midpoint, pickSideAngle, visible, type Point } from './angles'
import type { RepThresholds } from './repMachine'

/** MediaPipe Pose landmark indices. */
export const LM = {
  nose: 0,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftFoot: 31,
  rightFoot: 32,
} as const

export type PoseExerciseId = 'squat' | 'curl' | 'raise' | 'press'

export type FormCue = {
  id: string
  /** Short line on screen. */
  label: string
  /** Spoken cue. */
  speech: string
}

export type PoseExercise = {
  id: PoseExerciseId
  name: string
  cameraHint: string
  trackedAngle: string
  upThreshold: number
  downThreshold: number
  rest: 'up' | 'down'
  formChecks: { id: string; label: string }[]
}

export const POSE_EXERCISES: Record<PoseExerciseId, PoseExercise> = {
  squat: {
    id: 'squat',
    name: 'Squat',
    cameraHint: 'Prop the phone to the side or in front, full body in frame, feet visible.',
    trackedAngle: 'Knee angle (hip–knee–ankle)',
    upThreshold: 158,
    downThreshold: 100,
    rest: 'up',
    formChecks: [
      { id: 'depth', label: 'Depth' },
      { id: 'valgus', label: 'Knee cave' },
    ],
  },
  curl: {
    id: 'curl',
    name: 'Biceps curl',
    cameraHint: 'Stand facing the phone or side-on, upper arms and wrists in frame.',
    trackedAngle: 'Elbow angle (shoulder–elbow–wrist)',
    upThreshold: 55,
    downThreshold: 150,
    rest: 'down',
    formChecks: [
      { id: 'elbow-drift', label: 'Elbow drift' },
      { id: 'swing', label: 'Torso swing' },
    ],
  },
  raise: {
    id: 'raise',
    name: 'Lateral raise',
    cameraHint: 'Face the phone, arms and shoulders fully in frame.',
    trackedAngle: 'Shoulder angle (hip–shoulder–elbow)',
    upThreshold: 78,
    downThreshold: 32,
    rest: 'down',
    formChecks: [
      { id: 'too-high', label: 'Wrists above shoulders' },
      { id: 'uneven', label: 'Uneven raise' },
    ],
  },
  press: {
    id: 'press',
    name: 'Press',
    cameraHint: 'Face the phone, both arms in frame from shoulders to wrists.',
    trackedAngle: 'Elbow angle (shoulder–elbow–wrist)',
    upThreshold: 155,
    downThreshold: 95,
    rest: 'down',
    formChecks: [
      { id: 'flare', label: 'Elbows flaring' },
      { id: 'uneven', label: 'Uneven press' },
    ],
  },
}

export function thresholdsOf(ex: PoseExercise): RepThresholds {
  return { up: ex.upThreshold, down: ex.downThreshold, rest: ex.rest }
}

type NamedExercise = {
  code?: string
  name_en?: string
  group?: string
}

/** Map a catalog exercise onto the closest pose rules. Unknown lifts use the elbow-press fallback. */
export function poseExerciseFor(ex: NamedExercise | PoseExerciseId | string): PoseExercise {
  if (typeof ex === 'string') {
    if (ex in POSE_EXERCISES) return POSE_EXERCISES[ex as PoseExerciseId]
    return poseExerciseFor({ name_en: ex, code: ex })
  }

  const name = `${ex.name_en ?? ''} ${ex.code ?? ''}`.toLowerCase()
  const group = (ex.group ?? '').toLowerCase()

  if (/\bsquat\b/.test(name) || name.includes('hack squat') || name.includes('leg press')) {
    return POSE_EXERCISES.squat
  }
  if ((/\bcurl\b/.test(name) || group === 'biceps') && !name.includes('leg curl')) {
    return POSE_EXERCISES.curl
  }
  if (name.includes('lateral raise') || name.includes('front raise') || name.includes('rear delt raise')) {
    return POSE_EXERCISES.raise
  }
  return POSE_EXERCISES.press
}

function angleIfVisible(landmarks: Point[], a: number, b: number, c: number): { angle: number; vis: number } | null {
  const pa = landmarks[a]
  const pb = landmarks[b]
  const pc = landmarks[c]
  if (!visible(pa) || !visible(pb) || !visible(pc)) return null
  const angle = jointAngle(pa, pb, pc)
  if (!Number.isFinite(angle)) return null
  return { angle, vis: Math.min(pa.visibility ?? 1, pb.visibility ?? 1, pc.visibility ?? 1) }
}

function sidePair(
  landmarks: Point[],
  left: [number, number, number],
  right: [number, number, number],
): number | null {
  const L = angleIfVisible(landmarks, ...left)
  const R = angleIfVisible(landmarks, ...right)
  return pickSideAngle(L?.angle ?? null, R?.angle ?? null, L?.vis ?? 0, R?.vis ?? 0)
}

/** Tracked joint angle for this exercise, or null when the needed landmarks are missing. */
export function trackedAngle(ex: PoseExercise, landmarks: Point[]): number | null {
  if (ex.id === 'squat') {
    return sidePair(
      landmarks,
      [LM.leftHip, LM.leftKnee, LM.leftAnkle],
      [LM.rightHip, LM.rightKnee, LM.rightAnkle],
    )
  }
  if (ex.id === 'raise') {
    return sidePair(
      landmarks,
      [LM.leftHip, LM.leftShoulder, LM.leftElbow],
      [LM.rightHip, LM.rightShoulder, LM.rightElbow],
    )
  }
  return sidePair(
    landmarks,
    [LM.leftShoulder, LM.leftElbow, LM.leftWrist],
    [LM.rightShoulder, LM.rightElbow, LM.rightWrist],
  )
}

function hipKnee(landmarks: Point[]) {
  const lh = landmarks[LM.leftHip]
  const rh = landmarks[LM.rightHip]
  const lk = landmarks[LM.leftKnee]
  const rk = landmarks[LM.rightKnee]
  if (!visible(lh) || !visible(rh) || !visible(lk) || !visible(rk)) return null
  return { hip: midpoint(lh, rh), knee: midpoint(lk, rk) }
}

function squatDepth(landmarks: Point[], angle: number | null): FormCue | null {
  const pair = hipKnee(landmarks)
  if (!pair) return null
  const bent = angle != null && angle < 130
  if (!bent) return null
  // Image y grows downward, so a shallow squat keeps the hip above the knee.
  if (pair.hip.y < pair.knee.y - 0.02) {
    return { id: 'depth', label: 'Sit deeper', speech: 'Sit deeper' }
  }
  return null
}

function squatValgus(landmarks: Point[], angle: number | null): FormCue | null {
  if (angle != null && angle > 145) return null
  const check = (kneeI: number, ankleI: number, footI: number, hipI: number, inward: 1 | -1) => {
    const knee = landmarks[kneeI]
    const ankle = landmarks[ankleI]
    const foot = landmarks[footI]
    const hip = landmarks[hipI]
    if (!visible(knee) || !visible(ankle) || !visible(hip)) return false
    const toe = visible(foot) ? foot : ankle
    // Knee drifted toward the midline past the ankle/toe.
    const cave = (knee.x - toe.x) * inward
    return cave > 0.035
  }
  // Person facing the camera: their left is image-right, so a cave moves the left knee toward smaller x.
  const left = check(LM.leftKnee, LM.leftAnkle, LM.leftFoot, LM.leftHip, -1)
  const right = check(LM.rightKnee, LM.rightAnkle, LM.rightFoot, LM.rightHip, 1)
  if (left || right) return { id: 'valgus', label: 'Knees out', speech: 'Push your knees out' }
  return null
}

function curlElbowDrift(landmarks: Point[]): FormCue | null {
  const sides: Array<[number, number, number]> = [
    [LM.leftShoulder, LM.leftElbow, LM.leftHip],
    [LM.rightShoulder, LM.rightElbow, LM.rightHip],
  ]
  for (const [s, e, h] of sides) {
    const shoulder = landmarks[s]
    const elbow = landmarks[e]
    const hip = landmarks[h]
    if (!visible(shoulder) || !visible(elbow) || !visible(hip)) continue
    const torso = Math.abs(shoulder.x - hip.x) + 0.04
    if (Math.abs(elbow.x - shoulder.x) > Math.max(0.08, torso + 0.05)) {
      return { id: 'elbow-drift', label: 'Keep elbows in', speech: 'Keep your elbows at your sides' }
    }
  }
  return null
}

function curlSwing(landmarks: Point[]): FormCue | null {
  const ls = landmarks[LM.leftShoulder]
  const rs = landmarks[LM.rightShoulder]
  const lh = landmarks[LM.leftHip]
  const rh = landmarks[LM.rightHip]
  if (!visible(ls) || !visible(rs) || !visible(lh) || !visible(rh)) return null
  const shoulder = midpoint(ls, rs)
  const hip = midpoint(lh, rh)
  if (Math.abs(shoulder.x - hip.x) > 0.08) {
    return { id: 'swing', label: 'Stand still', speech: 'Keep your torso still' }
  }
  return null
}

function raiseTooHigh(landmarks: Point[]): FormCue | null {
  const pairs: Array<[number, number]> = [
    [LM.leftWrist, LM.leftShoulder],
    [LM.rightWrist, LM.rightShoulder],
  ]
  for (const [w, s] of pairs) {
    const wrist = landmarks[w]
    const shoulder = landmarks[s]
    if (!visible(wrist) || !visible(shoulder)) continue
    if (wrist.y < shoulder.y - 0.04) {
      return { id: 'too-high', label: 'Stop at shoulder height', speech: 'Stop at shoulder height' }
    }
  }
  return null
}

function raiseUneven(landmarks: Point[]): FormCue | null {
  const lw = landmarks[LM.leftWrist]
  const rw = landmarks[LM.rightWrist]
  if (!visible(lw) || !visible(rw)) return null
  if (Math.abs(lw.y - rw.y) > 0.07) {
    return { id: 'uneven', label: 'Match both arms', speech: 'Raise both arms together' }
  }
  return null
}

function pressFlare(landmarks: Point[]): FormCue | null {
  const sides: Array<[number, number]> = [
    [LM.leftShoulder, LM.leftElbow],
    [LM.rightShoulder, LM.rightElbow],
  ]
  for (const [s, e] of sides) {
    const shoulder = landmarks[s]
    const elbow = landmarks[e]
    if (!visible(shoulder) || !visible(elbow)) continue
    if (Math.abs(elbow.x - shoulder.x) > 0.14) {
      return { id: 'flare', label: 'Elbows in', speech: 'Keep your elbows from flaring' }
    }
  }
  return null
}

function pressUneven(landmarks: Point[]): FormCue | null {
  const left = angleIfVisible(landmarks, LM.leftShoulder, LM.leftElbow, LM.leftWrist)
  const right = angleIfVisible(landmarks, LM.rightShoulder, LM.rightElbow, LM.rightWrist)
  if (!left || !right) return null
  if (Math.abs(left.angle - right.angle) > 25) {
    return { id: 'uneven', label: 'Press evenly', speech: 'Press both arms evenly' }
  }
  return null
}

/** Form cues for the current pose. Empty when landmarks are incomplete or form looks fine. */
export function checkForm(ex: PoseExercise, landmarks: Point[], angle: number | null = trackedAngle(ex, landmarks)): FormCue[] {
  const cues: FormCue[] = []
  if (ex.id === 'squat') {
    const depth = squatDepth(landmarks, angle)
    const valgus = squatValgus(landmarks, angle)
    if (depth) cues.push(depth)
    if (valgus) cues.push(valgus)
  } else if (ex.id === 'curl') {
    const drift = curlElbowDrift(landmarks)
    const swing = curlSwing(landmarks)
    if (drift) cues.push(drift)
    if (swing) cues.push(swing)
  } else if (ex.id === 'raise') {
    const high = raiseTooHigh(landmarks)
    const uneven = raiseUneven(landmarks)
    if (high) cues.push(high)
    if (uneven) cues.push(uneven)
  } else {
    const flare = pressFlare(landmarks)
    const uneven = pressUneven(landmarks)
    if (flare) cues.push(flare)
    if (uneven) cues.push(uneven)
  }
  return cues
}

/** True when the joints needed to count this exercise are in view. */
export function poseReady(ex: PoseExercise, landmarks: Point[]): boolean {
  return trackedAngle(ex, landmarks) != null
}
