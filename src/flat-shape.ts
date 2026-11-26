export interface ShapePoint { x: number; y: number }
const clamp = (value: number) => Math.max(0, Math.min(1, value))
const smooth = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t) }
export const BURST_DURATION = 360
export const REFORM_DURATION = 440

const meltedCoordinates = [
  [50,-1],[65,-3],[77,3],[80,-5],[90,-4],[99,3],[100,12],[92,19],
  [94,29],[99,40],[106,50],[112,60],[110,68],[103,75],[103,86],[97,100],
  [86,109],[75,109],[72,103],[78,94],[71,94],[58,99],[44,100],[28,96],
  [13,87],[3,74],[-2,59],[-1,43],[4,29],[14,18],[26,10],[38,5],
]
const melted = meltedCoordinates.map(([x,y]) => ({ x: x!, y: y! }))
const sphere = melted.map((_, index) => {
  const angle = -Math.PI / 2 + index / melted.length * Math.PI * 2
  return { x: 50 + Math.cos(angle) * 50, y: 50 + Math.sin(angle) * 50 }
})
const lowerHole = [[93,55],[100,65],[99,78],[93,90],[87,95],[86,91],[91,80],[94,68]].map(([x,y]) => ({x:x!,y:y!}))
const upperHole = [[81,7],[84,4],[89,7],[88,12],[84,13],[81,10]].map(([x,y]) => ({x:x!,y:y!}))

export interface MeltShape {
  outline: ShapePoint[]
  lowerHole: ShapePoint[]
  upperHole: ShapePoint[]
}
const standardShape: MeltShape = { outline: melted, lowerHole, upperHole }

/** Sample once per burst. A smooth shared warp keeps the curls and their openings connected. */
export function createMeltShape(random = Math.random): MeltShape {
  const waves = [2, 3, 5].map(frequency => ({
    frequency, phase: random() * Math.PI * 2,
    amplitude: frequency === 2 ? 2.5 + random() * 3 : 1.3 + random() * 2,
  }))
  const stretchX = (random() - .5) * .065
  const stretchY = (random() - .5) * .065
  const warp = (point: ShapePoint): ShapePoint => {
    const dx = point.x - 50, dy = point.y - 50
    const angle = Math.atan2(dy, dx), radius = Math.hypot(dx, dy)
    // Deform the perimeter, leaving plenty of room around the stationary expression.
    const edge = smooth((radius - 34) / 24)
    const offset = waves.reduce((sum, wave) => sum + Math.sin(angle * wave.frequency + wave.phase) * wave.amplitude, 0) * edge
    return {
      x: Math.max(-10, Math.min(114, point.x + Math.cos(angle) * offset + dx * stretchX * edge)),
      y: Math.max(-10, Math.min(112, point.y + Math.sin(angle) * offset + dy * stretchY * edge)),
    }
  }
  return { outline: melted.map(warp), lowerHole: lowerHole.map(warp), upperHole: upperHole.map(warp) }
}

/** Both endpoints use the same ordered points; only the yellow outline changes. */
export function shapePoints(progress: number, impact = 0, shape: MeltShape = standardShape): ShapePoint[] {
  const t = clamp(progress)
  const blend = smooth(t)
  const pressure = t < .18 ? Math.sin(t / .18 * Math.PI) * .035 : 0
  const elastic = Math.sin(blend * Math.PI) * .8
  return sphere.map((start, index) => {
    const end = shape.outline[index]!
    const angle = index / sphere.length * Math.PI * 2
    const ripple = Math.sin(angle * 3 + blend * Math.PI * 2) * elastic
    const point = {
      x: start.x + (end.x - start.x) * blend + (start.x - 50) * pressure + Math.cos(angle) * ripple,
      y: start.y + (end.y - start.y) * blend + (start.y - 50) * pressure * .6 + Math.sin(angle) * ripple,
    }
    // Short uneven paint fingers shoot from the silhouette, then pull back into it.
    const radial = Math.atan2(point.y - 50, point.x - 50)
    const finger = clamp(impact) * (1.3 + Math.pow(Math.max(0, Math.sin(index * 2.4 + .7)), 6) * 8)
    return { x: Math.max(-14, Math.min(116, point.x + Math.cos(radial) * finger)),
      y: Math.max(-14, Math.min(114, point.y + Math.sin(radial) * finger)) }
  })
}

function outline(points: ShapePoint[]): string {
  const n = points.length
  const first = points[0]!
  let path = `M${first.x.toFixed(4)} ${first.y.toFixed(4)}`
  for (let index = 0; index < n; index++) {
    const before = points[(index - 1 + n) % n]!, start = points[index]!
    const end = points[(index + 1) % n]!, after = points[(index + 2) % n]!
    path += `C${(start.x + (end.x - before.x) / 6).toFixed(4)} ${(start.y + (end.y - before.y) / 6).toFixed(4)} ${(end.x - (after.x - start.x) / 6).toFixed(4)} ${(end.y - (after.y - start.y) / 6).toFixed(4)} ${end.x.toFixed(4)} ${end.y.toFixed(4)}`
  }
  return path + 'Z'
}

export function bodyOutline(progress: number, impact = 0, shape: MeltShape = standardShape): string {
  const open = smooth((progress - .4) / .6)
  const hole = (points: ShapePoint[], cx: number, cy: number) => points.map(point => ({x:cx+(point.x-cx)*open,y:cy+(point.y-cy)*open}))
  return outline(shapePoints(progress, impact, shape)) + outline(hole(shape.lowerHole, 94, 76)) + outline(hole(shape.upperHole, 85, 9))
}

export function morphAt(from: number, to: number, elapsed: number, duration: number): number {
  if (duration <= 0) return clamp(to)
  const t = clamp(elapsed / duration)
  const release = to > from ? 1 - Math.pow(1 - t, 4) : smooth(t)
  return clamp(from + (to - from) * release)
}

export function paintImpact(progress: number): number {
  const t = clamp((progress - .015) / .62)
  return Math.pow(Math.sin(t * Math.PI), 1.3)
}

export function motionImpact(progress: number, initial: number, bursting: boolean): number {
  const t = clamp(progress)
  return clamp(initial * (1 - smooth(t)) + (bursting ? paintImpact(t) : 0))
}
