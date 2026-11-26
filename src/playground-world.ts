export type RideId = 'swing' | 'seesaw' | 'slide' | 'spinner'
export interface RideDefinition {
  id: RideId; name: string; x: number; z: number; seats: number
  entry: { x: number; z: number }; radius: number
}
export const RIDES: RideDefinition[] = [
  { id: 'swing', name: '그네', x: -6, z: -3.7, seats: 2, entry: { x: -6, z: -1.3 }, radius: 2.8 },
  { id: 'seesaw', name: '시소', x: 5, z: -3.8, seats: 2, entry: { x: 5, z: -1.8 }, radius: 2.6 },
  { id: 'slide', name: '미끄럼틀', x: -6, z: 3.6, seats: 1, entry: { x: -4.1, z: 2.2 }, radius: 2.2 },
  { id: 'spinner', name: '뺑뺑이', x: 5, z: 3.8, seats: 4, entry: { x: 5, z: 6.5 }, radius: 2.9 },
]
export interface PlaygroundInput { x: number; z: number; brace: boolean }
export interface PlaygroundPlayer {
  id: string; name: string; avatar: number; x: number; y: number; z: number; vy: number; yaw: number
  ride: RideId | null; seat: number; rideSince: number; stamina: number
}
export interface PlaygroundSnapshot {
  time: number; players: PlaygroundPlayer[]; spinnerAngle: number; spinnerSpeed: number
}
export interface CharacterPose {
  x: number; y: number; z: number; yaw: number; pitch: number; roll: number; sitting: boolean
}
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))
const smooth = (t: number) => { const p = clamp(t, 0, 1); return p * p * (3 - 2 * p) }
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export function cleanNickname(value: unknown) {
  return typeof value === 'string' ? [...value.normalize('NFC').replace(/[\p{Cc}\p{Cf}<>]/gu, '').trim()].slice(0, 12).join('') : ''
}
export function getRide(id: RideId) { return RIDES.find(ride => ride.id === id)! }
export function swingAngle(time: number, seat: number) { return Math.sin(time * 1.75 + seat * .65) * .62 }
export function seesawAngle(time: number, players: PlaygroundPlayer[]) {
  const riders = players.filter(player => player.ride === 'seesaw')
  if (!riders.length) return Math.sin(time * .6) * .025
  if (riders.length === 1) return (riders[0]!.seat === 0 ? 1 : -1) * .22 + Math.sin(time * 1.9) * .06
  return Math.sin(time * 1.65) * .27
}
export function slideTrack(progress: number) {
  const t = clamp(progress, 0, 1)
  return { y: .25 + 2 * (1 - smooth(t)), z: -.55 + 3.35 * t }
}
export function characterPose(player: PlaygroundPlayer, snapshot: PlaygroundSnapshot): CharacterPose {
  const pose = { x: player.x, y: player.y ?? 0, z: player.z, yaw: player.yaw, pitch: 0, roll: 0, sitting: false }
  if (!player.ride) return pose
  const ride = getRide(player.ride)
  pose.sitting = true
  if (ride.id === 'swing') {
    const angle = swingAngle(snapshot.time, player.seat)
    pose.x = ride.x + (player.seat ? .88 : -.88)
    pose.y = 2.9 - Math.cos(angle) * 1.85 - .32
    pose.z = ride.z - Math.sin(angle) * 1.85
    pose.yaw = 0; pose.pitch = angle * .32
  } else if (ride.id === 'seesaw') {
    const angle = seesawAngle(snapshot.time, snapshot.players), side = player.seat ? 1 : -1
    pose.x = ride.x + side * Math.cos(angle) * 1.65
    pose.y = .7 + side * Math.sin(angle) * 1.65 + .12 - .32
    pose.z = ride.z; pose.yaw = side > 0 ? -Math.PI / 2 : Math.PI / 2; pose.roll = angle * .25
  } else if (ride.id === 'spinner') {
    const angle = snapshot.spinnerAngle + player.seat * Math.PI / 2
    const radius = 1.20 + (1 - player.stamina / 100) * .34
    pose.x = ride.x + Math.sin(angle) * radius; pose.z = ride.z + Math.cos(angle) * radius
    pose.y = .16; pose.yaw = angle + Math.PI; pose.pitch = -(1 - player.stamina / 100) * .32
  } else {
    const age = snapshot.time - player.rideSince
    if (age < 1.5) {
      const t = smooth(age / 1.5)
      pose.x = lerp(ride.x + 1.05, ride.x, t); pose.z = lerp(ride.z - 1.5, ride.z - .55, t)
      pose.y = t * 2.15; pose.yaw = -Math.PI / 2; pose.sitting = false
    } else {
      const t = clamp((age - 2) / 2.25, 0, 1), acceleration = t * t
      const track = slideTrack(acceleration)
      pose.x = ride.x; pose.z = ride.z + track.z
      pose.y = track.y - .31; pose.yaw = 0; pose.pitch = -.14 * Math.sin(t * Math.PI)
    }
  }
  return pose
}

function blocked(x: number, z: number) {
  // Keep walking characters out of the moving equipment. Entry points remain accessible.
  return (Math.abs(x + 6) < 2.25 && Math.abs(z + 3.7) < 1.6)
    || (Math.abs(x - 5) < 2.45 && Math.abs(z + 3.8) < .85)
    || (Math.abs(x + 6) < 1.25 && z > 1.65 && z < 6.0)
    || Math.hypot(x - 5, z - 3.8) < 2.25
}
export class PlaygroundWorld {
  time = 0
  players = new Map<string, PlaygroundPlayer>()
  spinnerAngle = 0
  spinnerSpeed = 0
  private inputs = new Map<string, { value: PlaygroundInput; at: number }>()
  join(id: string, name: unknown, avatar: number) {
    const nickname = cleanNickname(name)
    if (!nickname || this.players.has(id) || this.players.size >= 32) return null
    const player: PlaygroundPlayer = {
      id, name: nickname, avatar: Math.abs(Math.floor(avatar)) % 1000000,
      x: (this.players.size % 5 - 2) * .7, z: 7.1 - Math.floor(this.players.size / 5) * .55,
      y: 0, vy: 0, yaw: Math.PI, ride: null, seat: -1, rideSince: 0, stamina: 100,
    }
    this.players.set(id, player)
    return player
  }
  disconnect(id: string) { this.inputs.delete(id); this.players.delete(id) }
  input(id: string, input: Partial<PlaygroundInput>) {
    if (!this.players.has(id)) return
    this.inputs.set(id, { at: this.time, value: {
      x: typeof input.x === 'number' && Number.isFinite(input.x) ? clamp(input.x, -1, 1) : 0,
      z: typeof input.z === 'number' && Number.isFinite(input.z) ? clamp(input.z, -1, 1) : 0,
      brace: input.brace === true,
    } })
  }
  board(id: string, rideId: unknown): string | null {
    const player = this.players.get(id), ride = RIDES.find(ride => ride.id === rideId)
    if (!player || !ride) return '놀이기구를 찾지 못했어요.'
    if (player.ride) return '먼저 놀이기구에서 내려 주세요.'
    if (player.y > 0 || player.vy !== 0) return '착지한 뒤 놀이기구에 탑승해 주세요.'
    if (Math.hypot(player.x - ride.entry.x, player.z - ride.entry.z) > ride.radius) return '놀이기구 가까이로 이동해 주세요.'
    const occupied = [...this.players.values()].filter(other => other.ride === ride.id).map(other => other.seat)
    const seat = Array.from({ length: ride.seats }, (_, index) => index).find(index => !occupied.includes(index))
    if (seat === undefined) return '지금은 자리가 가득 찼어요. 잠깐 기다려 주세요.'
    player.ride = ride.id; player.seat = seat; player.rideSince = this.time; player.stamina = 100
    this.inputs.delete(id)
    return null
  }
  interact(id: string, rideId: unknown): string | null {
    if (this.players.get(id)?.ride) { this.leave(id); return null }
    return this.board(id, rideId)
  }
  jump(id: string) {
    const player = this.players.get(id)
    if (!player || player.ride || player.y > 0 || player.vy !== 0) return false
    player.vy = 5.4
    return true
  }
  leave(id: string) {
    const player = this.players.get(id)
    if (!player?.ride) return
    const ride = getRide(player.ride)
    player.x = ride.entry.x + (player.seat % 2 ? .35 : -.35); player.z = ride.entry.z + .25
    player.ride = null; player.seat = -1; player.yaw = 0; player.stamina = 100; player.y = 0; player.vy = 0
    this.inputs.delete(id)
  }
  step(dt: number) {
    this.time += dt
    const spinners = [...this.players.values()].filter(player => player.ride === 'spinner').length
    const targetSpeed = spinners ? 1.5 + Math.min(spinners, 4) * .65 : 0
    this.spinnerSpeed += (targetSpeed - this.spinnerSpeed) * Math.min(1, dt * .55)
    this.spinnerAngle = (this.spinnerAngle + this.spinnerSpeed * dt) % (Math.PI * 2)
    for (const player of this.players.values()) {
      const current = this.inputs.get(player.id)
      const input = current && this.time - current.at < .65 ? current.value : { x: 0, z: 0, brace: false }
      if (player.ride === 'slide') {
        if (this.time - player.rideSince > 4.5) { this.leave(player.id); player.x = -6; player.z = 6.65 }
      } else if (player.ride === 'spinner') {
        const effort = 5 + this.spinnerSpeed * 5
        player.stamina = clamp(player.stamina + (input.brace ? 25 - effort : -effort) * dt, 0, 100)
        if (!player.stamina) this.leave(player.id)
      } else if (!player.ride) {
        if (player.y > 0 || player.vy > 0) {
          player.y += player.vy * dt - 7.5 * dt * dt
          player.vy -= 15 * dt
          if (player.y <= 0) { player.y = 0; player.vy = 0 }
        }
        const length = Math.max(1, Math.hypot(input.x, input.z))
        const dx = input.x / length * 3.25 * dt, dz = input.z / length * 3.25 * dt
        const x = clamp(player.x + dx, -10.4, 10.4), z = clamp(player.z + dz, -7.6, 7.7)
        if (!blocked(x, player.z)) player.x = x
        if (!blocked(player.x, z)) player.z = z
        if (Math.hypot(dx, dz) > .001) player.yaw = Math.atan2(dx, dz)
      }
    }
  }
  snapshot(): PlaygroundSnapshot {
    return { time: this.time, players: [...this.players.values()].map(player => ({ ...player })), spinnerAngle: this.spinnerAngle, spinnerSpeed: this.spinnerSpeed }
  }
}
