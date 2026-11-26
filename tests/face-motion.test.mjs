import test from 'node:test'
import assert from 'node:assert/strict'
import { gazeAt, followGaze, winkAt, WINK_DURATION } from '../src/face-motion.ts'

test('the face looks toward the pointer and stays within the circular expression range', () => {
  assert.deepEqual(gazeAt(100, 100, 100, 100, 50), { x: 0, y: 0 })
  assert.ok(gazeAt(500, 100, 100, 100, 50).x > 0)
  assert.ok(gazeAt(-500, 100, 100, 100, 50).x < 0)
  assert.ok(gazeAt(100, -500, 100, 100, 50).y < 0)
  const far = gazeAt(100000, -100000, 100, 100, 50)
  assert.ok(Math.hypot(far.x, far.y) <= 1.0000001)
  assert.ok(Number.isFinite(gazeAt(10, 20, 0, 0, 0).x))
})

test('gaze follows smoothly and reaches the same place at different frame rates', () => {
  const target = { x: .7, y: -.5 }
  const first = followGaze({ x: 0, y: 0 }, target, .016)
  assert.ok(first.x > 0 && first.x < target.x)
  assert.ok(first.y < 0 && first.y > target.y)
  let fast = { x: 0, y: 0 }, slow = { x: 0, y: 0 }
  for (let i = 0; i < 120; i++) fast = followGaze(fast, target, 1 / 120)
  for (let i = 0; i < 30; i++) slow = followGaze(slow, target, 1 / 30)
  assert.ok(Math.hypot(fast.x - slow.x, fast.y - slow.y) < 1e-9)
})

test('a wink closes one eye, holds briefly and fully reopens', () => {
  assert.equal(winkAt(-110), 0)
  assert.equal(winkAt(0), 0)
  assert.ok(winkAt(45) > 0 && winkAt(45) < 1)
  assert.equal(winkAt(100), 1)
  assert.ok(winkAt(250) > 0 && winkAt(250) < 1)
  assert.equal(winkAt(WINK_DURATION), 0)
  assert.equal(winkAt(WINK_DURATION + 10000), 0)
})

test('head turns visibly distort the eyes and smile without changing the neutral expression', async () => {
  const { expressionPose } = await import('../src/face-motion.ts')
  const neutral = expressionPose({ x: 0, y: 0 })
  const right = expressionPose({ x: 1, y: -.7 })
  const left = expressionPose({ x: -1, y: .7 })
  assert.equal(neutral.x, 0)
  assert.equal(neutral.scaleX, 1)
  assert.ok(right.x > 7 && left.x < -7)
  assert.ok(right.leftWidth < right.rightWidth)
  assert.ok(left.rightWidth < left.leftWidth)
  assert.ok(right.skew < 0 && left.skew > 0)
  assert.ok(right.smileLeftY !== right.smileRightY)
  const responsive = followGaze({ x: 0, y: 0 }, { x: 1, y: 0 }, .1)
  assert.ok(responsive.x > .8)
})
