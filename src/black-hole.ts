export const BLACK_HOLE_DURATION = 3600
export const REDUCED_BLACK_HOLE_DURATION = 700

export interface VortexSeed {
  latitude: number; longitude: number; shell: number; delay: number; driftX: number; driftY: number
}

const smooth = (value: number) => {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

/** An absolute-time timeline keeps the collapse and recovery consistent at any frame rate. */
export function blackHoleState(elapsed: number, reduced = false) {
  const time = Math.max(0, elapsed)
  if (reduced) {
    const progress = Math.min(1, time / REDUCED_BLACK_HOLE_DURATION)
    return { pull: 0, baseAlpha: progress >= 1 ? 1 : 1 - .5 * Math.sin(progress * Math.PI), particleAlpha: 0, done: progress >= 1 }
  }
  const pull = time < 1500 ? smooth(time / 1500) : time < 1900 ? 1 : 1 - smooth((time - 1900) / 1700)
  const baseAlpha = time < 250 ? 1 - smooth(time / 250) : smooth((time - 3300) / 300)
  const particleAlpha = (1 - baseAlpha) * (1 - smooth((pull - .92) / .08))
  return { pull, baseAlpha, particleAlpha, done: time >= BLACK_HOLE_DURATION }
}

/** Each glyph grain leaves independently, joins a 3D sphere, then spirals into its core. */
export function vortexParticle(origin: { x: number; y: number }, seed: VortexSeed, elapsed: number, width: number, height: number) {
  const time = Math.max(0, Math.min(BLACK_HOLE_DURATION, elapsed))
  const travel = time < 1500 ? time : time < 1900 ? 1500 : (BLACK_HOLE_DURATION - time) / 1700 * 1500
  const released = smooth((travel - seed.delay) / 250)
  const gather = smooth((travel - 180 - seed.delay * .4) / 650)
  const suction = smooth((travel - 850) / 650)
  const radius = Math.min(width, height) * .31 * seed.shell * (1 - suction)
  const armSpacing = Math.PI * 2 / 5
  const arm = Math.round(seed.longitude / armSpacing) * armSpacing
  const armBlend = smooth((travel - 800) / 400) * .9
  const longitude = seed.longitude + (arm - seed.longitude) * armBlend
  const angle = longitude + travel * .003 + suction * (Math.PI * 4 + seed.shell * 7)
  const latitude = seed.latitude * (1 - suction * .8) + Math.sin(angle * .6) * suction * .16
  const sx = Math.cos(latitude) * Math.cos(angle)
  const sy = Math.sin(latitude)
  const sz = Math.cos(latitude) * Math.sin(angle)
  // Tilt the rotating sphere so its front and back form visible spiral orbits.
  const tilt = .55
  const py = sy * Math.cos(tilt) - sz * Math.sin(tilt)
  const depth = sy * Math.sin(tilt) + sz * Math.cos(tilt)
  const perspective = 3 / (3 - depth * .8)
  const sphereX = width / 2 + sx * radius * perspective
  const sphereY = height / 2 + py * radius * perspective
  const drift = Math.sin(released * Math.PI) * (1 - gather)
  const x = origin.x + (sphereX - origin.x) * gather + seed.driftX * drift
  const y = origin.y + (sphereY - origin.y) * gather + seed.driftY * drift
  const depthMix = 1 - gather + gather * (.4 + .6 * (depth + 1) / 2)
  const alpha = released * depthMix * (1 - smooth((travel - 1360) / 140))
  return { x, y, released, alpha, depthScale: 1 - gather + gather * (.65 + .6 * (depth + 1) / 2), travel }
}
