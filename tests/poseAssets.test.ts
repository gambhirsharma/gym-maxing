import { describe, expect, it } from 'vitest'
import { POSE_MODEL_CDN, POSE_MODEL_LOCAL, VISION_WASM_CDN, VISION_WASM_LOCAL, poseAssetPlan } from '../src/workout/pose/landmarker'

describe('pose assets', () => {
  it('prefers the bundled model and WASM, then the CDN', () => {
    expect(poseAssetPlan()).toEqual([
      { wasm: VISION_WASM_LOCAL, model: POSE_MODEL_LOCAL },
      { wasm: VISION_WASM_CDN, model: POSE_MODEL_CDN },
    ])
  })
})
