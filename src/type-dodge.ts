export const GRAVITY = 760
export const RUNNER_SPEED = 285
export const RUNNER_SCALE = 3
export const RUNNER_HEIGHT = 76 * RUNNER_SCALE
export const RUNNER_HALF_WIDTH = 25 * RUNNER_SCALE
export const RUNNER_MARGIN = 34 * RUNNER_SCALE

export interface FallingLetter {
  key: string
  x: number
  y: number
  vx: number
  vy: number
  size: number
  width?: number
  angle: number
  spin: number
  settled: boolean
  age: number
  accent: boolean
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))

// SAT between a rotated syllable block and the character's body, including corner contacts.
export function hitsRunner(letter: FallingLetter, x: number, ground: number) {
  const halfX = (letter.width ?? letter.size) / 2 - 3
  const halfY = letter.size / 2 - 3
  const dx = letter.x - x
  const dy = letter.y - (ground - RUNNER_HEIGHT / 2)
  const c = Math.cos(letter.angle), s = Math.sin(letter.angle)
  const ac = Math.abs(c), as = Math.abs(s)
  const w = RUNNER_HALF_WIDTH, h = RUNNER_HEIGHT / 2 - 3
  return Math.abs(dx) <= w + halfX * ac + halfY * as
    && Math.abs(dy) <= h + halfX * as + halfY * ac
    && Math.abs(dx * c + dy * s) <= halfX + w * ac + h * as
    && Math.abs(-dx * s + dy * c) <= halfY + w * as + h * ac
}

export class TypeDodgeGame {
  width: number
  height: number
  ground: number
  runnerX: number
  runnerV = 0
  targetX: number
  letters: FallingLetter[] = []
  status: 'ready' | 'playing' | 'over' = 'ready'
  typed = 0
  dodged = 0
  elapsed = 0
  hitKey = ''
  decisionIn = 0
  random: () => number

  constructor(width: number, height: number, random = Math.random) {
    this.width = width
    this.height = height
    this.ground = height - 108
    this.runnerX = this.targetX = width / 2
    this.random = random
  }

  resize(width: number, height: number) {
    const dx = width / this.width
    const dy = height - this.height
    this.runnerX = clamp(this.runnerX * dx, RUNNER_MARGIN, width - RUNNER_MARGIN)
    this.targetX = clamp(this.targetX * dx, RUNNER_MARGIN, width - RUNNER_MARGIN)
    for (const letter of this.letters) {
      letter.x *= dx
      if (letter.width) letter.width = Math.min(letter.width, width - 48)
      if (letter.settled) letter.y += dy
    }
    this.width = width
    this.height = height
    this.ground = height - 108
  }

  type(key: string) {
    key = key.normalize('NFC')
    if (this.status === 'over' || !/^[a-z가-힣]{1,12}$/i.test(key)) return false
    this.status = 'playing'
    this.typed++
    // Complete a word once, then give each composed syllable its own physics body.
    // Splitting NFC text keeps 마 / 음 intact instead of separating their jamo.
    for (const [index, syllable] of [...key].entries()) {
      const size = 44 + this.random() * 20
      const width = Math.min(this.width - 48, Math.max(size, (/[a-z]/i.test(syllable) ? .62 : 1) * size * .57 + 24))
      const radius = Math.hypot(width, size) / 2
      const spread = Math.min(280, this.width * .42)
      const aimed = this.random() < .8
      const x = aimed
        ? this.runnerX + (this.random() - .5) * spread * 2
        : this.random() * this.width
      this.letters.push({
        key: syllable, x: clamp(x, radius, this.width - radius),
        y: -radius - 8 - this.random() * 65 - index * 18,
        vx: (this.random() - .5) * 75, vy: 15 + this.random() * 65,
        size, width, angle: (this.random() - .5) * .8,
        spin: (this.random() - .5) * 4.5, settled: false, age: 0,
        accent: (this.typed + index) % 4 === 0,
      })
    }
    return true
  }

  chooseEscape() {
    const threats = this.letters.filter(letter => !letter.settled).map(letter => {
      const distance = this.ground - RUNNER_HEIGHT / 2 - letter.y
      const time = Math.max(0, (-letter.vy + Math.sqrt(letter.vy ** 2 + 2 * GRAVITY * Math.max(0, distance))) / GRAVITY)
      return { x: letter.x + letter.vx * time, time, radius: Math.hypot(letter.width ?? letter.size, letter.size) / 2 + RUNNER_HALF_WIDTH + 13 }
    }).filter(threat => threat.time < 1.3)
    if (!threats.length) {
      this.targetX = this.runnerX
      return
    }
    let best = this.runnerX, bestCost = Infinity
    for (let x = RUNNER_MARGIN; x <= this.width - RUNNER_MARGIN; x += 18) {
      let cost = Math.abs(x - this.runnerX) * .002 + Math.abs(x - this.targetX) * .0006
      for (const threat of threats) {
        const reach = RUNNER_SPEED * Math.max(0, threat.time - .12)
        const futureX = this.runnerX + clamp(x - this.runnerX, -reach, reach)
        const separation = Math.abs(futureX - threat.x) / threat.radius
        cost += Math.exp(-separation * separation * 1.8) * 16 / (.3 + threat.time)
      }
      if (cost < bestCost) { bestCost = cost; best = x }
    }
    this.targetX = best
  }

  step(dt: number) {
    if (this.status !== 'playing') return
    this.elapsed += dt
    this.decisionIn -= dt
    if (this.decisionIn <= 0) {
      this.chooseEscape()
      this.decisionIn = .12
    }
    const previousX = this.runnerX
    const distance = this.targetX - this.runnerX
    this.runnerX = clamp(this.runnerX + clamp(distance, -RUNNER_SPEED * dt, RUNNER_SPEED * dt), RUNNER_MARGIN, this.width - RUNNER_MARGIN)
    this.runnerV = (this.runnerX - previousX) / dt
    for (const letter of this.letters) {
      letter.age += dt
      letter.vy += GRAVITY * dt
      letter.x += letter.vx * dt
      letter.y += letter.vy * dt
      letter.angle += letter.spin * dt
      const halfWidth = (letter.width ?? letter.size) / 2
      const radius = Math.abs(Math.cos(letter.angle)) * halfWidth + Math.abs(Math.sin(letter.angle)) * letter.size / 2
      if (letter.x < radius || letter.x > this.width - radius) {
        letter.x = clamp(letter.x, radius, this.width - radius)
        letter.vx *= -.65
      }
      if (!letter.settled && hitsRunner(letter, this.runnerX, this.ground)) {
        this.status = 'over'
        this.hitKey = letter.key
        this.runnerV = 0
        return
      }
      const bottom = Math.abs(Math.sin(letter.angle)) * halfWidth + Math.abs(Math.cos(letter.angle)) * letter.size / 2
      if (letter.y + bottom >= this.ground) {
        letter.y = this.ground - bottom
        letter.vy = -Math.abs(letter.vy) * .23
        letter.vx *= .65
        letter.spin *= .5
        if (!letter.settled) { letter.settled = true; letter.age = 0; this.dodged++ }
        if (Math.abs(letter.vy) < 24) { letter.vy = 0; letter.spin = 0 }
      }
    }
    this.letters = this.letters.filter(letter => !letter.settled || letter.age < 1.8)
  }
}
