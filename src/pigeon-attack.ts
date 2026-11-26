export interface CameraPoint { x: number; y: number }
export interface PigeonHead { x: number; y: number; width: number; height: number; chin: number }
const finite = (p: CameraPoint | undefined): p is CameraPoint => !!p && Number.isFinite(p.x) && Number.isFinite(p.y)

/** Camera coordinates stay unmirrored here; the compositor mirrors the whole subject. */
export function measurePigeonHead(points: CameraPoint[] | undefined): PigeonHead | null {
  if (!points) return null
  const top = points[10], chin = points[152], left = points[234], right = points[454]
  if (![top, chin, left, right].every(finite)) return null
  const width = Math.abs(right!.x - left!.x), height = chin!.y - top!.y
  if (width < .025 || height < .025) return null
  return { x: (left!.x + right!.x) / 2, y: Math.max(0, top!.y - height * .16), width, height, chin: chin!.y }
}

/** Compare only foreground pixels; remove global exposure changes before scoring motion. */
export function foregroundMotion(current: Uint8ClampedArray, previous: Uint8ClampedArray | null, mask: Uint8Array, previousMask: Uint8Array | null) {
  if (!previous || !previousMask || current.length !== previous.length) return 0
  let sum = 0, count = 0, changed = 0, union = 0
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]! > 160 || previousMask[i]! > 160) { union++; if ((mask[i]! > 160) !== (previousMask[i]! > 160)) changed++ }
    if (mask[i]! < 180 || previousMask[i]! < 180) continue
    const k = i * 4
    sum += (current[k]! - previous[k]! + current[k + 1]! - previous[k + 1]! + current[k + 2]! - previous[k + 2]!) / 3
    count++
  }
  if (count < 12) return union ? changed / union * .5 : 0
  const exposure = sum / count
  let difference = 0
  for (let i = 0; i < mask.length; i++) if (mask[i]! >= 180 && previousMask[i]! >= 180) {
    const k = i * 4
    difference += Math.abs((current[k]! - previous[k]! + current[k + 1]! - previous[k + 1]! + current[k + 2]! - previous[k + 2]!) / 3 - exposure)
  }
  return difference / count / 255 + (union ? changed / union * .5 : 0)
}

/** Match by position, rather than result order, so swapping hands cannot cause a false scare. */
export class RaisedHandMotion {
  private previous: { points: CameraPoint[]; timestamp: number }[] = []
  reset() { this.previous = [] }
  update(hands: CameraPoint[][], head: PigeonHead | null, timestamp: number) {
    const valid = hands.filter(hand => [0, 5, 8, 9, 12, 17].every(index => finite(hand[index])))
    const used = new Set<number>()
    let waving = false
    for (const hand of valid) {
      let match = -1, distance = .22
      this.previous.forEach((old, index) => {
        if (used.has(index)) return
        const d = Math.hypot(hand[0]!.x - old.points[0]!.x, hand[0]!.y - old.points[0]!.y)
        if (d < distance) { distance = d; match = index }
      })
      if (match < 0) continue
      used.add(match)
      const old = this.previous[match]!, dt = (timestamp - old.timestamp) / 1000
      if (!head || dt <= 0 || dt > .35) continue
      const raised = Math.min(hand[0]!.y, hand[8]!.y, hand[12]!.y) < head.chin + head.height * .65
      const travel = Math.max(...[0, 5, 8, 9, 12, 17].map(i => Math.hypot(hand[i]!.x - old.points[i]!.x, hand[i]!.y - old.points[i]!.y)))
      if (raised && travel > .012 && travel / dt > .12 && travel < .28) waving = true
    }
    this.previous = valid.map(points => ({ points, timestamp }))
    return waving
  }
}

export interface PerchedPigeon { id: number; born: number }
export interface FlyingPigeon extends PerchedPigeon { level: number; departure: number; direction: number }
export const PIGEON_INTERVAL_SECONDS = 3
export class PigeonFlock {
  time = 0
  stillFor = 0
  birds: PerchedPigeon[] = []
  flying: FlyingPigeon[] = []
  chickens: ChickenWorld | null = null
  stormAt = -Infinity
  feeding = false
  private serial = 0
  private lastObservation = -Infinity
  private lastPresent = 0
  private present = false
  private movingUntil = 0
  private quietUntil = 0
  get tracking() { return this.present && this.time - this.lastObservation < .65 }
  get interval() { return this.feeding ? .3 : PIGEON_INTERVAL_SECONDS }
  get progress() { return this.birds.length === 10 ? 1 : Math.min(1, this.stillFor / this.interval) }
  get canStrike() { return this.tracking && this.birds.length === 10 && this.time - this.birds[9]!.born >= 1.3 }
  get transforming() { return this.chickens !== null && this.time - this.stormAt < 3.5 }
  get stackSize() {
    let count = this.transforming ? 10 : this.birds.length
    for (const bird of this.flying) count = Math.max(count, bird.level + 1)
    return count
  }
  feed() {
    if (this.birds.length >= 10) return
    this.feeding = true; this.stillFor = 0; this.movingUntil = this.time
  }
  strike(width: number, height: number, bounds: PersonBounds) {
    if (!this.canStrike) return false
    this.chickens ??= new ChickenWorld(width, height, bounds)
    this.chickens.resize(width, height, bounds)
    const poses = pigeonStack(width, height, 10).map(pose => ({ ...pose, x: pose.x + bounds.centerX - width / 2 }))
    this.chickens.launch(poses)
    this.birds = []; this.stillFor = 0; this.stormAt = this.time; this.quietUntil = this.time
    return true
  }
  observe(present: boolean, moving: boolean, wave: boolean) {
    this.lastObservation = this.time; this.present = present
    if (present) this.lastPresent = this.time
    if (!present || moving && !this.feeding) { this.stillFor = 0; this.movingUntil = this.time + .28 }
    if (present && wave) this.scatter()
  }
  scatter() {
    this.feeding = false
    if (!this.birds.length) return
    this.flying.push(...this.birds.map((bird, level) => ({ ...bird, level, departure: this.time + level * .035, direction: bird.id % 2 ? -1 : 1 })))
    this.birds = []; this.stillFor = 0; this.quietUntil = this.time + 2.4
  }
  reset() { this.birds = []; this.flying = []; this.chickens = null; this.feeding = false; this.stormAt = -Infinity; this.stillFor = 0; this.quietUntil = this.time; this.lastObservation = -Infinity; this.lastPresent = this.time; this.present = false; this.movingUntil = this.time }
  pause() { this.stillFor = 0; this.lastObservation = -Infinity; this.lastPresent = this.time; this.present = false }
  step(dt: number) {
    if (!Number.isFinite(dt) || dt <= 0) return
    const elapsed = Math.min(.1, dt)
    this.time += elapsed
    const hadChickens = this.chickens !== null
    this.chickens?.step(elapsed)
    if (this.chickens?.finished) this.chickens = null
    this.flying = this.flying.filter(bird => this.time - bird.departure < 2.4)
    if (!this.tracking) {
      this.stillFor = 0
      if (this.birds.length && this.time - this.lastPresent > 1.5) this.scatter()
      return
    }
    // Start a fresh three-second wait only after every drumstick has left the view.
    if (hadChickens) { this.stillFor = 0; return }
    if (this.time < this.movingUntil || this.time < this.quietUntil || this.birds.length >= 10) return
    this.stillFor += elapsed
    if (this.stillFor >= this.interval - 1e-8) {
      const remainder = this.feeding ? Math.max(0, this.stillFor - this.interval) : 0
      this.birds.push({ id: this.serial++, born: this.time }); this.stillFor = remainder
      if (this.birds.length === 10) { this.feeding = false; this.stillFor = 0 }
    }
  }
}

/** Return to the person during takeoff, while the tall scene still exists. */
export class PigeonReturnScroll {
  private from: number | null = null
  private elapsed = 0
  start(scrollTop: number) { this.from = scrollTop; this.elapsed = 0 }
  reset() { this.from = null; this.elapsed = 0 }
  step(dt: number, extension: number) {
    if (this.from === null) return null
    this.elapsed += Math.max(0, dt)
    const progress = Math.min(1, this.elapsed / .42)
    // The maximum scroll offset is the person view, not the top of the tower.
    const position = this.from + (Math.max(0, extension) - this.from) * (1 - (1 - progress) ** 3)
    if (progress === 1) this.from = null
    return position
  }
}

/** The stack grows upward at a fixed size. Extra space is scrollable, never scaled to fit. */
export function pigeonLayout(width: number, height: number, count: number) {
  const birdWidth = width < 700 ? Math.min(width * .235, height * .20) : Math.min(width * .135, height * .24)
  const birdHeight = birdWidth
  const spacing = birdHeight * .85
  const headY = height * .68
  const poses = pigeonStack(width, height, count)
  const top = count ? Math.min(...poses.map(pose => pose.y - pose.size * (.94 * Math.cos(pose.angle) + .5 * Math.abs(Math.sin(pose.angle))))) : headY
  const extension = count ? Math.max(0, height * .09 - top) : 0
  return { birdWidth, birdHeight, spacing, headY, extension, worldHeight: height + extension }
}

export interface PigeonPose { x: number; y: number; size: number; angle: number; facing: number }
export function pigeonIntroPose(width: number, height: number) {
  const size = width < 700 ? Math.min(width * .235, height * .20) : Math.min(width * .135, height * .24)
  const titleSize = width < 700 ? width * .194 : Math.min(width * .143, height * .256)
  const titleBottom = height * .04 + titleSize * 1.645
  return { size, y: Math.min(height * .78, Math.max(height * (width < 700 ? .60 : .70), titleBottom + size * .90 + height * .015)) }
}

export class PigeonTakeoff {
  time = 0
  get done() { return this.time >= 1.1 }
  step(dt: number) { this.time += Math.max(0, Math.min(.1, dt)) }
  pose(width: number, height: number) {
    const intro = pigeonIntroPose(width, height), t = Math.min(1, this.time / 1.1)
    return { size: intro.size, x: width * .5 - (width * .8 + intro.size * 2) * t * t,
      y: intro.y - height * .70 * t * t, fold: Math.min(1, this.time / .12), phase: this.time * 28, angle: -t * .18 }
  }
}

export interface FeedGrain { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; angle: number; spin: number }
export class FeedBurst {
  grains: FeedGrain[] = []
  scatter(random: () => number = Math.random, point?: CameraPoint) {
    for (let i = 0; i < 22; i++) this.grains.push({
      x: point ? point.x + (random() - .5) * .08 : .18 + random() * .64,
      y: point ? point.y + (random() - .5) * .05 : .30 + random() * .24,
      vx: (random() - .5) * .45, vy: -.10 - random() * .18,
      age: 0, life: .72 + random() * .25, size: .004 + random() * .0035,
      angle: random() * Math.PI * 2, spin: (random() - .5) * 8,
    })
    if (this.grains.length > 66) this.grains.splice(0, this.grains.length - 66)
  }
  reset() { this.grains.length = 0 }
  step(dt: number) {
    let write = 0
    for (const p of this.grains) {
      p.age += dt
      if (p.age >= p.life) continue
      p.vy += .75 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.angle += p.spin * dt
      this.grains[write++] = p
    }
    this.grains.length = write
  }
}

export class PigeonLayoutCache {
  private width = -1; private height = -1; private count = -1
  private value: { layout: ReturnType<typeof pigeonLayout>; poses: PigeonPose[] } | null = null
  get(width: number, height: number, count: number) {
    if (!this.value || width !== this.width || height !== this.height || count !== this.count) {
      this.width = width; this.height = height; this.count = count
      this.value = { layout: pigeonLayout(width, height, count), poses: pigeonStack(width, height, count) }
    }
    return this.value
  }
}
/** Each pair of feet rests on the previous bird's crown, with a balanced, varied pose. */
export function pigeonStack(width: number, height: number, count: number): PigeonPose[] {
  const base = width < 700 ? Math.min(width * .235, height * .20) : Math.min(width * .135, height * .24)
  const poses: PigeonPose[] = []
  const scales = [1, .965, 1.025, .985, 1.01], directions = [1, -1, -1, 1, 1]
  for (let level = 0; level < count; level++) {
    const previous = poses[level - 1]
    const size = base * scales[level % scales.length]!, angle = Math.sin(level * 2.17) * .032
    let x = width * .5, y = height * .68
    if (previous) {
      const crownX = -previous.facing * previous.size * .10, crownY = -previous.size * .85
      x = previous.x + crownX * Math.cos(previous.angle) - crownY * Math.sin(previous.angle)
      y = previous.y + crownX * Math.sin(previous.angle) + crownY * Math.cos(previous.angle)
    }
    poses.push({ x, y, size, angle, facing: directions[level % directions.length]! })
  }
  return poses
}

export interface PersonBounds { left: number; right: number; top: number; centerX: number }
export interface ChickenPiece {
  id: number; x: number; y: number; vx: number; vy: number; angle: number; spin: number
  radius: number; size: number; side: number; targetX: number; release: number; source: PigeonPose
}
/** Small fixed-step rigid discs approximate the drumsticks, including stable layered piles. */
export class ChickenWorld {
  pieces: ChickenPiece[] = []
  time = 0
  width: number
  height: number
  bounds: PersonBounds
  private accumulator = 0
  private serial = 0
  private dropAt = Infinity
  get dropping() { return this.time >= this.dropAt - 1e-8 }
  get finished() { return this.pieces.length === 0 && Number.isFinite(this.dropAt) }
  constructor(width: number, height: number, bounds: PersonBounds) { this.width = width; this.height = height; this.bounds = bounds }
  resize(width: number, height: number, bounds: PersonBounds) {
    if (width !== this.width || height !== this.height) {
      const sx = width / this.width, sy = height / this.height, scale = Math.min(sx, sy)
      for (const p of this.pieces) {
        p.x *= sx; p.y *= sy; p.vx *= sx; p.vy *= sy; p.targetX *= sx; p.radius *= scale; p.size *= scale
        p.source = { ...p.source, x: p.source.x * sx, y: p.source.y * sy, size: p.source.size * scale }
      }
      this.width = width; this.height = height
    }
    this.bounds = bounds
  }
  launch(poses: PigeonPose[]) {
    this.dropAt = this.time + 3
    for (let level = 0; level < poses.length; level++) {
      const source = poses[level]!, side = level % 2 ? 1 : -1
      const radius = Math.min(source.size * .235, this.width * .055), size = radius / .32 * 1.15
      const edge = side < 0 ? this.bounds.left - radius * 1.5 : this.bounds.right + radius * 1.5
      const targetX = Math.max(radius * 1.3, Math.min(this.width - radius * 1.3, edge + side * (level % 3) * radius * .75))
      this.pieces.push({ id: this.serial++, x: source.x, y: source.y - radius * .25, vx: (targetX - source.x) / .32, vy: -65 - level % 3 * 24,
        angle: source.angle, spin: side * (2.6 + level % 3), radius, size, side, targetX, release: this.time + level * .035, source: { ...source } })
    }
    if (this.pieces.length > 40) this.pieces.splice(0, this.pieces.length - 40)
  }
  step(dt: number) {
    this.accumulator += Math.min(.1, Math.max(0, dt))
    const step = 1 / 120, floor = this.height * .955, gravity = this.height * 1.8
    while (this.accumulator >= step) {
      this.time += step
      const active = this.pieces.filter(p => this.time >= p.release)
      if (this.dropping) {
        // Open the floor and release all contacts, so the existing pile falls
        // through the lower edge rather than fading out or disappearing in place.
        for (const p of active) {
          if (this.time - step < this.dropAt - 1e-8) {
            p.vy = Math.max(130 + p.id % 4 * 25, p.vy)
            p.spin = p.side * (1.8 + p.id % 3 * .4)
          }
          p.vy += gravity * step; p.x += p.vx * step; p.y += p.vy * step; p.angle += p.spin * step
        }
        // The rotated sprite's entire bounding square must be below the viewport.
        this.pieces = this.pieces.filter(p => p.y - p.size * Math.SQRT1_2 <= this.height + 4)
        this.accumulator -= step
        continue
      }
      for (const p of active) {
        const age = this.time - p.release
        if (age < .65) p.vx += ((p.targetX - p.x) * 8 - p.vx * 3) * step
        p.vy += gravity * step; p.vx *= Math.exp(-.55 * step)
        p.x += p.vx * step; p.y += p.vy * step; p.angle += p.spin * step
      }
      const constrain = (p: ChickenPiece) => {
        if (p.x < p.radius) { p.x = p.radius; p.vx = Math.abs(p.vx) * .25 }
        if (p.x > this.width - p.radius) { p.x = this.width - p.radius; p.vx = -Math.abs(p.vx) * .25 }
        if (p.y > floor - p.radius) {
          p.y = floor - p.radius
          if (p.vy > 0) p.vy = p.vy > 35 ? -p.vy * .18 : 0
          p.vx *= .78; p.spin *= .80
        }
        if (p.y > this.bounds.top + p.radius && p.x > this.bounds.left - p.radius && p.x < this.bounds.right + p.radius) {
          p.x = p.side < 0 ? this.bounds.left - p.radius : this.bounds.right + p.radius
          p.vx = p.side * Math.max(20, Math.abs(p.vx) * .3)
        }
      }
      for (let pass = 0; pass < 5; pass++) {
        for (const p of active) constrain(p)
        for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) {
          const a = active[i]!, b = active[j]!, dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy), contact = a.radius + b.radius
          if (distance >= contact) continue
          const nx = distance > .001 ? dx / distance : 0, ny = distance > .001 ? dy / distance : -1
          const correction = (contact - distance) * .5
          a.x -= nx * correction; a.y -= ny * correction; b.x += nx * correction; b.y += ny * correction
          const impact = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
          if (impact < 0) { const impulse = -impact * .53; a.vx -= nx * impulse; a.vy -= ny * impulse; b.vx += nx * impulse; b.vy += ny * impulse }
          a.vx *= .94; b.vx *= .94; a.spin *= .93; b.spin *= .93
        }
      }
      for (const p of active) constrain(p)
      this.accumulator -= step
    }
  }
}
