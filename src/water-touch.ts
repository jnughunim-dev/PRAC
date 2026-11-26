export interface WaterPoint { x: number; y: number }
export interface FingerTip extends WaterPoint { id: string; previous: WaterPoint; fresh: boolean }
export const FINGERTIP_INDICES = [4, 8, 12, 16, 20] as const

/** Same object-fit: cover geometry as the shader; input/output coordinates have a top-left origin. */
export function cameraPointToScreen(point: WaterPoint, videoWidth: number, videoHeight: number, width: number, height: number, mirror = true): WaterPoint {
  const scale = Math.max(width / Math.max(1, videoWidth), height / Math.max(1, videoHeight))
  const x = (point.x * videoWidth * scale - (videoWidth * scale - width) / 2) / Math.max(1, width)
  return { x: mirror ? 1 - x : x, y: (point.y * videoHeight * scale - (videoHeight * scale - height) / 2) / Math.max(1, height) }
}

/** Keep fingers attached to the same hand even when MediaPipe changes its result-array ordering. */
export class FingerTracker {
  private nextId = 0
  private previous: { id: number; palm: WaterPoint; tips: Map<number, WaterPoint> }[] = []
  private time = -Infinity
  reset() { this.previous = []; this.time = -Infinity }
  update(landmarks: WaterPoint[][], timestamp: number): FingerTip[] {
    const hands = landmarks.slice(0, 2).filter(hand => hand.length >= 21 && hand.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)))
    const palms = hands.map(hand => ({ x: (hand[0]!.x + hand[9]!.x) / 2, y: (hand[0]!.y + hand[9]!.y) / 2 }))
    const old = timestamp - this.time < 220 ? this.previous : []
    const candidates = palms.flatMap((palm, i) => old.map((previous, j) => ({ i, j, distance: Math.hypot(palm.x - previous.palm.x, palm.y - previous.palm.y) })))
      .sort((a, b) => a.distance - b.distance)
    const matches = new Map<number, number>(), used = new Set<number>()
    for (const candidate of candidates) if (candidate.distance < .28 && !matches.has(candidate.i) && !used.has(candidate.j)) {
      matches.set(candidate.i, candidate.j); used.add(candidate.j)
    }
    const fingers: FingerTip[] = []
    this.previous = hands.map((hand, i) => {
      const match = matches.get(i), previous = match === undefined ? undefined : old[match]
      const id = previous?.id ?? this.nextId++, tips = new Map<number, WaterPoint>()
      for (const index of FINGERTIP_INDICES) {
        const p = hand[index]!, prior = previous?.tips.get(index)
        const continuous = prior && Math.hypot(p.x - prior.x, p.y - prior.y) < .30
        const point = continuous ? { x: prior.x * .16 + p.x * .84, y: prior.y * .16 + p.y * .84 } : { x: p.x, y: p.y }
        tips.set(index, point)
        fingers.push({ ...point, id: `${id}:${index}`, previous: continuous ? prior : point, fresh: !continuous })
      }
      return { id, palm: palms[i]!, tips }
    })
    this.time = timestamp
    return fingers
  }
}

/** Damped 2D wave equation. Square simulation cells keep ripples circular at every screen aspect ratio. */
export class WaterField {
  width: number
  height: number
  current: Float32Array
  private previous: Float32Array
  private next: Float32Array
  private damping: Float32Array
  private accumulator = 0
  revision = 0
  private minX = Infinity
  private minY = Infinity
  private maxX = -Infinity
  private maxY = -Infinity
  get isPristine() { return this.minX > this.maxX }
  constructor(width: number, height: number) {
    this.width = Math.max(8, Math.round(width)); this.height = Math.max(8, Math.round(height))
    const length = this.width * this.height
    this.current = new Float32Array(length); this.previous = new Float32Array(length); this.next = new Float32Array(length)
    this.damping = new Float32Array(length)
    for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) {
      const edge = Math.min(x, y, this.width - 1 - x, this.height - 1 - y)
      this.damping[y * this.width + x] = .995 - Math.max(0, 1 - edge / 12) * .08
    }
  }
  clear() {
    this.current.fill(0); this.previous.fill(0); this.next.fill(0); this.accumulator = 0
    this.minX = this.minY = Infinity; this.maxX = this.maxY = -Infinity
    this.revision++
  }
  stroke(from: WaterPoint, to: WaterPoint, strength: number, radius = 2.1) {
    if (![from.x, from.y, to.x, to.y, strength].every(Number.isFinite) || strength <= 0) return
    const ax = from.x * (this.width - 1), ay = from.y * (this.height - 1)
    const bx = to.x * (this.width - 1), by = to.y * (this.height - 1), dx = bx - ax, dy = by - ay
    const length2 = dx * dx + dy * dy, padding = radius * 3.4
    const x0 = Math.max(1, Math.floor(Math.min(ax, bx) - padding)), x1 = Math.min(this.width - 2, Math.ceil(Math.max(ax, bx) + padding))
    const y0 = Math.max(1, Math.floor(Math.min(ay, by) - padding)), y1 = Math.min(this.height - 2, Math.ceil(Math.max(ay, by) + padding))
    if (x0 > x1 || y0 > y1) return
    this.minX = Math.min(this.minX, x0); this.maxX = Math.max(this.maxX, x1)
    this.minY = Math.min(this.minY, y0); this.maxY = Math.max(this.maxY, y1)
    const amount = Math.min(1.8, strength) / Math.max(1, Math.sqrt(length2) / (radius * 1.5))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const t = length2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length2)) : 0
      const distance2 = (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2
      // A hollow pushes water outward. Its raised rim becomes a travelling wake.
      const q = distance2 / (radius * radius)
      const impulse = amount * (Math.exp(-q * .38) * .32 - Math.exp(-q * 1.7))
      const index = y * this.width + x
      this.current[index] = Math.max(-5, Math.min(5, this.current[index]! + impulse))
      this.previous[index] = Math.max(-5, Math.min(5, this.previous[index]! - impulse * .16))
    }
    this.revision++
  }
  step(dt: number) {
    this.accumulator += Math.min(.08, Math.max(0, dt))
    const w = this.width, h = this.height
    while (this.accumulator >= 1 / 90) {
      // A wave travels at most one cell per step. Outside this growing region all
      // three buffers are exactly zero, so skipping them preserves every result bit.
      if (this.minX <= this.maxX) {
        const x0 = this.minX = Math.max(1, this.minX - 1), x1 = this.maxX = Math.min(w - 2, this.maxX + 1)
        const y0 = this.minY = Math.max(1, this.minY - 1), y1 = this.maxY = Math.min(h - 2, this.maxY + 1)
        const current = this.current, previous = this.previous, next = this.next, damping = this.damping
        for (let y = y0; y <= y1; y++) for (let i = y * w + x0, end = y * w + x1; i <= end; i++) {
          const value = current[i]!
          const laplacian = current[i - 1]! + current[i + 1]! + current[i - w]! + current[i + w]! - 4 * value
          next[i] = (2 * value - previous[i]! + laplacian * .46) * damping[i]!
        }
        this.previous = current; this.current = next; this.next = previous
        this.revision++
      }
      this.accumulator -= 1 / 90
    }
  }
}
