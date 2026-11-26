import test from 'node:test'
import assert from 'node:assert/strict'
import { cameraPointToScreen, FingerTracker, FINGERTIP_INDICES, WaterField } from '../src/water-touch.ts'

function hand(x, y = .5) {
  return Array.from({ length: 21 }, (_, i) => ({ x: x + (i % 5 - 2) * .01, y: y - i * .009 }))
}
function energy(field) { return field.current.reduce((sum, value) => sum + value * value, 0) }

test('all ten fingertips are tracked using the actual MediaPipe landmark indices', () => {
  const tracker = new FingerTracker(), left = hand(.25), right = hand(.75)
  const tips = tracker.update([left, right], 0)
  assert.equal(tips.length, 10)
  assert.equal(new Set(tips.map(tip => tip.id)).size, 10)
  for (let i = 0; i < 5; i++) {
    assert.equal(tips[i].x, left[FINGERTIP_INDICES[i]].x)
    assert.equal(tips[i + 5].y, right[FINGERTIP_INDICES[i]].y)
    assert.ok(tips[i].fresh)
    assert.deepEqual(tips[i].previous, { x: tips[i].x, y: tips[i].y })
  }
})

test('hand identity and wake continuity survive MediaPipe swapping its result order', () => {
  const tracker = new FingerTracker()
  const first = tracker.update([hand(.25), hand(.75)], 0)
  const next = tracker.update([hand(.76), hand(.26)], 33)
  assert.equal(next[0].id, first[5].id)
  assert.equal(next[5].id, first[0].id)
  assert.ok(next.every(tip => !tip.fresh))
  assert.equal(next[0].previous.x, first[5].x)
  assert.ok(next[0].x > first[5].x && next[0].x < hand(.76)[4].x)
})

test('lost, delayed, malformed or teleporting hands do not draw long false wakes', () => {
  const tracker = new FingerTracker()
  tracker.update([hand(.2)], 0)
  assert.equal(tracker.update([], 33).length, 0)
  assert.ok(tracker.update([hand(.7)], 66).every(tip => tip.fresh))
  assert.ok(tracker.update([hand(.71)], 400).every(tip => tip.fresh))
  assert.ok(tracker.update([hand(.1)], 433).every(tip => tip.fresh))
  assert.equal(tracker.update([[{ x: NaN, y: 0 }]], 466).length, 0)
  tracker.reset()
  assert.ok(tracker.update([hand(.1)], 500).every(tip => tip.fresh))
})

test('mirrored object-fit cover maps fingertips to the exact visible camera position in portrait and landscape', () => {
  assert.deepEqual(cameraPointToScreen({ x: .2, y: .3 }, 1280, 720, 1280, 720), { x: .8, y: .3 })
  assert.deepEqual(cameraPointToScreen({ x: .5, y: .5 }, 1280, 720, 390, 844), { x: .5, y: .5 })
  const cropped = cameraPointToScreen({ x: .1, y: .5 }, 1280, 720, 390, 844)
  assert.ok(cropped.x > 1)
  const landscape = cameraPointToScreen({ x: .5, y: .8 }, 720, 1280, 1200, 600)
  assert.ok(landscape.y > 1)
  assert.deepEqual(cameraPointToScreen({ x: .2, y: .3 }, 1280, 720, 1280, 720, false), { x: .2, y: .3 })
})

test('a fingertip displaces a hollow and raised rim, and the disturbance actually propagates', () => {
  const field = new WaterField(96, 96)
  field.stroke({ x: .5, y: .5 }, { x: .5, y: .5 }, 1, 2)
  assert.ok(field.current[48 * 96 + 48] < 0)
  const far = 48 * 96 + 65
  assert.equal(field.current[far], 0)
  for (let i = 0; i < 35; i++) field.step(1 / 90)
  assert.ok(Math.abs(field.current[far]) > .00001)
  assert.ok(field.current.some(value => value > 0))
})

test('continuous movement displaces the entire swept path and ten simultaneous touches remain stable and decay', () => {
  const field = new WaterField(128, 96)
  field.stroke({ x: .1, y: .5 }, { x: .9, y: .5 }, 1)
  assert.ok(Math.abs(field.current[48 * 128 + 64]) > .001)
  field.clear()
  for (let n = 0; n < 10; n++) {
    const point = { x: .1 + n % 5 * .2, y: .3 + Math.floor(n / 5) * .4 }
    field.stroke(point, point, 1)
  }
  for (let i = 0; i < 30; i++) field.step(1 / 60)
  const before = energy(field)
  assert.ok(before > 0)
  for (let i = 0; i < 900; i++) field.step(1 / 60)
  assert.ok(field.current.every(Number.isFinite))
  assert.ok(energy(field) < before * .05)
  field.clear()
  assert.equal(energy(field), 0)
})

test('the fixed simulation step gives the same water surface across render frame rates', () => {
  const a = new WaterField(64, 48), b = new WaterField(64, 48)
  for (const field of [a, b]) field.stroke({ x: .4, y: .4 }, { x: .5, y: .6 }, 1)
  for (let i = 0; i < 60; i++) a.step(1 / 60)
  for (let i = 0; i < 30; i++) b.step(1 / 30)
  assert.deepEqual(a.current, b.current)
})

test('optimized water preserves the original Float32 wave surface across ten moving fingers and mixed frame rates', async () => {
  const { createHash } = await import('node:crypto')
  const field = new WaterField(128, 96)
  const expected = new Map([
    [0, '13e8e67b8a8fddc8d65149e361dbf2a03ccfb8a66b52057368962917a145fe68'],
    [19, 'cf58b3e7771d9732d9777a6e5516f67a73d90c488ec80db0b4d1beb51bb1c439'],
    [59, 'ae0c432c276eb17d3b6895d893634fcc4530cb06138e1e5db260fb430eba5cf1'],
    [149, '6fedc73818fcb737f27dd58b7ff2fbbbd7bec458cb558a40d25f5b5818217008'],
    [299, 'cc04c050ad308fbb4913b10edcf207cf8c1aefec6cbc1c5beda2d2ec5ab860c5'],
  ])
  const hash = () => createHash('sha256').update(new Uint8Array(field.current.buffer)).digest('hex')
  for (let frame = 0; frame < 300; frame++) {
    if (frame % 3 === 0) for (let finger = 0; finger < 10; finger++) {
      const from = { x: .1 + finger % 5 * .17 + Math.sin((frame - 3) * .03 + finger) * .025, y: .25 + Math.floor(finger / 5) * .45 + Math.cos((frame - 3) * .02 + finger) * .025 }
      const to = { x: .1 + finger % 5 * .17 + Math.sin(frame * .03 + finger) * .025, y: .25 + Math.floor(finger / 5) * .45 + Math.cos(frame * .02 + finger) * .025 }
      field.stroke(from, to, .4 + finger * .05, finger % 2 ? 2.1 : 2.5)
    }
    field.step([1 / 60, 1 / 144, 1 / 30, 0][frame % 4])
    if (expected.has(frame)) assert.equal(hash(), expected.get(frame))
  }
  field.clear(); field.step(.005); field.stroke({ x: .001, y: .001 }, { x: .02, y: .03 }, 1); field.step(.021)
  assert.equal(hash(), '24f86e799edbd915ff8db7882d14140e765818dd345187aea1374d7b8ffdc166')
})

test('unchanged water requires no new GPU uploads, while a new touch or clear invalidates it', () => {
  const field = new WaterField(64, 48), first = field.revision
  for (let i = 0; i < 600; i++) field.step(1 / 60)
  assert.equal(field.revision, first); assert.equal(field.isPristine, true)
  field.stroke({ x: .5, y: .5 }, { x: .5, y: .5 }, 1)
  const touched = field.revision
  assert.ok(touched > first); assert.equal(field.isPristine, false)
  field.step(0); assert.equal(field.revision, touched)
  field.step(1 / 60); assert.ok(field.revision > touched)
  field.clear(); assert.equal(field.isPristine, true)
  const cleared = field.revision; field.step(1 / 60); assert.equal(field.revision, cleared)
})
