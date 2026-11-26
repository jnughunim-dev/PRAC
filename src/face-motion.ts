export interface Gaze { x: number; y: number }

/** Bound the expression to a circle, keeping the features inside the face at any distance. */
export function gazeAt(x: number, y: number, centerX: number, centerY: number, radius: number): Gaze {
  const reach = Math.max(1, radius) * 1.25
  const gx = Math.tanh((x - centerX) / reach)
  const gy = Math.tanh((y - centerY) / reach)
  const length = Math.max(1, Math.hypot(gx, gy))
  return { x: gx / length, y: gy / length }
}

export function followGaze(current: Gaze, target: Gaze, seconds: number): Gaze {
  const amount = 1 - Math.exp(-18 * Math.max(0, seconds))
  return { x: current.x + (target.x - current.x) * amount, y: current.y + (target.y - current.y) * amount }
}

export const WINK_DELAY = 110
export const WINK_DURATION = 370

const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

/** Close quickly, hold the smile briefly, and reopen more gently. */
export function winkAt(elapsed: number): number {
  if (elapsed < 0 || elapsed >= WINK_DURATION) return 0
  if (elapsed < 85) return smooth(elapsed / 85)
  if (elapsed < 155) return 1
  return 1 - smooth((elapsed - 155) / (WINK_DURATION - 155))
}

/** An exaggerated but bounded head turn: more travel, foreshortening and a curved smile. */
export function expressionPose(gaze: Gaze) {
  const x = Math.max(-1, Math.min(1, gaze.x))
  const y = Math.max(-1, Math.min(1, gaze.y))
  return {
    x: x * 7.6, y: y * 5.8, rotation: x * 4.5,
    skew: x * -7.5, scaleX: 1 - Math.abs(x) * .13, scaleY: 1 - Math.abs(y) * .085,
    eyeX: x * 2.5, eyeY: y * 2.6,
    leftWidth: 1 - Math.max(0, x) * .17 + Math.max(0, -x) * .045,
    rightWidth: 1 - Math.max(0, -x) * .17 + Math.max(0, x) * .045,
    smileLeftX: 17.5 + x * 5, smileLeftY: 91 + y * 3.5,
    smileRightX: 81.5 + x * 5, smileRightY: 91 - y * 2,
  }
}

/** A single eyelid contour folds down and gently reopens; no second wink image is swapped in. */
export function eyeOutline(center: number, closure: number, width = 1): string {
  const c = Math.max(0, Math.min(1, closure))
  const x = center, y = 31, rx = (5.1 + c * .45) * width
  const top = y - 13.6 * (1 - c) - 2.4 * c
  const bottom = y + 13.6 * (1 - c) - c
  const k = .55228475
  return `M${x-rx} ${y}C${x-rx} ${y+(top-y)*k} ${x-rx*k} ${top} ${x} ${top}C${x+rx*k} ${top} ${x+rx} ${y+(top-y)*k} ${x+rx} ${y}C${x+rx} ${y+(bottom-y)*k} ${x+rx*k} ${bottom} ${x} ${bottom}C${x-rx*k} ${bottom} ${x-rx} ${y+(bottom-y)*k} ${x-rx} ${y}Z`
}
