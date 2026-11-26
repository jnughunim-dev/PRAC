import test from 'node:test'
import assert from 'node:assert/strict'
import { blackHoleState, BLACK_HOLE_DURATION, REDUCED_BLACK_HOLE_DURATION } from '../src/black-hole.ts'

test('black hole begins as readable text, disappears into the center, and completely recovers', () => {
  assert.deepEqual(blackHoleState(0), { pull: 0, baseAlpha: 1, particleAlpha: 0, done: false })
  const collapsed = blackHoleState(1700)
  assert.equal(collapsed.pull, 1)
  assert.equal(collapsed.baseAlpha, 0)
  assert.equal(collapsed.particleAlpha, 0)
  assert.deepEqual(blackHoleState(BLACK_HOLE_DURATION), { pull: 0, baseAlpha: 1, particleAlpha: 0, done: true })
  assert.deepEqual(blackHoleState(60000), blackHoleState(BLACK_HOLE_DURATION))
})

test('particles converge then return smoothly, regardless of frame rate', () => {
  assert.ok(blackHoleState(400).pull < blackHoleState(1000).pull)
  assert.ok(blackHoleState(2300).pull > blackHoleState(3000).pull)
  assert.ok(blackHoleState(500).particleAlpha > 0)
  assert.ok(blackHoleState(2700).particleAlpha > 0)
  for (let time = -100; time <= 4500; time += 7) {
    const state = blackHoleState(time)
    for (const key of ['pull', 'baseAlpha', 'particleAlpha']) assert.ok(state[key] >= 0 && state[key] <= 1)
  }
})

test('reduced motion uses a short dimming effect without spatial movement', () => {
  assert.equal(blackHoleState(REDUCED_BLACK_HOLE_DURATION / 2, true).pull, 0)
  assert.equal(blackHoleState(REDUCED_BLACK_HOLE_DURATION / 2, true).particleAlpha, 0)
  assert.equal(blackHoleState(REDUCED_BLACK_HOLE_DURATION, true).baseAlpha, 1)
  assert.equal(blackHoleState(REDUCED_BLACK_HOLE_DURATION, true).done, true)
})

test('vortex grains detach from their own glyph positions and fully restore', async () => {
  const { vortexParticle } = await import('../src/black-hole.ts')
  const origin = { x: 110, y: 90 }
  const seed = { latitude: .45, longitude: 1.3, shell: .9, delay: 80, driftX: 12, driftY: -8 }
  const start = vortexParticle(origin, seed, 0, 800, 500)
  const end = vortexParticle(origin, seed, BLACK_HOLE_DURATION, 800, 500)
  assert.equal(start.x, origin.x)
  assert.equal(start.y, origin.y)
  assert.equal(start.released, 0)
  assert.equal(end.x, origin.x)
  assert.equal(end.y, origin.y)
  assert.equal(end.released, 0)
  const center = vortexParticle(origin, seed, 1700, 800, 500)
  assert.equal(center.x, 400)
  assert.equal(center.y, 250)
  assert.equal(center.alpha, 0)
})

test('independent grains form a 3D globe, then shrink on spiral paths', async () => {
  const { vortexParticle } = await import('../src/black-hole.ts')
  const origin = { x: 80, y: 200 }
  const seeds = Array.from({ length: 160 }, (_, i) => ({
    latitude: Math.asin(2 * (i + .5) / 160 - 1), longitude: i * 2.399963,
    shell: .9, delay: i % 180, driftX: 7, driftY: -5,
  }))
  const globe = seeds.map(seed => vortexParticle(origin, seed, 950, 800, 500))
  const core = seeds.map(seed => vortexParticle(origin, seed, 1300, 800, 500))
  const extent = points => Math.max(...points.map(p => p.x)) - Math.min(...points.map(p => p.x))
  assert.ok(extent(globe) > 150)
  assert.ok(extent(core) < extent(globe) * .4)
  assert.ok(Math.max(...globe.map(p => p.depthScale)) - Math.min(...globe.map(p => p.depthScale)) > .4)
  assert.ok(Math.max(...globe.map(p => p.alpha)) - Math.min(...globe.map(p => p.alpha)) > .3)
  assert.ok(globe.every(p => Number.isFinite(p.x) && Number.isFinite(p.y) && p.released === 1))
  const a = vortexParticle(origin, seeds[80], 950, 800, 500)
  const b = vortexParticle(origin, seeds[80], 1100, 800, 500)
  assert.ok(Math.abs((a.x - 400) * (b.y - 250) - (a.y - 250) * (b.x - 400)) > 10)
})
