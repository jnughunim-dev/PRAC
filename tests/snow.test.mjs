import test from 'node:test'
import assert from 'node:assert/strict'
import { PersonSurface, FrostField, SnowWorld, measureMouth } from '../src/snow-simulation.ts'
function flatSurface(world) {
  const mask = new Uint8Array(80 * 60)
  for (let y = 30; y < 60; y++) for (let x = 20; x < 60; x++) mask[y * 80 + x] = 1
  world.surface.update(mask, 80, 60); world.surface.configure(320, 240, 320, 240)
}
function flake(x = 160, y = 80) { return { x, y, vx: 0, vy: 35, radius: 2, phase: 0, age: 0, contact: false, layer: 0 } }
function tick(world, seconds) { for (let i = 0; i < Math.ceil(seconds * 120); i++) world.step(1 / 120) }

test('clouds drift, index contact starts snowfall, and holding a poke does not create unlimited retriggers', () => {
  const world = new SnowWorld(800, 600, () => .5), cloud = world.clouds[0]
  const x = cloud.x
  world.poke([{ x: cloud.x, y: cloud.y }])
  const until = cloud.until
  tick(world, 1)
  assert.notEqual(cloud.x, x); assert.ok(world.flakes.length >= 24)
  world.poke([{ x: cloud.x, y: cloud.y }]); assert.equal(cloud.until, until)
  world.poke([]); world.poke([{ x: cloud.x, y: cloud.y }]); assert.ok(cloud.until > until)
  world.reset(); assert.equal(world.flakes.length, 0); assert.equal(world.falling, false)
})

test('the segmentation distance field follows the full mirrored silhouette and limb gaps', () => {
  const surface = new PersonSurface(), mask = new Uint8Array(80 * 60)
  for (let y = 20; y < 60; y++) for (let x = 20; x < 60; x++) if (!(x > 36 && x < 43 && y < 35)) mask[y * 80 + x] = 1
  surface.update(mask, 80, 60); surface.configure(320, 240, 320, 240)
  const result = { distance: 0, nx: 0, ny: 0 }
  assert.ok(surface.sample(120, 60, result).distance > 0)
  assert.ok(surface.sample(120, 100, result).distance < 0)
  assert.ok(surface.sample(160, 100, result).distance > 0, 'a gap between limbs remains open')
  surface.sample(120, 77, result); assert.ok(result.ny < -.9)
  surface.sample(245, 160, result); assert.ok(result.nx > .9)
  surface.clear(); assert.ok(surface.sample(120, 100, result).distance > 1000)
})

test('gravity and friction settle snow on a person, and a moving or missing person releases it', () => {
  const world = new SnowWorld(320, 240, () => .5); flatSurface(world)
  world.flakes.push(flake()); tick(world, 3)
  const p = world.flakes[0]
  assert.ok(p.contact); assert.ok(p.y > 114 && p.y < 117); assert.ok(Math.abs(p.vy) < 4)
  const y = p.y
  world.surface.clear(); tick(world, .5)
  assert.equal(p.contact, false); assert.ok(p.y > y + 10)
})

test('snow collides with other snow and builds several supported layers instead of overlapping on the body', () => {
  const world = new SnowWorld(320, 240, () => .5); flatSurface(world)
  for (let n = 0; n < 20; n++) { const p = flake(155 + n % 5 * 2, 60); p.phase = n; world.flakes.push(p); tick(world, .5) }
  tick(world, 3)
  assert.ok(world.flakes.filter(p => p.contact).length >= 15)
  assert.ok(Math.max(...world.flakes.map(p => p.layer)) >= 3)
  assert.ok(Math.min(...world.flakes.map(p => p.y)) < 108)
  assert.ok(Math.max(...world.flakes.map(p => p.y)) < 117)
  world.surface.clear(); tick(world, 1)
  assert.ok(world.flakes.every(p => !p.contact))
})

test('snow is deflected from a steep body edge and gravity pulls it off rather than gluing it to skin', () => {
  const world = new SnowWorld(320, 240, () => .5); flatSurface(world)
  const p = flake(79, 150); p.vx = 15; world.flakes.push(p)
  tick(world, .8)
  assert.ok(p.y > 170); assert.equal(p.contact, false)
})

test('mouth opening is measured in camera pixel proportions and disappears when the face is lost', () => {
  const points = Array.from({ length: 478 }, () => ({ x: .5, y: .5 }))
  points[61] = { x: .4, y: .5 }; points[291] = { x: .6, y: .5 }
  points[13] = { x: .5, y: .49 }; points[14] = { x: .5, y: .51 }
  assert.ok(measureMouth(points, 1280, 720).open < .2)
  points[13].y = .44; points[14].y = .56
  assert.ok(measureMouth(points, 1280, 720).open > .2)
  assert.equal(measureMouth(undefined, 1280, 720), null)
})

test('breath blooms around the mouth, wiping draws a clear continuous line, and condensation slowly evaporates', () => {
  const frost = new FrostField(160, 120)
  for (let i = 0; i < 90; i++) { frost.breathe({ x: .5, y: .55 }, .09, 1 / 60, 4 / 3); frost.step(1 / 60) }
  const center = 60 * 160 + 80, before = frost.density[center]
  assert.ok(before > .4)
  frost.wipe({ x: .3, y: .5 }, { x: .7, y: .5 }, .025, 4 / 3); frost.step(0)
  assert.ok(frost.density[center] < before * .05)
  const drawing = frost.density[center]
  frost.breathe({ x: .5, y: .55 }, .09, .1, 4 / 3)
  assert.ok(frost.density[center] <= drawing + .001, 'fresh breath does not immediately paint over a drawing')
  const total = frost.density.reduce((sum, n) => sum + n, 0)
  for (let i = 0; i < 1200; i++) frost.step(1 / 60)
  assert.ok(frost.density.reduce((sum, n) => sum + n, 0) < total * .05)
  frost.clear(); assert.ok(frost.pixels.every(n => n === 0))
})

test('particle count remains bounded through continuous snowfall and reset clears every active cloud', () => {
  const world = new SnowWorld(800, 600, () => .5)
  world.clouds.forEach(cloud => { cloud.until = 100 })
  tick(world, 20)
  assert.ok(world.flakes.length <= 1200)
  assert.ok(world.flakes.every(p => [p.x, p.y, p.vx, p.vy].every(Number.isFinite)))
  world.reset(); assert.equal(world.flakes.length, 0); assert.ok(world.clouds.every(c => c.until === 0))
})
