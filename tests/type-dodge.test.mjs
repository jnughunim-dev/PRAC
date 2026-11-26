import test from 'node:test'
import assert from 'node:assert/strict'
import { TypeDodgeGame, hitsRunner, GRAVITY, RUNNER_SPEED, RUNNER_HEIGHT, RUNNER_HALF_WIDTH, RUNNER_MARGIN } from '../src/type-dodge.ts'

function seeded(seed) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function simulate(game, seconds, rate) {
  let next = 0
  for (let time = 0; time < seconds && game.status !== 'over'; time += 1 / 120) {
    if (time >= next) { game.type('a'); next += 1 / rate }
    game.step(1 / 120)
  }
}

test('completed words split into matching syllable blocks entirely above the screen', () => {
  const game = new TypeDodgeGame(1280, 800, seeded(1))
  for (const key of ['1', ' ', 'hello!', 'ㄱ', 'a'.repeat(13)]) assert.equal(game.type(key), false)
  assert.equal(game.status, 'ready')
  assert.equal(game.type('q'), true)
  assert.equal(game.letters[0].key, 'q')
  assert.ok(game.letters[0].y + game.letters[0].size * Math.SQRT1_2 < 0)
  assert.equal(game.typed, 1)
  assert.equal(game.type('구름'), true)
  assert.deepEqual(game.letters.slice(1).map(letter => letter.key), ['구', '름'])
  assert.equal(game.typed, 2)
  for (const letter of game.letters) assert.ok(letter.y + Math.hypot(letter.width, letter.size) / 2 < 0)
})

test('마음 falls as 마 and 음 with independent rotation, gravity, and collision', () => {
  const game = new TypeDodgeGame(1280, 800, seeded(4))
  game.type('마음')
  assert.deepEqual(game.letters.map(letter => letter.key), ['마', '음'])
  assert.equal(game.typed, 1)
  const [first, second] = game.letters
  assert.notEqual(first, second)
  assert.notEqual(first.x, second.x)
  assert.notEqual(first.spin, second.spin)
  const before = { firstAngle: first.angle, secondAngle: second.angle }
  game.step(1 / 120)
  assert.notEqual(first.angle, before.firstAngle)
  assert.notEqual(second.angle, before.secondAngle)
  Object.assign(second, { x: game.runnerX, y: game.ground - 45, vx: 0, vy: 0 })
  game.step(1 / 120)
  assert.equal(game.status, 'over')
  assert.equal(game.hitKey, '음')
})

test('English letters separate and decomposed Korean input keeps whole syllables', () => {
  const game = new TypeDodgeGame(800, 600, seeded(1))
  game.type('rain')
  assert.deepEqual(game.letters.map(letter => letter.key), ['r', 'a', 'i', 'n'])
  game.type('마음'.normalize('NFD'))
  assert.deepEqual(game.letters.slice(4).map(letter => letter.key), ['마', '음'])
})

test('letters accelerate under gravity and rotate while the runner has a finite speed', () => {
  const game = new TypeDodgeGame(1280, 800, seeded(2))
  game.type('B')
  const key = game.letters[0]
  const before = { vy: key.vy, angle: key.angle, x: game.runnerX }
  game.step(1 / 120)
  assert.ok(Math.abs(key.vy - before.vy - GRAVITY / 120) < 1e-8)
  assert.notEqual(key.angle, before.angle)
  assert.ok(Math.abs(game.runnerX - before.x) <= RUNNER_SPEED / 120)
})

test('collision includes rotated corners and excludes separated keys', () => {
  const key = { x: 545, y: 462, size: 60, angle: Math.PI / 4 }
  assert.equal(hitsRunner(key, 500, 500), true)
  assert.equal(hitsRunner({ ...key, x: 500 + RUNNER_HALF_WIDTH + 50 }, 500, 500), false)
  assert.equal(hitsRunner({ ...key, x: 500, y: 500 - RUNNER_HEIGHT - 50 }, 500, 500), false)
  assert.equal(hitsRunner({ ...key, x: 500, y: 500 - RUNNER_HEIGHT + 10 }, 500, 500), true)
})

test('a direct hit ends the game and freezes further input and simulation', () => {
  const game = new TypeDodgeGame(800, 600, seeded(3))
  game.type('z')
  Object.assign(game.letters[0], { x: game.runnerX, y: game.ground - 45, vx: 0, vy: 0 })
  game.step(1 / 120)
  assert.equal(game.status, 'over')
  assert.equal(game.hitKey, 'z')
  const snapshot = JSON.stringify(game)
  assert.equal(game.type('a'), false)
  game.step(1)
  assert.equal(JSON.stringify(game), snapshot)
})

test('slow typing can be dodged, while a sustained fast burst can catch the runner', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const slow = new TypeDodgeGame(1280, 800, seeded(seed))
    simulate(slow, 15, 1)
    assert.equal(slow.status, 'playing', `slow input, seed ${seed}`)
    assert.ok(slow.dodged >= 12)
    const fast = new TypeDodgeGame(1280, 800, seeded(seed))
    simulate(fast, 15, 14)
    assert.equal(fast.status, 'over', `fast input, seed ${seed}`)
  }
})

test('floor impacts are counted once and settled keys are removed', () => {
  const game = new TypeDodgeGame(800, 600, seeded(1))
  game.type('a')
  Object.assign(game.letters[0], { x: 80, y: game.ground - 30, vx: 0, vy: 150 })
  for (let i = 0; i < 300; i++) game.step(1 / 120)
  assert.equal(game.dodged, 1)
  assert.equal(game.letters.length, 0)
  assert.equal(game.status, 'playing')
})

test('resizing retains a playable runner and the floor stays above the footer', () => {
  const game = new TypeDodgeGame(1280, 800, seeded(1))
  game.type('a')
  game.resize(375, 667)
  assert.ok(game.runnerX >= RUNNER_MARGIN && game.runnerX <= 375 - RUNNER_MARGIN)
  assert.equal(game.ground, 559)
  simulate(game, 5, 1)
  assert.ok(Number.isFinite(game.runnerX))
})
