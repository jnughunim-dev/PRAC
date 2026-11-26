import test from 'node:test'
import assert from 'node:assert/strict'
import { chargePower, samplePath, createBurst } from '../src/fireworks.ts'

test('holding increases burst size and stops growing after three seconds', () => {
  assert.ok(chargePower(100) < chargePower(1200))
  assert.ok(chargePower(1200) < chargePower(3000))
  assert.equal(chargePower(3000), chargePower(60000))
  assert.equal(chargePower(-10), chargePower(0))
})

test('a bent drag follows both legs and includes its beginning and end', () => {
  const route = samplePath([{ x: 0, y: 0 }, { x: 96, y: 0 }, { x: 96, y: 96 }])
  assert.deepEqual(route, [{ x: 0, y: 0 }, { x: 48, y: 0 }, { x: 96, y: 0 }, { x: 96, y: 48 }, { x: 96, y: 96 }])
})

test('event frequency does not change spacing along a drag', () => {
  const sparse = samplePath([{ x: 0, y: 0 }, { x: 240, y: 0 }])
  const dense = samplePath(Array.from({ length: 241 }, (_, x) => ({ x, y: 0 })))
  assert.deepEqual(dense, sparse)
})

test('a very long path stays bounded and preserves its endpoints', () => {
  const route = samplePath([{ x: 0, y: 0 }, { x: 100000, y: 0 }])
  assert.equal(route.length, 45)
  assert.deepEqual(route[0], { x: 0, y: 0 })
  assert.deepEqual(route.at(-1), { x: 100000, y: 0 })
})

test('empty, stationary and repeated points never generate invalid positions', () => {
  assert.deepEqual(samplePath([]), [])
  assert.deepEqual(samplePath([{ x: 5, y: 5 }, { x: 5, y: 5 }]), [{ x: 5, y: 5 }])
  const route = samplePath([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 100, y: 100 }])
  assert.ok(route.every(point => Number.isFinite(point.x) && Number.isFinite(point.y)))
})

test('star bursts originate at the selected point, and holds create larger bursts', () => {
  const tap = createBurst({ x: 123, y: 456 }, chargePower(0), 1)
  const hold = createBurst({ x: 123, y: 456 }, chargePower(3000), 1)
  assert.ok(tap.every(p => p.x === 123 && p.y === 456 && Number.isFinite(p.vx) && Number.isFinite(p.vy)))
  assert.ok(hold.length > tap.length)
  assert.ok(Math.max(...hold.map(p => Math.hypot(p.vx, p.vy))) > Math.max(...tap.map(p => Math.hypot(p.vx, p.vy))))
  assert.ok(createBurst({ x: 123, y: 456 }, 3, 1, true).length < hold.length)
})

test('every burst has exactly five star tips and the geometry never changes randomly', () => {
  const burst = createBurst({ x: 0, y: 0 }, 2.5, 1)
  const again = createBurst({ x: 0, y: 0 }, 2.5, 1)
  const radii = burst.map(p => Math.hypot(p.vx, p.vy))
  const tips = radii.flatMap((radius, i) => radius > radii[(i - 1 + radii.length) % radii.length] + 1e-8 && radius > radii[(i + 1) % radii.length] + 1e-8 ? [i] : [])
  const valleys = radii.filter((radius, i) => radius < radii[(i - 1 + radii.length) % radii.length] - 1e-8 && radius < radii[(i + 1) % radii.length] - 1e-8)
  assert.equal(tips.length, 5)
  assert.equal(valleys.length, 5)
  assert.ok(Math.abs(burst[0].vx) < 1e-8 && burst[0].vy < 0)
  assert.deepEqual(burst.map(p => [p.vx, p.vy]), again.map(p => [p.vx, p.vy]))
})
