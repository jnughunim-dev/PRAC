const clamp = (value: number) => Math.max(0, Math.min(1, value))
export function smoothStep(value: number): number {
  const t = clamp(value)
  return t * t * (3 - 2 * t)
}
export function expansionAt(from: number, to: number, elapsed: number, duration: number): number {
  if (duration <= 0) return clamp(to)
  return clamp(from + (to - from) * clamp(elapsed / duration))
}

/** A short anticipation releases into one continuous, liquid shape change. */
export function liquidProgress(progress: number): number {
  return smoothStep((clamp(progress) - .085) / .83)
}
export function liquidWarp(progress: number, diameter: number) {
  const t = clamp(progress)
  const blend = liquidProgress(t)
  const pressure = Math.sin(Math.min(1, t / .19) * Math.PI)
  const elasticity = Math.sin(blend * Math.PI)
  return {
    scaleX: 1 + pressure * .075 + elasticity * .035,
    scaleY: 1 - pressure * .045 - elasticity * .045,
    sag: elasticity * diameter * .045,
    elasticity,
  }
}
export function expansionGeometry(progress: number, diameter: number, width: number, height: number) {
  const blend = liquidProgress(progress)
  const warp = liquidWarp(progress, diameter)
  const size = Math.min(diameter * 1.36, width * .94, height * .84)
  return {
    width: size, height: size, rounding: 0,
    surfaceAlpha: blend, textureAlpha: 1, orbAlpha: 1 - blend,
    orbScaleX: warp.scaleX, orbScaleY: warp.scaleY,
    waxScaleX: .94 + blend * .06, waxScaleY: .94 + blend * .06, waxY: warp.sag,
    blend,
  }
}

/** Small rounded drops briefly stretch away and merge back, like the liquid reference. */
export function dropletPose(progress: number, index: number, diameter: number) {
  const t = clamp(progress)
  const visible = smoothStep((t - .11 - index * .025) / .1) * (1 - smoothStep((t - .43 - index * .035) / .22))
  const flow = smoothStep((t - .12) / .55)
  const side = index === 1 ? -1 : 1
  return {
    x: side * diameter * (.40 + Math.sin(flow * Math.PI) * (.08 + index * .025)),
    y: diameter * (-.26 + index * .21 + flow * flow * .18),
    scaleX: .75 + Math.sin(flow * Math.PI) * .35,
    scaleY: 1 + Math.sin(flow * Math.PI) * .65,
    opacity: visible,
  }
}
