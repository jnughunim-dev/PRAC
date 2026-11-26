import type { WaterPoint } from './water-touch.ts'
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export function measureMouth(points: WaterPoint[] | undefined, width: number, height: number) {
  if (!points || points.length < 292) return null
  const upper = points[13]!, lower = points[14]!, left = points[61]!, right = points[291]!
  const span = Math.hypot((left.x - right.x) * width, (left.y - right.y) * height)
  return { x: (upper.x + lower.x) / 2, y: (upper.y + lower.y) / 2, width: span / width,
    open: Math.hypot((upper.x - lower.x) * width, (upper.y - lower.y) * height) / Math.max(1, span) }
}

/** Signed distance to every part of the person, including shoulders, arms and gaps between limbs. */
export class PersonSurface {
  width = 0; height = 0; present = false
  private distance = new Float32Array(0)
  private scale = 1; private cropX = 0; private cropY = 0
  private viewWidth = 1
  configure(viewWidth: number, viewHeight: number, videoWidth: number, videoHeight: number) {
    const cover = Math.max(viewWidth / videoWidth, viewHeight / videoHeight)
    this.viewWidth = viewWidth
    this.scale = videoWidth * cover / Math.max(1, this.width)
    this.cropX = (videoWidth * cover - viewWidth) / 2; this.cropY = (videoHeight * cover - viewHeight) / 2
  }
  clear() { this.present = false }
  update(mask: Uint8Array, width: number, height: number) {
    this.width = width; this.height = height
    const length = width * height, outside = new Float32Array(length), inside = new Float32Array(length)
    let count = 0
    for (let i = 0; i < length; i++) { const body = mask[i]! > 0; outside[i] = body ? 0 : 1e4; inside[i] = body ? 1e4 : 0; if (body) count++ }
    this.present = count > 0
    if (!this.present) return
    const transform = (a: Float32Array) => {
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const i = y * width + x
        if (x) a[i] = Math.min(a[i]!, a[i - 1]! + 1)
        if (y) { a[i] = Math.min(a[i]!, a[i - width]! + 1); if (x) a[i] = Math.min(a[i]!, a[i - width - 1]! + Math.SQRT2); if (x + 1 < width) a[i] = Math.min(a[i]!, a[i - width + 1]! + Math.SQRT2) }
      }
      for (let y = height - 1; y >= 0; y--) for (let x = width - 1; x >= 0; x--) {
        const i = y * width + x
        if (x + 1 < width) a[i] = Math.min(a[i]!, a[i + 1]! + 1)
        if (y + 1 < height) { a[i] = Math.min(a[i]!, a[i + width]! + 1); if (x) a[i] = Math.min(a[i]!, a[i + width - 1]! + Math.SQRT2); if (x + 1 < width) a[i] = Math.min(a[i]!, a[i + width + 1]! + Math.SQRT2) }
      }
    }
    transform(outside); transform(inside)
    if (this.distance.length !== length) this.distance = new Float32Array(length)
    for (let i = 0; i < length; i++) this.distance[i] = mask[i] ? -(inside[i]! - .5) : outside[i]! - .5
  }
  private value(x: number, y: number) {
    const xx = clamp(x, 0, this.width - 1), yy = clamp(y, 0, this.height - 1), ix = Math.floor(xx), iy = Math.floor(yy)
    const fx = xx - ix, fy = yy - iy, a = iy * this.width + ix, bx = Math.min(ix + 1, this.width - 1), by = Math.min(iy + 1, this.height - 1)
    return (this.distance[a]! * (1 - fx) + this.distance[iy * this.width + bx]! * fx) * (1 - fy)
      + (this.distance[by * this.width + ix]! * (1 - fx) + this.distance[by * this.width + bx]! * fx) * fy
  }
  sample(x: number, y: number, result: { distance: number; nx: number; ny: number }) {
    if (!this.present) { result.distance = 1e6; result.nx = 0; result.ny = -1; return result }
    const sx = (this.viewWidth - x + this.cropX) / this.scale, sy = (y + this.cropY) / this.scale
    if (sx < 0 || sy < 0 || sx >= this.width || sy >= this.height) { result.distance = 1e6; result.nx = 0; result.ny = -1; return result }
    const gx = -(this.value(sx + 1, sy) - this.value(sx - 1, sy)), gy = this.value(sx, sy + 1) - this.value(sx, sy - 1)
    const length = Math.hypot(gx, gy)
    result.distance = this.value(sx, sy) * this.scale
    result.nx = length > .001 ? gx / length : 0; result.ny = length > .001 ? gy / length : -1
    return result
  }
}

export class FrostField {
  width: number; height: number; density: Float32Array; pixels: Uint8Array; revision = 0; active = false
  private next: Float32Array; private wiped: Float32Array; private accumulator = 0
  constructor(width = 256, height = 144) {
    this.width = Math.round(width); this.height = Math.round(height)
    this.density = new Float32Array(width * height); this.next = new Float32Array(width * height)
    this.wiped = new Float32Array(width * height); this.pixels = new Uint8Array(width * height)
  }
  clear() { this.density.fill(0); this.next.fill(0); this.wiped.fill(0); this.pixels.fill(0); this.active = false; this.revision++ }
  breathe(point: WaterPoint, mouthWidth: number, dt: number, aspect: number) {
    const rx = Math.max(.055, mouthWidth * 1.6), ry = rx * aspect * .72
    const cy = point.y - ry * .35
    const x0 = Math.max(0, Math.floor((point.x - rx * 2.5) * this.width)), x1 = Math.min(this.width - 1, Math.ceil((point.x + rx * 2.5) * this.width))
    const y0 = Math.max(0, Math.floor((cy - ry * 2.5) * this.height)), y1 = Math.min(this.height - 1, Math.ceil((cy + ry * 2.5) * this.height))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const q = ((x / this.width - point.x) / rx) ** 2 + ((y / this.height - cy) / ry) ** 2, i = y * this.width + x
      this.density[i] = Math.min(1, this.density[i]! + Math.exp(-q * 1.6) * dt * 1.9 * (1 - this.wiped[i]!) ** 2)
    }
    this.active = true; this.revision++
  }
  wipe(from: WaterPoint, to: WaterPoint, radius: number, aspect: number) {
    if (!this.active) return
    const ax = from.x * aspect, ay = from.y, bx = to.x * aspect, by = to.y, dx = bx - ax, dy = by - ay, length2 = dx * dx + dy * dy
    const x0 = Math.max(0, Math.floor((Math.min(from.x, to.x) - radius / aspect * 1.3) * this.width)), x1 = Math.min(this.width - 1, Math.ceil((Math.max(from.x, to.x) + radius / aspect * 1.3) * this.width))
    const y0 = Math.max(0, Math.floor((Math.min(from.y, to.y) - radius * 1.3) * this.height)), y1 = Math.min(this.height - 1, Math.ceil((Math.max(from.y, to.y) + radius * 1.3) * this.height))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x / this.width * aspect, py = y / this.height
      const t = length2 ? clamp(((px - ax) * dx + (py - ay) * dy) / length2, 0, 1) : 0
      const distance = Math.hypot(px - ax - t * dx, py - ay - t * dy)
      const amount = clamp((1.25 - distance / radius) * 4, 0, 1), i = y * this.width + x
      this.density[i] *= 1 - amount; this.wiped[i] = Math.max(this.wiped[i]!, amount)
    }
    this.revision++
  }
  step(dt: number) {
    if (!this.active) return
    this.accumulator += Math.min(.08, dt)
    while (this.accumulator >= 1 / 30) {
      const w = this.width, h = this.height
      let max = 0
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, a = this.density[i]!
        const lap = this.density[y * w + Math.max(0, x - 1)]! + this.density[y * w + Math.min(w - 1, x + 1)]! + this.density[Math.max(0, y - 1) * w + x]! + this.density[Math.min(h - 1, y + 1) * w + x]! - 4 * a
        this.next[i] = Math.max(0, (a + lap * .12) * .994)
        this.wiped[i] *= .997; max = Math.max(max, this.next[i]!)
      }
      const old = this.density; this.density = this.next; this.next = old
      this.accumulator -= 1 / 30; this.revision++
      if (max < .001) { this.clear(); break }
    }
    for (let i = 0; i < this.pixels.length; i++) this.pixels[i] = Math.round(clamp(this.density[i]!, 0, 1) * 255)
  }
}
export interface Snowflake { x: number; y: number; vx: number; vy: number; radius: number; phase: number; age: number; contact: boolean; layer: number }
export interface SnowCloud { x: number; y: number; width: number; until: number; pulse: number; cooldown: number; touching: boolean; emission: number }
export class SnowWorld {
  width: number; height: number; time = 0; flakes: Snowflake[] = []; clouds: SnowCloud[] = []
  surface = new PersonSurface()
  random: () => number
  private accumulator = 0
  private buckets = new Map<number, Snowflake[]>()
  private supports = new Set<Snowflake>()
  private normal = { distance: 0, nx: 0, ny: -1 }
  constructor(width: number, height: number, random = Math.random) {
    this.width = width; this.height = height; this.random = random
    for (let i = 0; i < 4; i++) this.clouds.push({ x: 0, y: 0, width: Math.min(150, width * .21), until: 0, pulse: -100, cooldown: 0, touching: false, emission: 0 })
    this.positionClouds()
  }
  private positionClouds() {
    this.clouds.forEach((cloud, i) => {
      cloud.x = this.width * (.14 + i * .24) + Math.sin(this.time * .21 + i * 2) * this.width * .028
      cloud.y = this.height * (.20 + i % 2 * .085) + Math.sin(this.time * .4 + i) * 12
    })
  }
  get falling() { return this.flakes.some(flake => !flake.contact) || this.clouds.some(cloud => cloud.until > this.time) }
  poke(points: WaterPoint[]) {
    for (const cloud of this.clouds) {
      const touching = points.some(point => ((point.x - cloud.x) / (cloud.width * .55)) ** 2 + ((point.y - cloud.y) / (cloud.width * .30)) ** 2 < 1)
      if (touching && !cloud.touching && this.time >= cloud.cooldown) { cloud.until = this.time + 9; cloud.pulse = this.time; cloud.cooldown = this.time + .65 }
      cloud.touching = touching
    }
  }
  reset() { this.flakes.length = 0; this.buckets.clear(); this.supports.clear(); for (const cloud of this.clouds) { cloud.until = 0; cloud.touching = false; cloud.emission = 0; cloud.pulse = -100; cloud.cooldown = 0 } }
  spawn(cloud: SnowCloud) {
    if (this.flakes.length >= 1200) return
    this.flakes.push({ x: cloud.x + (this.random() - .5) * cloud.width * .82, y: cloud.y + cloud.width * .16,
      vx: (this.random() - .5) * 12, vy: 8 + this.random() * 12, radius: 1.2 + this.random() * 2.2, phase: this.random() * Math.PI * 2, age: 0, contact: false, layer: 0 })
  }
  private collide(p: Snowflake, nx: number, ny: number, penetration: number, dt: number) {
    p.x += nx * (penetration + .02); p.y += ny * (penetration + .02)
    const normalSpeed = p.vx * nx + p.vy * ny
    if (normalSpeed < 0) { p.vx -= nx * normalSpeed * 1.06; p.vy -= ny * normalSpeed * 1.06 }
    const tx = -ny, ty = nx, speed = p.vx * tx + p.vy * ty
    const normalForce = Math.max(0, -260 * ny), tangentForce = 260 * nx
    let tangentSpeed = speed
    if (Math.abs(speed) < 4 && Math.abs(tangentForce) < .72 * normalForce) tangentSpeed = 0
    else tangentSpeed = Math.sign(speed) * Math.max(0, Math.abs(speed) - .48 * normalForce * dt)
    p.vx = tx * tangentSpeed; p.vy = ty * tangentSpeed
    p.contact ||= ny < -.16
  }
  step(dt: number) {
    this.accumulator += Math.min(.08, dt)
    while (this.accumulator >= 1 / 120) {
      this.time += 1 / 120; this.positionClouds()
      for (const cloud of this.clouds) if (cloud.until > this.time) {
        cloud.emission += 25 / 120
        while (cloud.emission >= 1) { this.spawn(cloud); cloud.emission-- }
      }
      for (const bucket of this.buckets.values()) bucket.length = 0
      this.supports.clear()
      for (const p of this.flakes) if (p.contact) {
        if (p.layer === 0 && this.surface.sample(p.x, p.y, this.normal).distance > p.radius + .6) continue
        const key = Math.floor(p.y / 12) * 4096 + Math.floor(p.x / 12)
        let bucket = this.buckets.get(key); if (!bucket) { bucket = []; this.buckets.set(key, bucket) }
        bucket.push(p)
        this.supports.add(p)
      }
      for (const p of this.flakes) {
        const step = 1 / 120
        p.age += step; p.contact = false
        p.vx += (Math.sin(this.time * 1.5 + p.phase) * 12 - p.vx * .8) * step
        p.vy += (260 - p.vy * 5) * step
        p.x += p.vx * step; p.y += p.vy * step
        for (let attempt = 0; attempt < 3; attempt++) {
          const normal = this.surface.sample(p.x, p.y, this.normal)
          if (normal.distance >= p.radius) {
            if (normal.distance < p.radius + .08 && normal.ny < -.16 && Math.abs(p.vy) < 4) p.contact = true
            break
          }
          this.collide(p, normal.nx, normal.ny, p.radius - normal.distance, step)
          p.layer = 0
        }
        const cx = Math.floor(p.x / 12), cy = Math.floor(p.y / 12)
        for (let yy = cy - 1; yy <= cy + 1; yy++) for (let xx = cx - 1; xx <= cx + 1; xx++) {
          const bucket = this.buckets.get(yy * 4096 + xx)
          if (!bucket) continue
          for (const other of bucket) {
            if (other === p || !this.supports.has(other) || other.y < p.y - .1) continue
            const dx = p.x - other.x, dy = p.y - other.y, length = Math.hypot(dx, dy), radius = p.radius + other.radius
            if (length < radius) { this.collide(p, length > .01 ? dx / length : 0, length > .01 ? dy / length : -1, radius - length, step); p.layer = other.layer + 1 }
            else if (length < radius + .08 && dy < -.1 && Math.abs(p.vy) < 4) { p.contact = true; p.layer = other.layer + 1 }
          }
        }
        // Resolve the body again after snow-to-snow contacts so a pile never pushes through skin.
        const final = this.surface.sample(p.x, p.y, this.normal)
        if (final.distance < p.radius) this.collide(p, final.nx, final.ny, p.radius - final.distance, step)
        if (p.contact && !this.supports.has(p)) {
          const key = Math.floor(p.y / 12) * 4096 + Math.floor(p.x / 12)
          let bucket = this.buckets.get(key); if (!bucket) { bucket = []; this.buckets.set(key, bucket) }
          bucket.push(p); this.supports.add(p)
        }
        if (p.y > this.height + 12 || p.x < -40 || p.x > this.width + 40 || p.age > 90) p.age = 1000
      }
      let write = 0
      for (const p of this.flakes) if (p.age < 1000) this.flakes[write++] = p
      this.flakes.length = write; this.accumulator -= 1 / 120
    }
  }
}
