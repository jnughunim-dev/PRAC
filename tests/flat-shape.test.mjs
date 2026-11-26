import test from 'node:test'
import assert from 'node:assert/strict'
import { shapePoints, bodyOutline, createMeltShape, morphAt, motionImpact, BURST_DURATION } from '../src/flat-shape.ts'
import { eyeOutline } from '../src/face-motion.ts'

test('the starting outline is a centered circle and both states share the same point topology', () => {
  const circle = shapePoints(0), melted = shapePoints(1)
  assert.equal(circle.length, 32)
  assert.equal(circle.length, melted.length)
  for (const point of circle) assert.ok(Math.abs(Math.hypot(point.x - 50, point.y - 50) - 50) < 1e-9)
  assert.ok(melted.some(point => point.x > 100))
  assert.ok(melted.some(point => point.y > 100))
})

test('every intermediate frame is one valid uninterrupted outline, including the loop openings', () => {
  const commandCount = path => (path.match(/C/g) ?? []).length
  const count = commandCount(bodyOutline(0))
  for (let t = 0; t <= 1; t += .01) {
    const path = bodyOutline(t)
    assert.ok(!path.includes('NaN') && !path.includes('Infinity'))
    assert.equal(commandCount(path), count)
    assert.equal((path.match(/M/g) ?? []).length, 3)
    assert.ok(shapePoints(t).every(p => p.x >= -10 && p.x <= 120 && p.y >= -15 && p.y <= 115))
  }
  assert.equal(bodyOutline(-1), bodyOutline(0))
  assert.equal(bodyOutline(2), bodyOutline(1))
})

test('reversing during a morph starts at the current shape and restores the exact circle', () => {
  const progress = morphAt(0, 1, 320, 950)
  assert.equal(bodyOutline(morphAt(progress, 0, 0, 400)), bodyOutline(progress))
  assert.equal(bodyOutline(morphAt(progress, 0, 400, 400)), bodyOutline(0))
})

test('the eyelid changes its own contour and completely restores the original eye', () => {
  const open = eyeOutline(36, 0)
  const closed = eyeOutline(36, 1)
  assert.notEqual(open, closed)
  assert.equal(eyeOutline(36, -1), open)
  assert.equal(eyeOutline(36, 2), closed)
  assert.ok(!eyeOutline(63, .5).includes('NaN'))
})

test('the paint burst expands immediately and settles in less than half a second', () => {
  assert.ok(BURST_DURATION < 500)
  assert.ok(morphAt(0, 1, 90, BURST_DURATION) > .65)
  assert.ok(morphAt(0, 1, 180, BURST_DURATION) > .9)
  assert.equal(morphAt(0, 1, BURST_DURATION, BURST_DURATION), 1)
  for (let elapsed = 0; elapsed <= BURST_DURATION; elapsed += 5) {
    const progress = morphAt(0, 1, elapsed, BURST_DURATION)
    const impact = motionImpact(elapsed / BURST_DURATION, 0, true)
    assert.ok(!bodyOutline(progress, impact).includes('NaN'))
    assert.ok(shapePoints(progress, impact).every(p => p.x >= -14 && p.x <= 116 && p.y >= -14 && p.y <= 114))
  }
})

test('reversal preserves the splattered silhouette and settles without an impact', () => {
  const progress = morphAt(0, 1, 100, BURST_DURATION)
  const impact = motionImpact(100 / BURST_DURATION, 0, true)
  assert.equal(bodyOutline(morphAt(progress, 0, 0, 440), motionImpact(0, impact, false)), bodyOutline(progress, impact))
  assert.equal(motionImpact(1, impact, false), 0)

})

function seeded(seed) {
  return () => { seed = seed * 16807 % 2147483647; return (seed - 1) / 2147483646 }
}

test('each burst has a distinct stable contour while every variant restores the same circle', () => {
  const paths = new Set()
  for (let seed = 1; seed <= 48; seed++) {
    const shape = createMeltShape(seeded(seed))
    const path = bodyOutline(1, 0, shape)
    paths.add(path)
    assert.equal(bodyOutline(1, 0, shape), path)
    assert.equal(bodyOutline(0, 0, shape), bodyOutline(0))
    assert.deepEqual(createMeltShape(seeded(seed)), shape)
    for (let step = 0; step <= 20; step++) {
      const progress = step / 20
      assert.ok(!bodyOutline(progress, 0, shape).includes('NaN'))
      assert.ok(shapePoints(progress, 1, shape).every(p => p.x >= -14 && p.x <= 116 && p.y >= -14 && p.y <= 114))
    }
  }
  assert.equal(paths.size, 48)
})

test('reversing a randomized burst retains its current silhouette and exact circle endpoint', () => {
  const shape = createMeltShape(seeded(71))
  const progress = morphAt(0, 1, 100, BURST_DURATION)
  const impact = motionImpact(100 / BURST_DURATION, 0, true)
  assert.equal(bodyOutline(morphAt(progress, 0, 0, 440), motionImpact(0, impact, false), shape), bodyOutline(progress, impact, shape))
  assert.equal(bodyOutline(morphAt(progress, 0, 440, 440), 0, shape), bodyOutline(0))
})
