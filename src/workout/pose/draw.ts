import { visible, type Point } from './angles'
import { LM } from './exercises'

const BONES: Array<[number, number]> = [
  [LM.leftShoulder, LM.rightShoulder],
  [LM.leftShoulder, LM.leftElbow],
  [LM.leftElbow, LM.leftWrist],
  [LM.rightShoulder, LM.rightElbow],
  [LM.rightElbow, LM.rightWrist],
  [LM.leftShoulder, LM.leftHip],
  [LM.rightShoulder, LM.rightHip],
  [LM.leftHip, LM.rightHip],
  [LM.leftHip, LM.leftKnee],
  [LM.leftKnee, LM.leftAnkle],
  [LM.rightHip, LM.rightKnee],
  [LM.rightKnee, LM.rightAnkle],
  [LM.leftAnkle, LM.leftFoot],
  [LM.rightAnkle, LM.rightFoot],
]

/** Draw the pose skeleton onto a canvas the same size as the video frame. */
export function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  landmarks: Point[] | null,
  width: number,
  height: number,
) {
  ctx.clearRect(0, 0, width, height)
  if (!landmarks) return

  ctx.lineWidth = Math.max(3, width * 0.006)
  ctx.strokeStyle = '#de6b35'
  ctx.fillStyle = '#efece6'
  ctx.lineCap = 'round'

  for (const [a, b] of BONES) {
    const pa = landmarks[a]
    const pb = landmarks[b]
    if (!visible(pa, 0.4) || !visible(pb, 0.4)) continue
    ctx.beginPath()
    ctx.moveTo(pa.x * width, pa.y * height)
    ctx.lineTo(pb.x * width, pb.y * height)
    ctx.stroke()
  }

  const joints = [
    LM.leftShoulder, LM.rightShoulder, LM.leftElbow, LM.rightElbow, LM.leftWrist, LM.rightWrist,
    LM.leftHip, LM.rightHip, LM.leftKnee, LM.rightKnee, LM.leftAnkle, LM.rightAnkle,
  ]
  const r = Math.max(3.5, width * 0.008)
  for (const i of joints) {
    const p = landmarks[i]
    if (!visible(p, 0.4)) continue
    ctx.beginPath()
    ctx.arc(p.x * width, p.y * height, r, 0, Math.PI * 2)
    ctx.fill()
  }
}
