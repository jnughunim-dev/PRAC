import test from 'node:test'
import assert from 'node:assert/strict'
import { inflationAt, canPop, bubblesOnPath, popVariant, REST_DURATION, REFILL_DURATION } from '../src/bubbles.ts'

test('a popped bubble rests flat, gradually reinflates, then becomes completely full', () => {
  const start = 100
  assert.equal(inflationAt(null, start), 1)
  assert.equal(inflationAt(start, start), 0)
  assert.equal(inflationAt(start, start + REST_DURATION), 0)
  assert.equal(inflationAt(start, start + REST_DURATION + REFILL_DURATION / 2), .5)
  assert.equal(inflationAt(start, start + REST_DURATION + REFILL_DURATION), 1)
  assert.equal(inflationAt(start, start + 100000), 1)
  let previous = 0
  for (let time = start; time < start + 7000; time += 13) {
    const current = inflationAt(start, time)
    assert.ok(current >= previous && current >= 0 && current <= 1)
    previous = current
  }
})

test('a deflated bubble cannot pop repeatedly until sufficiently refilled', () => {
  assert.equal(canPop(null, 0), true)
  assert.equal(canPop(0, 500), false)
  assert.equal(canPop(0, REST_DURATION + REFILL_DURATION / 2), false)
  assert.equal(canPop(0, REST_DURATION + REFILL_DURATION), true)
})

const grid = { left: 10, top: 10, width: 430, height: 210, columns: 4, rows: 2, gap: 10 }
test('fast horizontal drags hit every crossed bubble in travel order', () => {
  assert.deepEqual(bubblesOnPath({ x: 60, y: 60 }, { x: 390, y: 60 }, grid), [0, 1, 2, 3])
  assert.deepEqual(bubblesOnPath({ x: 390, y: 60 }, { x: 60, y: 60 }, grid), [3, 2, 1, 0])
})

test('touching one bubble and dragging vertically do not pop adjacent rows', () => {
  assert.deepEqual(bubblesOnPath({ x: 60, y: 60 }, { x: 60, y: 60 }, grid), [0])
  assert.deepEqual(bubblesOnPath({ x: 60, y: 60 }, { x: 60, y: 170 }, grid), [0, 4])
  assert.deepEqual(bubblesOnPath({ x: -20, y: -20 }, { x: -20, y: -200 }, grid), [])
})

test('all three pop sounds can be selected with equal random intervals', () => {
  assert.equal(popVariant(() => 0), 0)
  assert.equal(popVariant(() => .32), 0)
  assert.equal(popVariant(() => .34), 1)
  assert.equal(popVariant(() => .65), 1)
  assert.equal(popVariant(() => .67), 2)
  assert.equal(popVariant(() => .999999), 2)
})
