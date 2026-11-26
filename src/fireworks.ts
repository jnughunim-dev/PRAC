export interface Point { x: number; y: number }

export interface Particle extends Point {
  px: number; py: number; vx: number; vy: number
  age: number; life: number; size: number
  gravity: number; drag: number; sparkle: boolean
}

/** A tap still blooms; holding grows smoothly to a maximum at 3 seconds. */
export function chargePower(milliseconds: number): number {
  return .8 + Math.min(1, Math.max(0, milliseconds) / 3000) * 2.2
}

/** Sample by distance, including both ends, so speed does not change chain density. */
export function samplePath(points: Point[], spacing = 48, limit = 45): Point[] {
  if (points.length < 2) return [...points]
  const distances = [0]
  let length = 0
  for (let index = 1; index < points.length; index++) {
    length += Math.hypot(points[index]!.x - points[index - 1]!.x, points[index]!.y - points[index - 1]!.y)
    distances.push(length)
  }
  if (!length) return [points[0]!]
  const count = Math.max(2, Math.min(limit, Math.ceil(length / spacing) + 1))
  const result: Point[] = []
  let segment = 1
  for (let index = 0; index < count; index++) {
    const distance = length * index / (count - 1)
    while (segment < points.length - 1 && distances[segment]! < distance) segment++
    const start = points[segment - 1]!
    const end = points[segment]!
    const span = distances[segment]! - distances[segment - 1]!
    const ratio = span ? (distance - distances[segment - 1]!) / span : 0
    result.push({ x: start.x + (end.x - start.x) * ratio, y: start.y + (end.y - start.y) * ratio })
  }
  return result
}

const random = (min: number, max: number) => min + Math.random() * (max - min)

/** Every burst traces the same upright five-point star using white particles. */
export function createBurst(point: Point, power: number, scale: number, reduced = false): Particle[] {
  const count = Math.round((reduced ? 40 : 110) + power * (reduced ? 12 : 36))
  const speed = (85 + power * 100) * scale * (reduced ? .65 : 1)
  const particles: Particle[] = []
  for (let index = 0; index < count; index++) {
    const edge = index / count * 10
    const vertex = Math.floor(edge)
    const fraction = edge - vertex
    const a = vertex * Math.PI / 5 - Math.PI / 2
    const b = (vertex + 1) * Math.PI / 5 - Math.PI / 2
    const r1 = vertex % 2 ? .43 : 1
    const r2 = vertex % 2 ? 1 : .43
    const vx = (Math.cos(a) * r1 * (1 - fraction) + Math.cos(b) * r2 * fraction) * speed
    const vy = (Math.sin(a) * r1 * (1 - fraction) + Math.sin(b) * r2 * fraction) * speed
    particles.push({
      ...point, px: point.x, py: point.y, vx, vy,
      age: 0, life: random(1.4, 2.5) + power * .24, gravity: 17, drag: .9,
      size: random(.9, 2), sparkle: Math.random() > .55,
    })
  }
  return particles
}
