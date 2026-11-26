import perchedUrl from './assets/pigeon-perched.png'
import flyingUrl from './assets/pigeon-flying.png'
import chickenUrl from './assets/pigeon-chicken.png'
import { pigeonIntroPose, PigeonLayoutCache, type FeedBurst, type PigeonTakeoff, type PersonBounds, type PigeonFlock, type PigeonHead } from './pigeon-attack.ts'
import { updatePersonMask } from './person-mask.ts'

export class PigeonRenderer {
  readonly perched = new Image()
  readonly flying = new Image()
  readonly chicken = new Image()
  readonly portrait = document.createElement('canvas')
  private portraitContext = this.portrait.getContext('2d')!
  private maskCanvas = document.createElement('canvas')
  private maskContext = this.maskCanvas.getContext('2d')!
  private head: PigeonHead | null = null
  private smoothHead: PigeonHead | null = null
  private wingFrames: HTMLCanvasElement[] = []
  private bodyBounds = { left: .3, right: .7 }
  private introFlutter = 0
  private maskPixels: ImageData | null = null
  private layoutCache = new PigeonLayoutCache()
  private grain = this.makeGrain()
  ready: Promise<unknown>
  constructor() {
    this.perched.src = perchedUrl; this.flying.src = flyingUrl; this.chicken.src = chickenUrl
    this.ready = Promise.all([this.perched.decode(), this.flying.decode(), this.chicken.decode()]).then(() => this.prepareWingbeats())
  }
  private prepareWingbeats() {
    // Cache a complete wingbeat once. Only the outer wings deform; the head,
    // chest and feet keep their shape instead of stretching with the wings.
    const width = 576, height = Math.round(width * this.flying.naturalHeight / this.flying.naturalWidth)
    const xs = [0, .2, .34, .48, .62, .8, 1], ys = [0, .25, .5, .75, 1]
    for (let frame = 0; frame < 16; frame++) {
      const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height
      const ctx = canvas.getContext('2d')!, stroke = (1 - Math.cos(frame / 16 * Math.PI * 2)) / 2
      const point = (x: number, y: number) => {
        const wing = Math.min(1, Math.max(0, (Math.abs(x - .48) - .15) / .28)) * Math.min(1, Math.max(0, (.78 - y) / .28))
        return { sx: x * width, sy: y * height, x: (.48 + (x - .48) * (1 - .23 * stroke * wing)) * width, y: (y + .50 * stroke * wing) * height }
      }
      const triangle = (a: ReturnType<typeof point>, b: ReturnType<typeof point>, c: ReturnType<typeof point>) => {
        const sx1 = b.sx - a.sx, sy1 = b.sy - a.sy, sx2 = c.sx - a.sx, sy2 = c.sy - a.sy
        const dx1 = b.x - a.x, dy1 = b.y - a.y, dx2 = c.x - a.x, dy2 = c.y - a.y, det = sx1 * sy2 - sx2 * sy1
        const aa = (dx1 * sy2 - dx2 * sy1) / det, bb = (dy1 * sy2 - dy2 * sy1) / det
        const cc = (sx1 * dx2 - sx2 * dx1) / det, dd = (sx1 * dy2 - sx2 * dy1) / det
        ctx.save(); ctx.beginPath()
        // A subpixel overlap avoids seams at the shared triangle edges.
        const centerX = (a.x + b.x + c.x) / 3, centerY = (a.y + b.y + c.y) / 3
        for (const [index, p] of [a, b, c].entries()) {
          const x = p.x + Math.sign(p.x - centerX) * .2, y = p.y + Math.sign(p.y - centerY) * .2
          if (index) ctx.lineTo(x, y); else ctx.moveTo(x, y)
        }
        ctx.closePath(); ctx.clip()
        ctx.transform(aa, bb, cc, dd, a.x - aa * a.sx - cc * a.sy, a.y - bb * a.sx - dd * a.sy)
        ctx.drawImage(this.flying, 0, 0, width, height); ctx.restore()
      }
      for (let y = 0; y < ys.length - 1; y++) for (let x = 0; x < xs.length - 1; x++) {
        const a = point(xs[x]!, ys[y]!), b = point(xs[x + 1]!, ys[y]!), c = point(xs[x + 1]!, ys[y + 1]!), d = point(xs[x]!, ys[y + 1]!)
        triangle(a, b, c); triangle(a, c, d)
      }
      // Keep the photographed body in front of the moving wings at the shoulder.
      const body = [[.32, .27], [.43, .28], [.47, .37], [.49, .43], [.54, .51], [.56, .63], [.57, .69], [.76, .86], [.72, 1], [.54, 1], [.46, .88], [.36, .85], [.29, .87], [.27, .80], [.25, .72], [.24, .59], [.23, .47], [.25, .37]]
      ctx.save(); ctx.beginPath()
      body.forEach(([x, y], index) => { if (index) ctx.lineTo(x! * width, y! * height); else ctx.moveTo(x! * width, y! * height) })
      ctx.closePath(); ctx.clip(); ctx.drawImage(this.flying, 0, 0, width, height); ctx.restore()
      this.wingFrames.push(canvas)
    }
  }
  setFrame(bitmap: ImageBitmap, mask: Uint8Array, maskWidth: number, maskHeight: number, head: PigeonHead | null) {
    try {
      if (this.portrait.width !== bitmap.width || this.portrait.height !== bitmap.height) {
        this.portrait.width = bitmap.width; this.portrait.height = bitmap.height
      }
      if (this.maskCanvas.width !== maskWidth || this.maskCanvas.height !== maskHeight) {
        this.maskCanvas.width = maskWidth; this.maskCanvas.height = maskHeight
      }
      if (!this.maskPixels || this.maskPixels.width !== maskWidth || this.maskPixels.height !== maskHeight) {
        this.maskPixels = this.maskContext.createImageData(maskWidth, maskHeight)
        this.maskPixels.data.fill(255)
      }
      const pixels = this.maskPixels
      const { left, right } = updatePersonMask(pixels.data, mask, maskWidth, maskHeight, head?.chin ?? .4)
      if (right > left) this.bodyBounds = { left, right }
      this.maskContext.putImageData(pixels, 0, 0)
      const ctx = this.portraitContext
      ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, this.portrait.width, this.portrait.height)
      ctx.drawImage(bitmap, 0, 0)
      ctx.globalCompositeOperation = 'destination-in'; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(this.maskCanvas, 0, 0, this.portrait.width, this.portrait.height)
      ctx.globalCompositeOperation = 'source-over'
      this.head = head
      if (head && !this.smoothHead) this.smoothHead = { ...head }
    } finally { bitmap.close() }
  }
  clear() {
    this.head = this.smoothHead = null
    this.introFlutter = 0
    this.portraitContext.clearRect(0, 0, this.portrait.width, this.portrait.height)
  }
  personBounds(width: number, height: number): PersonBounds {
    const head = this.smoothHead ?? this.head, top = height * .68
    if (!head) return { left: width * .38, right: width * .62, top, centerX: width * .5 }
    const target = Math.min(width * (width < 700 ? .18 : .10), height * .16)
    const scale = target / head.width, centerX = width * .5 + (.5 - head.x) * width * .28
    return { left: Math.max(width * .12, centerX - (this.bodyBounds.right - head.x) * scale),
      right: Math.min(width * .88, centerX - (this.bodyBounds.left - head.x) * scale), top, centerX }
  }
  private paintPerched(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, angle: number, squash = 1, facing = 1) {
    if (!this.perched.complete || !this.perched.naturalWidth) return
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.scale(facing, squash)
    ctx.drawImage(this.perched, -size * .5, -size * .94, size, size); ctx.restore()
  }
  private paintFlying(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, direction: number, angle: number, phase: number) {
    if (!this.wingFrames.length) return
    const cycle = ((phase / (Math.PI * 2)) % 1 + 1) % 1, frame = this.wingFrames[Math.floor(cycle * this.wingFrames.length)]!
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.scale(direction < 0 ? 1 : -1, 1)
    const w = size * 1.95, h = w * frame.height / frame.width
    ctx.drawImage(frame, -w * .48, -h * .82, w, h); ctx.restore()
  }
  drawIntro(ctx: CanvasRenderingContext2D, width: number, height: number, hovered: boolean, time: number, dt: number) {
    const { size, y } = pigeonIntroPose(width, height)
    this.introFlutter += ((hovered ? 1 : 0) - this.introFlutter) * (1 - Math.exp(-dt * 18))
    ctx.save(); ctx.globalAlpha = 1 - this.introFlutter
    this.paintPerched(ctx, width * .5, y, size, Math.sin(time * 1.3) * .008); ctx.restore()
    if (this.introFlutter > .005) {
      ctx.save(); ctx.globalAlpha = this.introFlutter
      this.paintFlying(ctx, width * .5, y - Math.sin(time * 12) * size * .012, size, -1, 0, time * 27)
      ctx.restore()
    }
  }
  private makeGrain() {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 48
    const ctx = canvas.getContext('2d')!, light = ctx.createRadialGradient(17, 14, 1, 24, 24, 21)
    light.addColorStop(0, '#fff1ac'); light.addColorStop(.45, '#e9b64a'); light.addColorStop(1, '#b5771a')
    ctx.fillStyle = light; ctx.beginPath(); ctx.ellipse(24, 24, 20, 21, -.2, 0, Math.PI * 2); ctx.fill()
    for (let i = 0; i < 13; i++) {
      const angle = i * 2.399, radius = 4 + i % 4 * 4
      ctx.fillStyle = i % 2 ? '#fff2bf92' : '#aa711755'
      ctx.beginPath(); ctx.ellipse(24 + Math.cos(angle) * radius, 24 + Math.sin(angle) * radius, 2.4, 4.3, angle, 0, Math.PI * 2); ctx.fill()
    }
    return canvas
  }
  drawFeed(ctx: CanvasRenderingContext2D, width: number, height: number, feed: FeedBurst) {
    for (const p of feed.grains) {
      const size = Math.min(width, height) * p.size * 2
      ctx.save(); ctx.translate(p.x * width, p.y * height); ctx.rotate(p.angle)
      ctx.globalAlpha = Math.min(1, (p.life - p.age) / .25)
      ctx.drawImage(this.grain, -size / 2, -size / 2, size, size); ctx.restore()
    }
  }
  drawTakeoff(ctx: CanvasRenderingContext2D, width: number, height: number, flight: PigeonTakeoff) {
    const p = flight.pose(width, height)
    if (p.fold < 1) { ctx.save(); ctx.globalAlpha = 1 - p.fold; this.paintPerched(ctx, p.x, p.y, p.size, p.angle); ctx.restore() }
    ctx.save(); ctx.globalAlpha = p.fold
    this.paintFlying(ctx, p.x, p.y, p.size, -1, p.angle, p.phase); ctx.restore()
  }
  draw(ctx: CanvasRenderingContext2D, width: number, height: number, shift: number, flock: PigeonFlock, demo: boolean, live: boolean, dt: number) {
    const { layout, poses } = this.layoutCache.get(width, height, flock.stackSize)
    const headY = layout.headY + shift
    let headX = width * .5
    if (live && this.head && this.smoothHead && flock.tracking) {
      const blend = 1 - Math.exp(-dt * 12)
      for (const key of ['x', 'y', 'width', 'height', 'chin'] as const) this.smoothHead[key] += (this.head[key] - this.smoothHead[key]) * blend
      const head = this.smoothHead, target = Math.min(width * (width < 700 ? .18 : .10), height * .16)
      const scale = target / (head.width * this.portrait.width)
      headX += (0.5 - head.x) * width * .28
      ctx.save(); ctx.translate(headX, headY); ctx.scale(-scale, scale)
      ctx.drawImage(this.portrait, -head.x * this.portrait.width, -head.y * this.portrait.height)
      ctx.restore()
    } else if (demo) {
      // This explicitly labelled outline is a camera-free interaction preview.
      const r = Math.min(width * (width < 700 ? .09 : .055), height * .085)
      ctx.save(); ctx.strokeStyle = '#d5d5d5'; ctx.lineWidth = 1.3; ctx.setLineDash([3, 5])
      ctx.beginPath(); ctx.ellipse(headX, headY + r * 1.1, r, r * 1.1, 0, 0, Math.PI * 2); ctx.stroke()
      ctx.beginPath(); ctx.ellipse(headX, height + shift + r * .4, r * 2.6, r * 2.4, 0, Math.PI, 2 * Math.PI); ctx.stroke()
      ctx.restore()
    }
    for (let level = 0; level < flock.birds.length; level++) {
      const bird = flock.birds[level]!, age = flock.time - bird.born, pose = poses[level]!, size = pose.size
      const approach = Math.min(1, Math.max(0, age / 1.3)), remaining = 1 - approach
      const x = pose.x + headX - width * .5 + remaining ** 2 * width * (.58 + bird.id % 3 * .025)
      const y = pose.y + shift - remaining ** 2 * height * .32 - Math.sin(approach * Math.PI) * size * .18
      const fold = Math.min(1, Math.max(0, (approach - .88) / .12)), landed = fold * fold * (3 - 2 * fold)
      if (landed < 1) {
        ctx.save(); ctx.globalAlpha = 1 - landed
        this.paintFlying(ctx, x, y, size, -1, -.12 * remaining, age * Math.PI * 2 * 4.4 + bird.id)
        ctx.restore()
      }
      if (landed > 0) {
        const settledAge = Math.max(0, age - 1.3)
        const settle = age < 1.9 ? Math.sin(settledAge * 19) * Math.exp(-settledAge * 10) * .04 : 0
        ctx.save(); ctx.globalAlpha = landed
        this.paintPerched(ctx, x, y, size, pose.angle, 1 + settle + Math.sin(flock.time * 1.6 + bird.id) * .003, pose.facing); ctx.restore()
      }
    }
    for (const bird of flock.flying) {
      const age = flock.time - bird.departure
      const pose = poses[bird.level]!, startX = pose.x + headX - width * .5, startY = pose.y + shift
      if (age <= 0) { this.paintPerched(ctx, startX, startY, pose.size, pose.angle, 1, pose.facing); continue }
      const ease = age * age * .6 + age * .25
      const x = startX + bird.direction * width * ease
      const y = startY - height * (age * .35 + age * age * .16)
      this.paintFlying(ctx, x, y, pose.size, bird.direction, bird.direction * (.12 + Math.sin(age * 8) * .09), age * 24 + bird.id)
    }
    const chickens = flock.chickens
    if (chickens) for (const p of chickens.pieces) {
      if (chickens.time < p.release) { this.paintPerched(ctx, p.source.x, p.source.y + shift, p.source.size, p.source.angle, 1, p.source.facing); continue }
      if (!this.chicken.complete || !this.chicken.naturalWidth) continue
      ctx.save(); ctx.translate(p.x, p.y + shift); ctx.rotate(p.angle)
      ctx.drawImage(this.chicken, -p.size / 2, -p.size / 2, p.size, p.size); ctx.restore()
    }
    const strikeAge = flock.time - flock.stormAt
    if (chickens && strikeAge >= 0 && strikeAge < .60) {
      const startY = Math.min(...chickens.pieces.slice(-10).map(p => p.source.y)) - layout.birdHeight * .9 + shift
      const endY = layout.headY + shift, centerX = chickens.bounds.centerX
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - strikeAge / .24) * .62; ctx.fillStyle = '#fff0ae'; ctx.fillRect(0, 0, width, height)
      ctx.globalAlpha = 1 - strikeAge / .60; ctx.lineJoin = 'miter'; ctx.shadowColor = '#ffba00'; ctx.shadowBlur = 22
      ctx.beginPath(); ctx.moveTo(centerX + width * .03, startY)
      for (let i = 1; i <= 14; i++) ctx.lineTo(centerX + (i % 2 ? -.018 : .026) * width * (1 - i / 18), startY + (endY - startY) * i / 14)
      ctx.strokeStyle = '#ffc400'; ctx.lineWidth = Math.max(7, width * .008); ctx.stroke()
      ctx.strokeStyle = '#fffbe9'; ctx.lineWidth = Math.max(2, width * .0024); ctx.stroke(); ctx.restore()
    }
  }
}
