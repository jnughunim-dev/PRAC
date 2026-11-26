import test from 'node:test'
import assert from 'node:assert/strict'
import { FeedBurst, PigeonFlock, PigeonTakeoff, pigeonIntroPose } from '../src/pigeon-attack.ts'
import { updatePersonMask } from '../src/person-mask.ts'

function tick(flock, seconds, fps, present = true) {
  for (let i = 0; i < Math.round(seconds * fps); i++) { flock.observe(present, true, false); flock.step(1 / fps) }
}
test('feed attracts ten pigeons every 0.3 seconds across display rates, then restores the normal interval', () => {
  for (const fps of [30, 60, 144]) {
    const flock = new PigeonFlock(); flock.feed()
    tick(flock, .2, fps); assert.equal(flock.birds.length, 0)
    tick(flock, 2.81, fps); assert.equal(flock.birds.length, 10)
    for (let i = 0; i < 10; i++) assert.ok(Math.abs(flock.birds[i].born - (i + 1) * .3) <= 1 / fps + 1e-8)
    assert.equal(flock.interval, 3); assert.equal(flock.feeding, false)
    tick(flock, 1.4, fps); assert.equal(flock.canStrike, true)
  }
})
test('feeding waits for tracking, waves cancel it, and chicken exit still precedes new arrivals', () => {
  const flock = new PigeonFlock(); flock.feed(); tick(flock, 3, 60, false)
  assert.equal(flock.birds.length, 0)
  tick(flock, 3.4, 60); assert.equal(flock.birds.length, 10)
  tick(flock, 1.4, 60); assert.equal(flock.canStrike, true)
  flock.strike(1446, 806, { left: 550, right: 880, top: 550, centerX: 723 }); flock.feed()
  tick(flock, 3, 60); assert.equal(flock.birds.length, 0); assert.ok(flock.chickens)
  let frames = 0
  while (flock.chickens && frames++ < 180) { tick(flock, 1 / 60, 60); assert.equal(flock.birds.length, 0) }
  assert.equal(flock.chickens, null)
  tick(flock, .3, 60); assert.equal(flock.birds.length, 1)
  flock.observe(true, true, true); assert.equal(flock.feeding, false); assert.equal(flock.birds.length, 0)
  assert.equal(flock.flying.length, 1); assert.equal(flock.interval, 3)
})
test('grain bursts scatter, remain bounded under repeated taps, and vanish completely within one second', () => {
  for (const fps of [30, 60, 144]) {
    const feed = new FeedBurst(); feed.scatter()
    const first = feed.grains.map(p => ({ x: p.x, y: p.y }))
    feed.step(.1); assert.ok(feed.grains.some((p, i) => p.x !== first[i].x || p.y !== first[i].y))
    for (let i = 0; i < 6; i++) feed.scatter()
    assert.equal(feed.grains.length, 66)
    for (let i = 0; i < fps; i++) feed.step(1 / fps)
    assert.equal(feed.grains.length, 0)
  }
})
test('intro takeoff starts at the displayed bird and visibly flies offscreen with a wingbeat', () => {
  for (const [w, h] of [[1446, 806], [390, 844]]) {
    const flight = new PigeonTakeoff(), first = flight.pose(w, h), intro = pigeonIntroPose(w, h)
    assert.equal(first.y, intro.y); assert.equal(first.x, w / 2); assert.equal(first.fold, 0)
    flight.step(.1); const next = flight.pose(w, h)
    assert.ok(next.x < first.x && next.y < first.y); assert.ok(next.fold > 0 && next.phase > 0)
    for (let i = 0; i < 11; i++) flight.step(.1)
    assert.equal(flight.done, true); assert.ok(flight.pose(w, h).x + intro.size < 0)
  }
})
test('mask reuse preserves every original alpha level and the body bounds across different masks', () => {
  const w = 256, h = 8, pixels = new Uint8ClampedArray(w * h * 4).fill(255)
  for (const reverse of [false, true]) {
    const mask = Uint8Array.from({ length: w * h }, (_, i) => reverse ? 255 - i % 256 : i % 256)
    const bounds = updatePersonMask(pixels, mask, w, h, .4)
    let left = 1, right = 0
    for (let i = 0; i < mask.length; i++) {
      const t = Math.max(0, Math.min(1, (mask[i] / 255 - .28) / .48))
      assert.equal(pixels[i * 4 + 3], Math.round(t * t * (3 - 2 * t) * 255))
      assert.deepEqual([...pixels.subarray(i * 4, i * 4 + 3)], [255, 255, 255])
      if (mask[i] > 200 && Math.floor(i / w) / h > .4) { left = Math.min(left, i % w / w); right = Math.max(right, i % w / w) }
    }
    assert.deepEqual(bounds, { left, right })
  }
})
