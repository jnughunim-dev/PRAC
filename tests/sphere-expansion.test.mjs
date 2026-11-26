import test from 'node:test'
import assert from 'node:assert/strict'
import { expansionAt, expansionGeometry, liquidProgress, liquidWarp, dropletPose } from '../src/sphere-expansion.ts'

test('pressure releases into a continuous liquid morph with no invisible interval', () => {
  const start = expansionGeometry(0, 520, 1440, 1000)
  const pressure = expansionGeometry(.085, 520, 1440, 1000)
  const end = expansionGeometry(1, 520, 1440, 1000)
  assert.equal(start.orbAlpha, 1)
  assert.equal(start.surfaceAlpha, 0)
  assert.ok(pressure.orbScaleX > 1)
  assert.ok(pressure.orbScaleY < 1)
  assert.equal(end.surfaceAlpha, 1)
  assert.equal(end.orbAlpha, 0)
  for (let p = 0; p <= 1; p += .005) {
    const state = expansionGeometry(p, 520, 1440, 1000)
    assert.ok(Math.abs(state.surfaceAlpha + state.orbAlpha - 1) < 1e-10)
  }
})

test('liquid vertices and the attached expression settle exactly at both endpoints', () => {
  assert.equal(liquidProgress(0), 0)
  assert.equal(liquidProgress(1), 1)
  assert.equal(liquidWarp(0, 520).sag, 0)
  assert.ok(Math.abs(liquidWarp(1, 520).sag) < 1e-10)
  assert.ok(liquidWarp(.5, 520).sag > 0)
  assert.ok(liquidWarp(.5, 520).elasticity > .9)
  let previous = 0
  for (let p = 0; p <= 1; p += .005) {
    assert.ok(liquidProgress(p) >= previous)
    previous = liquidProgress(p)
  }
})

test('mid-motion reversal starts at the current shape and restores the sphere', () => {
  const middle = expansionAt(0, 1, 400, 1120)
  assert.ok(middle > 0 && middle < 1)
  assert.equal(expansionAt(middle, 0, 0, 500), middle)
  assert.ok(expansionAt(middle, 0, 200, 500) < middle)
  assert.equal(expansionAt(middle, 0, 500, 500), 0)
})

test('the wax fits portrait screens and liquid droplets disappear at both ends', () => {
  const wax = expansionGeometry(1, 339, 390, 844)
  assert.ok(wax.width <= 390 * .94 && wax.height <= 844 * .84)
  for (let index = 0; index < 3; index++) {
    assert.equal(dropletPose(0, index, 520).opacity, 0)
    assert.equal(dropletPose(1, index, 520).opacity, 0)
    assert.ok(dropletPose(.3, index, 520).opacity > 0)
  }
})
