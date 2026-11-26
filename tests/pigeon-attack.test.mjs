import test from 'node:test'
import assert from 'node:assert/strict'
import { ChickenWorld, PigeonFlock, PigeonReturnScroll, RaisedHandMotion, foregroundMotion, measurePigeonHead, pigeonLayout, pigeonStack } from '../src/pigeon-attack.ts'

function tick(flock, seconds, { present = true, moving = false, wave = false, fps = 60 } = {}) {
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    flock.observe(present, moving, wave)
    flock.step(1 / fps)
  }
}
const head = { x: .5, y: .2, width: .2, height: .25, chin: .5 }
const hand = (x = .3, y = .3) => Array.from({ length: 21 }, (_, i) => ({ x: x + i % 3 * .005, y: y - i * .002 }))

test('a stationary person receives exactly one pigeon every three seconds, capped at ten', () => {
  const flock = new PigeonFlock()
  tick(flock, 2.9); assert.equal(flock.birds.length, 0)
  tick(flock, .1); assert.equal(flock.birds.length, 1)
  tick(flock, 3); assert.equal(flock.birds.length, 2)
  tick(flock, 80); assert.equal(flock.birds.length, 10)
  assert.equal(new Set(flock.birds.map(bird => bird.id)).size, 10)
  assert.equal(flock.progress, 1)
})

test('body motion restarts the complete wait and does not itself scatter perched birds', () => {
  const flock = new PigeonFlock()
  tick(flock, 5); assert.equal(flock.birds.length, 1)
  tick(flock, .1, { moving: true }); assert.equal(flock.stillFor, 0)
  tick(flock, 2.9); assert.equal(flock.birds.length, 1)
  tick(flock, .5); assert.equal(flock.birds.length, 2)
})

test('no person or stale tracking never accumulates idle time, and a missing person releases the flock', () => {
  const flock = new PigeonFlock()
  tick(flock, 10, { present: false }); assert.equal(flock.birds.length, 0)
  tick(flock, 3.4); assert.equal(flock.birds.length, 1)
  tick(flock, 2, { present: false }); assert.equal(flock.birds.length, 0); assert.equal(flock.flying.length, 1)
  flock.reset(); flock.observe(true, false, false)
  for (let i = 0; i < 600; i++) flock.step(1 / 60)
  assert.equal(flock.birds.length, 0); assert.equal(flock.stillFor, 0)
})

test('a wave sends the entire stack into staggered flight, cleans it up and permits a fresh three-second wait', () => {
  const flock = new PigeonFlock()
  tick(flock, 9); assert.equal(flock.birds.length, 3)
  flock.observe(true, true, true)
  assert.equal(flock.birds.length, 0); assert.equal(flock.flying.length, 3)
  assert.deepEqual(flock.flying.map(bird => bird.level), [0, 1, 2])
  assert.ok(flock.flying[2].departure > flock.flying[0].departure)
  tick(flock, 2.6); assert.equal(flock.flying.length, 0); assert.equal(flock.birds.length, 0)
  tick(flock, 3); assert.equal(flock.birds.length, 1)
  flock.reset(); assert.equal(flock.birds.length, 0); assert.equal(flock.flying.length, 0); assert.equal(flock.progress, 0)
})

test('render frame rate does not change the three-second schedule; pauses do not catch up in the background', () => {
  for (const fps of [30, 60, 144]) {
    const flock = new PigeonFlock()
    tick(flock, 12, { fps }); assert.equal(flock.birds.length, 4)
    tick(flock, 2, { fps }); flock.pause()
    flock.step(100); assert.equal(flock.birds.length, 4); assert.equal(flock.stillFor, 0)
    tick(flock, 2.9, { fps }); assert.equal(flock.birds.length, 4)
    tick(flock, .2, { fps }); assert.equal(flock.birds.length, 5)
  }
})

test('raised moving hands scare birds, while resting hands, low hands and first detections do not', () => {
  const motion = new RaisedHandMotion()
  assert.equal(motion.update([hand()], head, 0), false)
  assert.equal(motion.update([hand()], head, 100), false)
  assert.equal(motion.update([hand(.33)], head, 200), true)
  motion.reset()
  assert.equal(motion.update([hand(.3, .9)], head, 300), false)
  assert.equal(motion.update([hand(.34, .9)], head, 400), false)
  assert.equal(motion.update([hand(.38, .9)], null, 500), false)
})

test('hand result reordering, loss, teleporting, delays and malformed landmarks do not invent waves', () => {
  const motion = new RaisedHandMotion()
  motion.update([hand(.2), hand(.8)], head, 0)
  assert.equal(motion.update([hand(.8), hand(.2)], head, 100), false)
  assert.equal(motion.update([], head, 200), false)
  assert.equal(motion.update([hand(.5)], head, 300), false)
  assert.equal(motion.update([hand(.8)], head, 400), false)
  assert.equal(motion.update([hand(.83)], head, 900), false)
  assert.equal(motion.update([[{ x: NaN, y: .1 }]], head, 1000), false)
})

test('foreground motion ignores background changes and global exposure but detects body and silhouette movement', () => {
  const mask = new Uint8Array(32).fill(255), old = new Uint8ClampedArray(32 * 4).fill(100)
  const exposed = new Uint8ClampedArray(32 * 4).fill(120)
  assert.equal(foregroundMotion(exposed, old, mask, mask), 0)
  const moved = old.slice(); for (let i = 0; i < 16 * 4; i++) moved[i] = 200
  assert.ok(foregroundMotion(moved, old, mask, mask) > .1)
  const empty = new Uint8Array(32)
  assert.equal(foregroundMotion(moved, old, empty, empty), 0)
  assert.ok(foregroundMotion(old, old, empty, mask) > .1)
  assert.equal(foregroundMotion(old, null, mask, null), 0)
})

test('face measurements reject missing data and provide a crown anchor above the forehead', () => {
  assert.equal(measurePigeonHead(undefined), null)
  assert.equal(measurePigeonHead([]), null)
  const points = Array.from({ length: 478 }, () => ({ x: .5, y: .5 }))
  points[10] = { x: .5, y: .25 }; points[152] = { x: .5, y: .55 }
  points[234] = { x: .4, y: .4 }; points[454] = { x: .6, y: .4 }
  const result = measurePigeonHead(points)
  assert.equal(result.x, .5); assert.ok(result.y < .25); assert.equal(result.chin, .55)
  points[10].x = NaN; assert.equal(measurePigeonHead(points), null)
})

test('ten pigeons extend the scrollable scene upward without shrinking birds on desktop or mobile', () => {
  for (const [w, h] of [[1446, 806], [390, 844], [844, 390]]) {
    const single = pigeonLayout(w, h, 1), full = pigeonLayout(w, h, 10)
    assert.equal(single.birdWidth, full.birdWidth)
    assert.ok(full.worldHeight > h)
    const top = Math.min(...pigeonStack(w, h, 10).map(pose => pose.y - pose.size * (.94 * Math.cos(pose.angle) + .5 * Math.abs(Math.sin(pose.angle))))) + full.extension
    assert.ok(Math.abs(top - h * .09) < 1e-6)
  }
})

test('perched birds vary their size, facing and lean while keeping their feet close to each supporting crown', () => {
  const poses = pigeonStack(1446, 806, 10)
  assert.equal(new Set(poses.map(p => p.facing)).size, 2)
  assert.ok(new Set(poses.map(p => p.size)).size > 2)
  for (let i = 1; i < poses.length; i++) {
    const p = poses[i], below = poses[i - 1]
    assert.ok(p.y < below.y)
    assert.ok(Math.abs(p.x - below.x) < below.size * .16)
    assert.ok((below.y - p.y) / below.size > .83 && (below.y - p.y) / below.size < .87)
    assert.ok(Math.abs(p.angle) < .04)
  }
})

const personBounds = (w, h) => ({ left: w * .39, right: w * .61, top: h * .68, centerX: w * .5 })
function chickenTick(world, seconds, fps = 60) { for (let i = 0; i < Math.round(seconds * fps); i++) world.step(1 / fps) }

test('lightning becomes available only after all ten pigeons land and transforms exactly ten birds once', () => {
  const flock = new PigeonFlock(), bounds = personBounds(1446, 806)
  tick(flock, 27); assert.equal(flock.canStrike, false); assert.equal(flock.strike(1446, 806, bounds), false)
  tick(flock, 3); assert.equal(flock.birds.length, 10); assert.equal(flock.canStrike, false)
  tick(flock, 1.4); assert.equal(flock.canStrike, true)
  assert.equal(flock.strike(1446, 806, bounds), true)
  assert.equal(flock.birds.length, 0); assert.equal(flock.chickens.pieces.length, 10)
  assert.equal(flock.transforming, true); assert.equal(flock.stackSize, 10)
  assert.equal(flock.strike(1446, 806, bounds), false); assert.equal(flock.chickens.pieces.length, 10)
  tick(flock, 2.9)
  assert.equal(flock.chickens.pieces.length, 10, 'chicken piles remain until three seconds after lightning')
  assert.equal(flock.chickens.dropping, false)
  tick(flock, 1.1); assert.equal(flock.transforming, false); assert.equal(flock.stackSize, 0)
  assert.equal(flock.chickens, null, 'the entire pile leaves through the lower edge')
  flock.reset(); assert.equal(flock.chickens, null); assert.equal(flock.transforming, false)
})

test('drumsticks tumble to both sides of the person and settle in supported, non-overlapping piles', () => {
  for (const [w, h] of [[1446, 806], [390, 844]]) {
    const bounds = personBounds(w, h), world = new ChickenWorld(w, h, bounds)
    world.launch(pigeonStack(w, h, 10)); chickenTick(world, 2.8)
    assert.equal(world.pieces.length, 10)
    assert.ok(world.pieces.some(p => p.x < bounds.left)); assert.ok(world.pieces.some(p => p.x > bounds.right))
    for (const p of world.pieces) {
      assert.ok([p.x, p.y, p.vx, p.vy, p.angle].every(Number.isFinite))
      assert.ok(p.x >= p.radius - .01 && p.x <= w - p.radius + .01)
      assert.ok(p.y <= h * .955 - p.radius + .01)
      assert.ok(p.x + p.radius <= bounds.left + .01 || p.x - p.radius >= bounds.right - .01)
      assert.ok(Math.abs(p.vy) < 30, 'landed pieces stop bouncing')
    }
    for (let i = 0; i < world.pieces.length; i++) for (let j = i + 1; j < world.pieces.length; j++) {
      const a = world.pieces[i], b = world.pieces[j]
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.radius + b.radius - 2, 'pieces retain separate collision volumes')
    }
    assert.ok(Math.max(...world.pieces.map(p => p.y)) - Math.min(...world.pieces.map(p => p.y)) > world.pieces[0].radius, 'pieces stack into multiple layers')
  }
})

test('chicken physics is stable across display rates and resizing preserves a bounded pile', () => {
  for (const fps of [30, 60, 144]) {
    const world = new ChickenWorld(1446, 806, personBounds(1446, 806))
    world.launch(pigeonStack(1446, 806, 10)); chickenTick(world, 2, fps)
    world.resize(390, 844, personBounds(390, 844)); chickenTick(world, .8, fps)
    assert.equal(world.pieces.length, 10)
    for (const p of world.pieces) assert.ok(p.x >= 0 && p.x <= 390 && p.y <= 844 && Number.isFinite(p.angle))
  }
})

test('the pile stays for three seconds, then visibly falls through the floor before being removed', () => {
  for (const fps of [30, 60, 144]) {
    const world = new ChickenWorld(1446, 806, personBounds(1446, 806))
    world.launch(pigeonStack(1446, 806, 10)); chickenTick(world, 2.9, fps)
    assert.equal(world.pieces.length, 10); assert.equal(world.dropping, false)
    const positions = new Map(world.pieces.map(p => [p.id, p.y]))
    chickenTick(world, .25, fps)
    assert.equal(world.dropping, true); assert.equal(world.finished, false)
    assert.ok(world.pieces.every(p => p.y > positions.get(p.id) && p.vy > 130))
    assert.ok(world.pieces.some(p => p.y > 806 * .955), 'drumsticks pass through the old floor')
    chickenTick(world, 1, fps); assert.equal(world.pieces.length, 0); assert.equal(world.finished, true)
  }
})

test('pigeons and their wait timer restart only after every chicken has cleared the screen', () => {
  for (const [w, h] of [[1446, 806], [390, 844]]) {
    const flock = new PigeonFlock()
    tick(flock, 31.4); flock.strike(w, h, personBounds(w, h))
    let frames = 0
    while (flock.chickens && frames++ < 360) {
      tick(flock, 1 / 60)
      assert.equal(flock.birds.length, 0); assert.equal(flock.stillFor, 0)
      assert.equal(flock.progress, 0, 'the next wait does not run behind the chicken animation')
    }
    assert.equal(flock.chickens, null); assert.ok(frames > 180 && frames < 300)
    tick(flock, 2.9); assert.equal(flock.birds.length, 0)
    tick(flock, .1); assert.equal(flock.birds.length, 1)
  }
})

test('falling chickens clear after resize or tracking loss and do not accumulate between rounds', () => {
  const flock = new PigeonFlock(), bounds = personBounds(1446, 806)
  for (let round = 0; round < 3; round++) {
    tick(flock, 32); assert.equal(flock.canStrike, true); flock.strike(1446, 806, bounds)
    assert.equal(flock.chickens.pieces.length, 10)
    tick(flock, 3.1, { present: false })
    flock.chickens.resize(390, 844, personBounds(390, 844))
    assert.equal(flock.chickens.dropping, true)
    tick(flock, 2, { present: false }); assert.equal(flock.chickens, null); assert.equal(flock.birds.length, 0)
  }
})

test('scattering a tall tower returns to the person within half a second while the birds are still flying', () => {
  for (const fps of [30, 60, 144]) for (const [width, height] of [[1446, 806], [390, 844]]) {
    const flock = new PigeonFlock(), camera = new PigeonReturnScroll()
    tick(flock, 30, { fps }); assert.equal(flock.birds.length, 10)
    const { extension, headY } = pigeonLayout(width, height, 10)
    flock.scatter(); camera.start(0)
    let offset = 0, previous = 0
    for (let i = 0; i < Math.ceil(.45 * fps); i++) {
      tick(flock, 1 / fps, { fps })
      const next = camera.step(1 / fps, extension)
      if (next !== null) offset = next
      assert.ok(offset >= previous && offset <= extension, 'scroll returns monotonically without overshoot')
      previous = offset
    }
    assert.equal(offset, extension)
    assert.ok(Math.abs(headY + extension - offset - headY) < 1e-8, 'person returns to their original viewport position')
    assert.equal(flock.flying.length, 10, 'scroll finishes during the flight, not after it')
    assert.equal(camera.step(1 / fps, extension), null, 'manual scrolling is available after the return')
  }
})

test('returning from a partially scrolled tower follows changing scene height and can be reset', () => {
  const camera = new PigeonReturnScroll()
  camera.start(450)
  const halfway = camera.step(.21, 900)
  assert.ok(halfway > 450 && halfway < 900)
  assert.equal(camera.step(.21, 1000), 1000)
  camera.start(1000); assert.equal(camera.step(.42, 1000), 1000)
  camera.start(0); assert.equal(camera.step(.42, 0), 0)
  camera.start(0); camera.reset(); assert.equal(camera.step(.1, 1000), null)
})
