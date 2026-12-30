import { describe, expect, it } from 'vitest'
import { jointAngle, midpoint, pickSideAngle, smoothAngle, visible, type Point } from '../src/workout/pose/angles'
import { CameraError, cameraErrorMessage } from '../src/workout/pose/camera'
import { checkForm, poseExerciseFor, POSE_EXERCISES, trackedAngle, thresholdsOf } from '../src/workout/pose/exercises'
import { createRepMachine, runRepSequence, stepRepMachine } from '../src/workout/pose/repMachine'

const p = (x: number, y: number, visibility = 1): Point => ({ x, y, visibility })

describe('joint angles', () => {
  it('measures a right angle, a straight line, and a folded joint', () => {
    expect(jointAngle(p(0, 1), p(0, 0), p(1, 0))).toBeCloseTo(90, 5)
    expect(jointAngle(p(-1, 0), p(0, 0), p(1, 0))).toBeCloseTo(180, 5)
    expect(jointAngle(p(1, 0), p(0, 0), p(1, 0))).toBeCloseTo(0, 5)
  })

  it('returns NaN when a segment has no length', () => {
    expect(jointAngle(p(0, 0), p(0, 0), p(1, 0))).toBeNaN()
  })

  it('averages both sides when they are visible, otherwise uses the clearer side', () => {
    expect(pickSideAngle(90, 100, 0.9, 0.9)).toBe(95)
    expect(pickSideAngle(90, null, 0.9, 0.1)).toBe(90)
    expect(pickSideAngle(null, 80, 0.2, 0.8)).toBe(80)
    expect(pickSideAngle(null, null, 0, 0)).toBeNull()
  })

  it('treats missing visibility as usable and rejects low confidence', () => {
    expect(visible({ x: 0.2, y: 0.3 })).toBe(true)
    expect(visible(p(0.2, 0.3, 0.2))).toBe(false)
    expect(visible(undefined)).toBe(false)
  })

  it('smooths a live angle toward the new sample', () => {
    expect(smoothAngle(null, 100)).toBe(100)
    expect(smoothAngle(100, 80, 0.5)).toBe(90)
    expect(midpoint(p(0, 0), p(1, 1))).toMatchObject({ x: 0.5, y: 0.5 })
  })
})

describe('rep machine', () => {
  const squat = thresholdsOf(POSE_EXERCISES.squat)
  const curl = thresholdsOf(POSE_EXERCISES.curl)
  const raise = thresholdsOf(POSE_EXERCISES.raise)

  it('counts one squat on a full stand-sit-stand cycle', () => {
    const end = runRepSequence([170, 150, 120, 95, 110, 140, 165], squat)
    expect(end.reps).toBe(1)
    expect(end.phase).toBe('rest')
  })

  it('does not count jitter around the standing threshold', () => {
    const end = runRepSequence([170, 160, 155, 159, 162, 157, 161], squat)
    expect(end.reps).toBe(0)
  })

  it('does not count a half rep that never returns to the top', () => {
    expect(runRepSequence([170, 140, 110, 92], squat).reps).toBe(0)
  })

  it('counts two full squat cycles and ignores samples in the hysteresis band', () => {
    const cycle = [168, 130, 96, 120, 150, 162]
    const end = runRepSequence([...cycle, ...cycle], squat)
    expect(end.reps).toBe(2)
  })

  it('does not count a start from the bottom until a later full cycle', () => {
    const fromBottom = runRepSequence([92, 120, 165], squat)
    expect(fromBottom.reps).toBe(0)
    const thenOne = runRepSequence([92, 165, 95, 168], squat)
    expect(thenOne.reps).toBe(1)
  })

  it('counts a curl when the elbow flexes and extends again', () => {
    const end = runRepSequence([165, 120, 50, 80, 140, 158], curl)
    expect(end.reps).toBe(1)
  })

  it('counts a lateral raise on down-up-down', () => {
    const end = runRepSequence([20, 40, 70, 85, 60, 28], raise)
    expect(end.reps).toBe(1)
  })

  it('ignores non-finite angles', () => {
    let state = createRepMachine()
    state = stepRepMachine(state, 170, squat)
    state = stepRepMachine(state, Number.NaN, squat)
    state = stepRepMachine(state, 90, squat)
    state = stepRepMachine(state, 170, squat)
    expect(state.reps).toBe(1)
  })
})

describe('pose exercises', () => {
  it('maps catalog names onto squat, curl, raise, and the press fallback', () => {
    expect(poseExerciseFor({ code: 'E14', name_en: 'Hack Squat', group: 'legs' }).id).toBe('squat')
    expect(poseExerciseFor({ code: 'D04', name_en: 'Standing Dumbbell Curl', group: 'biceps' }).id).toBe('curl')
    expect(poseExerciseFor({ code: 'C04', name_en: 'Dumbbell Lateral Raise', group: 'shoulders' }).id).toBe('raise')
    expect(poseExerciseFor({ code: 'A01', name_en: 'Vertical Chest Press', group: 'chest' }).id).toBe('press')
    expect(poseExerciseFor({ code: 'E05', name_en: 'Lying Leg Curl', group: 'legs' }).id).toBe('press')
  })

  it('reads a squat knee angle from synthetic landmarks', () => {
    const landmarks: Point[] = Array.from({ length: 33 }, () => p(0, 0, 0))
    landmarks[23] = p(0.4, 0.4)
    landmarks[25] = p(0.4, 0.6)
    landmarks[27] = p(0.4, 0.85)
    landmarks[24] = p(0.6, 0.4)
    landmarks[26] = p(0.6, 0.6)
    landmarks[28] = p(0.6, 0.85)
    const angle = trackedAngle(POSE_EXERCISES.squat, landmarks)
    expect(angle).toBeGreaterThan(160)
  })

  it('flags squat depth and knee cave, curl drift, and raise height', () => {
    const squat: Point[] = Array.from({ length: 33 }, () => p(0.5, 0.5, 0))
    squat[23] = p(0.42, 0.42)
    squat[24] = p(0.58, 0.42)
    squat[25] = p(0.42, 0.62)
    squat[26] = p(0.58, 0.62)
    squat[27] = p(0.42, 0.82)
    squat[28] = p(0.58, 0.82)
    squat[31] = p(0.42, 0.86)
    squat[32] = p(0.58, 0.86)
    expect(checkForm(POSE_EXERCISES.squat, squat, 110).some((c) => c.id === 'depth')).toBe(true)

    const cave: Point[] = Array.from({ length: 33 }, () => p(0.5, 0.5, 0))
    cave[23] = p(0.58, 0.66)
    cave[24] = p(0.42, 0.66)
    cave[25] = p(0.50, 0.62)
    cave[26] = p(0.42, 0.62)
    cave[27] = p(0.58, 0.82)
    cave[28] = p(0.42, 0.82)
    cave[31] = p(0.58, 0.86)
    cave[32] = p(0.42, 0.86)
    expect(checkForm(POSE_EXERCISES.squat, cave, 95).some((c) => c.id === 'valgus')).toBe(true)

    const curl: Point[] = Array.from({ length: 33 }, () => p(0.5, 0.5, 0))
    curl[11] = p(0.40, 0.30)
    curl[13] = p(0.22, 0.48)
    curl[15] = p(0.28, 0.62)
    curl[23] = p(0.42, 0.58)
    curl[12] = p(0.60, 0.30)
    curl[14] = p(0.62, 0.48)
    curl[16] = p(0.62, 0.62)
    curl[24] = p(0.58, 0.58)
    expect(checkForm(POSE_EXERCISES.curl, curl, 70).some((c) => c.id === 'elbow-drift')).toBe(true)

    const raise: Point[] = Array.from({ length: 33 }, () => p(0.5, 0.5, 0))
    raise[11] = p(0.40, 0.35)
    raise[12] = p(0.60, 0.35)
    raise[13] = p(0.28, 0.28)
    raise[14] = p(0.72, 0.28)
    raise[15] = p(0.22, 0.22)
    raise[16] = p(0.78, 0.40)
    raise[23] = p(0.42, 0.62)
    raise[24] = p(0.58, 0.62)
    const raiseCues = checkForm(POSE_EXERCISES.raise, raise, 80)
    expect(raiseCues.some((c) => c.id === 'too-high')).toBe(true)
    expect(raiseCues.some((c) => c.id === 'uneven')).toBe(true)
  })
})

describe('camera errors', () => {
  it('explains permission, missing device, and insecure pages', () => {
    expect(cameraErrorMessage({ name: 'NotAllowedError' })).toMatch(/permission was denied/i)
    expect(cameraErrorMessage({ name: 'NotFoundError' })).toMatch(/No camera was found/)
    expect(cameraErrorMessage({ name: 'SecurityError' })).toMatch(/HTTPS/)
    expect(cameraErrorMessage({ name: 'NotSupportedError', message: 'Not supported' })).toMatch(/cannot open a camera/)
    expect(cameraErrorMessage(new CameraError('unsupported', 'This browser cannot open a camera. Count reps by hand.')))
      .toBe('This browser cannot open a camera. Count reps by hand.')
    expect(cameraErrorMessage(new Error('Not supported Count reps by hand if the camera stays unavailable.')))
      .toBe('Not supported Count reps by hand if the camera stays unavailable.')
  })
})
