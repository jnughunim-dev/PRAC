import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { createThreeProngClaw, createRubberDuck } from '../src/claw-model.ts'
import { ClawGame, BED_Y } from '../src/claw-game.ts'

test('three independent hinged fingers remain in disjoint 120-degree sectors throughout closing and opening', () => {
  const claw = createThreeProngClaw()
  assert.equal(claw.fingers.length, 3)
  const point = new THREE.Vector3()
  let previousRadius = Infinity
  for (let step = 0; step <= 40; step++) {
    claw.setClosure(step / 40)
    claw.claw.updateMatrixWorld(true)
    const tips = []
    claw.fingers.forEach((finger, i) => {
      assert.ok(Math.abs(finger.parent.rotation.y - (-Math.PI / 2 + i * Math.PI * 2 / 3)) < 1e-10)
      finger.traverse(mesh => {
        if (!(mesh instanceof THREE.Mesh)) return
        const positions = mesh.geometry.getAttribute('position')
        for (let index = 0; index < positions.count; index++) {
          point.fromBufferAttribute(positions, index).applyMatrix4(mesh.matrixWorld)
          // Check in the fixed radial sector, not in the rotating finger coordinates.
          finger.parent.worldToLocal(point)
          assert.ok(point.x > .075, `finger crossed the centre at closure ${step / 40}`)
          assert.ok(Math.abs(point.z) < point.x * Math.tan(Math.PI / 3) - .025, 'neighbouring finger sectors intersected')
        }
      })
      tips.push(finger.localToWorld(new THREE.Vector3(-.07, -.70, 0)))
    })
    const radius = Math.hypot(tips[0].x, tips[0].z)
    assert.ok(radius < previousRadius)
    previousRadius = radius
    for (let i = 0; i < 3; i++) assert.ok(tips[i].distanceTo(tips[(i + 1) % 3]) > .19)
  }
  assert.ok(previousRadius > .10 && previousRadius < .14)
  claw.setClosure(0)
  assert.equal(claw.fingers[0].rotation.z, .67)
})

test('standing and sideways rubber duck geometry rests on the bed instead of being half buried', () => {
  const game = new ClawGame()
  const point = new THREE.Vector3()
  for (const duck of game.ducks) {
    const model = createRubberDuck(duck.id)
    model.scale.setScalar(duck.scale)
    model.position.set(duck.x, duck.y, duck.z)
    model.rotation.set(duck.pitch, duck.yaw, duck.roll, 'YXZ')
    model.updateMatrixWorld(true)
    let lowest = Infinity
    model.traverse(mesh => {
      if (!(mesh instanceof THREE.Mesh)) return
      const positions = mesh.geometry.getAttribute('position')
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld)
        lowest = Math.min(lowest, point.y)
      }
    })
    assert.ok(Math.abs(lowest - BED_Y) < .035, `duck ${duck.id} floor error: ${lowest - BED_Y}`)
  }
})
