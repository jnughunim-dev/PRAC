import test from 'node:test'
import assert from 'node:assert/strict'
import { ClawGame, BED_Y, CLAW_TOP, OUTLET, HOME, DUCK_COUNT, PRIZE_SECONDS, GRIP_OFFSET, duckFloorOffset } from '../src/claw-game.ts'

function tick(game, seconds) {
  for (let i = 0; i < Math.ceil(seconds * 120); i++) game.step(1 / 120)
}
function finish(game) {
  const phases = []
  for (let i = 0; i < 2400 && game.locked; i++) {
    if (phases.at(-1) !== game.phase) phases.push(game.phase)
    game.step(1 / 120)
  }
  assert.equal(game.phase, 'aiming')
  return phases
}

test('arrows move along both rails, normalize diagonals, and stop at the cabinet edges', () => {
  const game = new ClawGame()
  const x = game.claw.x, z = game.claw.z
  assert.equal(game.move(1, -1, .1), true)
  assert.ok(game.claw.x > x && game.claw.z < z)
  assert.ok(Math.abs(Math.hypot(game.claw.x - x, game.claw.z - z) - .115) < 1e-8)
  game.move(1, 1, 100)
  assert.equal(game.claw.x, 1.53)
  assert.equal(game.claw.z, 1.16)
  game.move(-1, -1, 100)
  assert.equal(game.claw.x, -1.53)
  assert.equal(game.claw.z, -1.15)
})

test('Space locks all controls immediately and throughout the complete automatic cycle', () => {
  const game = new ClawGame(() => 0)
  assert.equal(game.start(), true)
  const phases = new Set()
  for (let i = 0; i < 2400 && game.locked; i++) {
    phases.add(game.phase)
    const before = { ...game.claw }
    assert.equal(game.move(1, 1, .5), false)
    assert.equal(game.start(), false)
    assert.deepEqual(game.claw, before)
    game.step(1 / 120)
  }
  assert.deepEqual([...phases], ['lowering', 'closing', 'lifting', 'transporting', 'opening', 'delivering', 'returning'])
  assert.equal(game.attempts, 1)
  assert.equal(game.move(1, 0, .1), true)
  assert.equal(game.start(), true)
})

test('a centered stable grip lifts a duck, carries it over the outlet, and delivers it outside', () => {
  const game = new ClawGame(() => 0)
  game.start()
  tick(game, 3.2)
  assert.equal(game.grip, 'stable')
  assert.equal(game.held?.state, 'held')
  assert.ok(game.held.y >= BED_Y)
  const duck = game.held
  while (game.phase !== 'opening') game.step(1 / 120)
  assert.equal(game.claw.y, CLAW_TOP)
  assert.ok(Math.abs(game.claw.x - OUTLET.x) < 1e-8)
  assert.ok(Math.abs(game.claw.z - OUTLET.z) < 1e-8)
  finish(game)
  assert.equal(game.won, 1)
  assert.equal(duck.state, 'won')
  assert.ok(duck.z > 2.4 && duck.y < .3)
  assert.equal(game.held, null)
  assert.equal(game.claw.closure, 0)
  assert.ok(Math.abs(game.claw.x - HOME.x) < 1e-8)
  assert.match(game.result, /성공/)
})

test('an unstable grip can slip during the ascent and land back on the bed', () => {
  const rolls = [0, .99, 0]
  const game = new ClawGame(() => rolls.shift() ?? 0)
  game.start()
  tick(game, 3.1)
  assert.equal(game.grip, 'unstable')
  const duck = game.held
  assert.ok(duck)
  tick(game, .9)
  assert.equal(game.phase, 'lifting')
  assert.equal(game.held, null)
  assert.ok(['falling', 'bed'].includes(duck.state))
  finish(game)
  assert.equal(duck.state, 'bed')
  assert.ok(Math.abs(duck.y - BED_Y - duckFloorOffset(duck.pitch, duck.roll, duck.scale)) < 1e-8)
  assert.equal(game.won, 0)
  assert.match(game.result, /미끄러/)
})

test('an unstable grip can also lose its duck while transporting to the outlet', () => {
  const rolls = [0, .99, .95]
  const game = new ClawGame(() => rolls.shift() ?? 0)
  game.start()
  while (game.phase !== 'transporting') game.step(1 / 120)
  assert.ok(game.held)
  tick(game, 1.2)
  assert.equal(game.phase, 'transporting')
  assert.equal(game.held, null)
  finish(game)
  assert.equal(game.won, 0)
})

test('empty and failed grabs still finish the cycle, reopen the claw, and accept the next attempt', () => {
  for (const mode of ['miss', 'failed-grip']) {
    const game = new ClawGame(() => .999)
    if (mode === 'miss') { game.claw.x = OUTLET.x; game.claw.z = OUTLET.z }
    game.start(); finish(game)
    assert.equal(game.won, 0)
    assert.equal(game.ducks.filter(duck => duck.state === 'bed').length, DUCK_COUNT)
    assert.equal(game.claw.closure, 0)
    assert.equal(game.start(), true)
  }
})

test('winning removes a duck from the selectable bed and repeated grabs can continue', () => {
  const game = new ClawGame(() => 0)
  game.start(); finish(game)
  const won = game.ducks.find(duck => duck.state === 'won')
  assert.ok(won)
  game.start(); finish(game)
  assert.equal(game.won, 1)
  assert.equal(won.state, 'won')
  assert.equal(game.attempts, 2)
})

test('all 32 differently posed ducks can be won, after which a new cycle cannot start until restocking', () => {
  const game = new ClawGame(() => 0)
  for (const duck of game.ducks) {
    game.claw.x = duck.x; game.claw.z = duck.z
    assert.equal(game.start(), true)
    finish(game)
    assert.equal(duck.state, 'won')
  }
  assert.equal(game.won, DUCK_COUNT)
  assert.equal(game.remaining, 0)
  assert.equal(game.start(), false)
  const restocked = new ClawGame()
  assert.equal(restocked.remaining, DUCK_COUNT)
  assert.equal(restocked.start(), true)
})


test('the bed is densely stocked with varied headings and lying poses, while keeping the delivery well clear', () => {
  const game = new ClawGame()
  assert.equal(game.ducks.length, 32)
  assert.ok(game.ducks.filter(duck => Math.abs(duck.roll) > 1).length >= 10)
  assert.ok(new Set(game.ducks.map(duck => Math.round(duck.yaw * 10))).size > 20)
  for (const duck of game.ducks) {
    assert.ok(Math.abs(duck.x) > OUTLET.halfWidth || duck.z < OUTLET.back)
    assert.equal(duck.y, BED_Y + duckFloorOffset(duck.pitch, duck.roll, duck.scale))
  }
})

test('a lying duck is gripped at its own height and settles into the claw without an attachment jump', () => {
  const game = new ClawGame(() => 0)
  const duck = game.ducks.find(duck => Math.abs(duck.roll) > 1)
  game.claw.x = duck.x; game.claw.z = duck.z
  const original = { x: duck.x, y: duck.y, z: duck.z, pitch: duck.pitch, roll: duck.roll }
  game.start()
  while (game.phase !== 'lifting') game.step(1 / 120)
  assert.equal(game.held, duck)
  assert.ok(Math.abs(game.claw.y - original.y - GRIP_OFFSET) < 1e-8)
  for (const key of Object.keys(original)) assert.ok(Math.abs(duck[key] - original[key]) < 1e-8)
  tick(game, .7)
  assert.ok(Math.abs(duck.pitch) < .03 && Math.abs(duck.roll) < .03)
  finish(game)
  assert.equal(duck.state, 'won')
})

test('delivery stays central and travels through the lower cabinet before reaching the front', () => {
  const game = new ClawGame(() => 0)
  game.start()
  let samples = 0
  while (!game.won && game.time < 15) {
    game.step(1 / 240)
    const duck = game.ducks.find(duck => duck.state === 'chute')
    if (!duck) continue
    samples++
    assert.equal(duck.x, 0)
    if (duck.y > 1.05) assert.equal(duck.z, OUTLET.z)
    // At the front panel, the entire upright duck must fit inside its central opening.
    if (duck.z > 1.70 && duck.z < 1.86) {
      assert.ok(duck.y + .59 * duck.scale < 1.44)
      assert.ok(duck.y - .36 * duck.scale > .32)
    }
  }
  assert.ok(samples > 50)
  assert.equal(game.won, 1)
})

test('a won duck receives one centred showcase lasting exactly two seconds, without a repeat', () => {
  const game = new ClawGame(() => 0)
  game.start()
  while (!game.won && game.time < 15) game.step(1 / 120)
  const prize = game.visiblePrize
  assert.ok(prize)
  assert.equal(game.ducks[prize.duckId].state, 'won')
  game.step(PRIZE_SECONDS - .001)
  assert.deepEqual(game.visiblePrize, prize)
  game.step(.002)
  assert.equal(game.visiblePrize, null)
  tick(game, 3)
  assert.equal(game.visiblePrize, null)
})
