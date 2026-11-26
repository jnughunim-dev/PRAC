export type ClawPhase = 'aiming' | 'lowering' | 'closing' | 'lifting' | 'transporting' | 'opening' | 'delivering' | 'returning'
export type DuckState = 'bed' | 'held' | 'falling' | 'chute' | 'won'
export interface Duck {
  id: number; x: number; y: number; z: number
  yaw: number; pitch: number; roll: number; scale: number; vy: number
  restPitch: number; restRoll: number; restY: number; wonAt: number
  state: DuckState
}
export const BED_Y = 2.02
export const CLAW_TOP = 4.95
export const GRIP_OFFSET = .64
export const CLAW_BOTTOM = BED_Y + .24 + GRIP_OFFSET
export const OUTLET = { x: 0, z: 1.10, halfWidth: .58, back: .58 }
export const HOME = { x: .32, z: -.30 }
export const DUCK_COUNT = 32
export const PRIZE_SECONDS = 2
const DURATIONS: Record<Exclude<ClawPhase, 'aiming'>, number> = {
  lowering: 2.1, closing: .95, lifting: 2.25, transporting: 2,
  opening: .85, delivering: 1.7, returning: 1.3,
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const smooth = (t: number) => t * t * (3 - 2 * t)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

// Support of the duck's rounded body parts after rotation, measured from its body centre.
// The same YXZ rotation order is used by the 3D models, so a sideways duck rests on its wing.
export function duckFloorOffset(pitch: number, roll: number, scale: number) {
  const axis = [Math.cos(pitch) * Math.sin(roll), Math.cos(pitch) * Math.cos(roll), -Math.sin(pitch)]
  const parts = [
    [0, -.06, -.025, .37, .3, .43], [0, .13, .19, .18, .25, .19],
    [0, .34, .22, .246, .249, .245], [-.32, -.02, -.085, .085, .17, .26],
    [.32, -.02, -.085, .085, .17, .26], [0, .03, -.37, .19, .22, .25],
    [0, .29, .49, .14, .065, .145],
  ]
  return -Math.min(...parts.map(p => p[0]! * axis[0]! + p[1]! * axis[1]! + p[2]! * axis[2]!
    - Math.hypot(p[3]! * axis[0]!, p[4]! * axis[1]!, p[5]! * axis[2]!))) * scale
}

// Layout randomness is separate from the grip lottery, keeping both reproducible.
function scatter(seed: number) {
  const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return v - Math.floor(v)
}
export function createDuckBed(): Duck[] {
  const ducks: Duck[] = []
  for (let row = 0; row < 6; row++) for (let column = 0; column < 6; column++) {
    if (row >= 4 && (column === 2 || column === 3)) continue
    const id = ducks.length
    const scale = .59 + scatter(id + 40) * .055
    const pitch = id % 7 === 0 ? -.84 : (scatter(id + 10) - .5) * .48
    const roll = id % 3 === 0 ? (id % 2 ? 1 : -1) * (1.12 + scatter(id + 20) * .43)
      : (scatter(id + 30) - .5) * .48
    const restY = BED_Y + duckFloorOffset(pitch, roll, scale)
    ducks.push({
      id, x: -1.49 + column * .596 + (scatter(id + 60) - .5) * .045,
      y: restY, z: -1.18 + row * .455 + (scatter(id + 70) - .5) * .04,
      yaw: scatter(id + 80) * Math.PI * 2, pitch, roll, scale,
      restPitch: pitch, restRoll: roll, restY, vy: 0, wonAt: -Infinity, state: 'bed',
    })
  }
  return ducks
}

export class ClawGame {
  phase: ClawPhase = 'aiming'
  elapsed = 0
  time = 0
  claw = { x: HOME.x, y: CLAW_TOP, z: HOME.z, closure: 0 }
  ducks = createDuckBed()
  held: Duck | null = null
  grip: 'none' | 'stable' | 'unstable' = 'none'
  slipAfter = Infinity
  carryTime = 0
  attempts = 0
  won = 0
  result = '방향키로 러버덕 위에 집게를 맞춰 보세요.'
  prize: { duckId: number; startedAt: number } | null = null
  private origin = { x: HOME.x, y: CLAW_TOP, z: HOME.z }
  private wonAtStart = 0
  private bottom = CLAW_BOTTOM
  private carryOffset = { x: 0, z: 0 }
  private heldPose = { pitch: 0, roll: 0 }
  random: () => number

  constructor(random = Math.random) { this.random = random }

  get locked() { return this.phase !== 'aiming' }
  get remaining() { return this.ducks.filter(duck => duck.state !== 'won').length }
  get visiblePrize() { return this.prize && this.time - this.prize.startedAt < PRIZE_SECONDS ? this.prize : null }

  move(dx: number, dz: number, dt: number) {
    if (this.locked) return false
    const length = Math.max(1, Math.hypot(dx, dz))
    this.claw.x = clamp(this.claw.x + dx / length * 1.15 * dt, -1.53, 1.53)
    this.claw.z = clamp(this.claw.z + dz / length * 1.15 * dt, -1.15, 1.16)
    return true
  }

  private nearestDuck() {
    return this.ducks.filter(duck => duck.state === 'bed')
      .map(duck => ({ duck, distance: Math.hypot(duck.x - this.claw.x, duck.z - this.claw.z) }))
      .filter(candidate => candidate.distance <= .38)
      .sort((a, b) => a.distance - b.distance)[0]
  }

  start() {
    if (this.locked || !this.remaining) return false
    this.attempts++
    this.wonAtStart = this.won
    this.grip = 'none'; this.carryTime = 0; this.slipAfter = Infinity
    this.bottom = (this.nearestDuck()?.duck.y ?? BED_Y + .24) + GRIP_OFFSET
    this.result = ''
    this.transition('lowering')
    return true
  }

  private transition(phase: ClawPhase) {
    this.phase = phase
    this.elapsed = 0
    this.origin = { ...this.claw }
  }

  private grab() {
    const candidate = this.nearestDuck()
    if (!candidate) return
    const alignment = 1 - candidate.distance / .38
    if (this.random() > .6 + alignment * .38) return
    this.held = candidate.duck
    this.held.state = 'held'
    this.carryOffset = { x: this.held.x - this.claw.x, z: this.held.z - this.claw.z }
    this.heldPose = { pitch: this.held.pitch, roll: this.held.roll }
    this.grip = this.random() < .32 + alignment * .54 ? 'stable' : 'unstable'
    if (this.grip === 'unstable') this.slipAfter = .65 + this.random() * 2.7
  }

  private release(intoChute: boolean) {
    if (!this.held) return
    this.held.state = intoChute ? 'chute' : 'falling'
    this.held.vy = 0
    this.held = null
    if (!intoChute) this.result = '앗, 집게에서 미끄러졌어요. 다음 기회를 노려 보세요.'
  }

  step(dt: number) {
    this.time += dt
    if (this.locked) {
      this.elapsed += dt
      const phase = this.phase as Exclude<ClawPhase, 'aiming'>
      const progress = clamp(this.elapsed / DURATIONS[phase], 0, 1)
      const t = smooth(progress)
      if (phase === 'lowering') this.claw.y = lerp(CLAW_TOP, this.bottom, t)
      if (phase === 'closing') this.claw.closure = t
      if (phase === 'lifting') this.claw.y = lerp(this.bottom, CLAW_TOP, t)
      if (phase === 'transporting') {
        this.claw.x = lerp(this.origin.x, OUTLET.x, t)
        this.claw.z = lerp(this.origin.z, OUTLET.z, t)
      }
      if (phase === 'opening') {
        this.claw.closure = 1 - t
        if (progress > .6) this.release(true)
      }
      if (phase === 'returning') {
        this.claw.x = lerp(this.origin.x, HOME.x, t)
        this.claw.z = lerp(this.origin.z, HOME.z, t)
      }
      if (this.held && (phase === 'lifting' || phase === 'transporting')) {
        this.carryTime += dt
        if (this.carryTime >= this.slipAfter) this.release(false)
      }
      if (progress >= 1) {
        if (phase === 'lowering') this.transition('closing')
        else if (phase === 'closing') { this.grab(); this.transition('lifting') }
        else if (phase === 'lifting') this.transition('transporting')
        else if (phase === 'transporting') this.transition('opening')
        else if (phase === 'opening') this.transition('delivering')
        else if (phase === 'delivering') this.transition('returning')
        else {
          this.transition('aiming')
          this.result = this.won > this.wonAtStart ? '성공! 러버덕이 가운데 출구로 나왔어요.'
            : this.result || '빈 집게로 돌아왔어요. 러버덕의 몸통 중심을 노려 보세요.'
        }
      }
    }
    for (const duck of this.ducks) {
      if (duck.state === 'held') {
        const settle = smooth(clamp(this.carryTime / .65, 0, 1))
        duck.x = this.claw.x + this.carryOffset.x * (1 - settle)
        duck.z = this.claw.z + this.carryOffset.z * (1 - settle)
        duck.y = this.claw.y - GRIP_OFFSET
        const sway = Math.sin(this.time * 8) * (this.grip === 'unstable' ? .2 : .025) * settle
        duck.pitch = lerp(this.heldPose.pitch, 0, settle) + sway * .4
        duck.roll = lerp(this.heldPose.roll, 0, settle) + sway
      } else if (duck.state === 'falling' || duck.state === 'chute') {
        duck.vy += 7.8 * dt
        duck.y -= duck.vy * dt
        if (duck.state === 'chute') {
          // Drop inside the cabinet first; turn forwards only below the top of the central door.
          const exit = smooth(clamp((1.05 - duck.y) / .86, 0, 1))
          duck.x = OUTLET.x
          duck.z = lerp(OUTLET.z, 2.52, exit)
          duck.pitch *= Math.exp(-dt * 10); duck.roll *= Math.exp(-dt * 10)
          duck.yaw += Math.atan2(Math.sin(-duck.yaw), Math.cos(-duck.yaw)) * Math.min(1, dt * 8)
          const floor = duckFloorOffset(0, 0, duck.scale)
          if (duck.y <= floor) {
            duck.y = floor; duck.z = 2.52; duck.vy = 0; duck.pitch = 0; duck.roll = 0
            duck.state = 'won'; duck.wonAt = this.time
            this.won++
            this.prize = { duckId: duck.id, startedAt: this.time }
          }
        } else {
          duck.roll += dt * .65
          const floor = BED_Y + duckFloorOffset(duck.pitch, duck.roll, duck.scale)
          if (duck.y <= floor) {
            if (Math.abs(duck.x) < OUTLET.halfWidth && duck.z > OUTLET.back) duck.state = 'chute'
            else {
              duck.y = floor; duck.vy = 0; duck.state = 'bed'
              duck.restPitch = duck.pitch; duck.restRoll = duck.roll; duck.restY = floor
              duck.x = clamp(duck.x, -1.49, 1.49); duck.z = clamp(duck.z, -1.18, 1.1)
            }
          }
        }
      }
    }
  }
}
