import test from 'node:test'
import assert from 'node:assert/strict'
import { PlaygroundWorld, RIDES, cleanNickname, characterPose, getRide, slideTrack } from '../src/playground-world.ts'

function tick(world, seconds, update) {
  for (let i = 0; i < Math.ceil(seconds * 40); i++) { update?.(); world.step(1 / 40) }
}
function place(world, id, rideId) {
  const ride = getRide(rideId), player = world.players.get(id)
  player.x = ride.entry.x; player.z = ride.entry.z
}

test('each entry accepts a short nickname and its own avatar without allowing duplicate sessions', () => {
  const world = new PlaygroundWorld()
  assert.equal(cleanNickname('  달빛\n친구<>  '), '달빛친구')
  assert.equal([...cleanNickname('가'.repeat(25))].length, 12)
  assert.equal(world.join('empty', '  ', 1), null)
  assert.equal(world.join('a', '달빛', 123).name, '달빛')
  assert.equal(world.join('b', '별빛', 456).avatar, 456)
  assert.equal(world.join('a', '다른 이름', 789), null)
  assert.equal(world.players.size, 2)
})

test('server movement normalizes diagonals, stops stale input, and rejects non-finite input', () => {
  const world = new PlaygroundWorld(), player = world.join('a', '친구', 1)
  player.x = 0; player.z = 0
  tick(world, .2, () => world.input('a', { x: 1, z: 1 }))
  assert.ok(Math.abs(Math.hypot(player.x, player.z) - .65) < 1e-8)
  tick(world, .7)
  const point = { x: player.x, z: player.z }
  tick(world, 1)
  assert.deepEqual({ x: player.x, z: player.z }, point)
  world.input('a', { x: NaN, z: Infinity })
  tick(world, .2)
  assert.deepEqual({ x: player.x, z: player.z }, point)
})

test('walking stays inside the park and does not pass through ride machinery', () => {
  const world = new PlaygroundWorld(), player = world.join('a', '친구', 1)
  player.x = -6; player.z = -.5
  tick(world, 4, () => world.input('a', { x: 0, z: -1 }))
  assert.ok(player.z >= -2.1)
  player.x = 0; player.z = 0
  tick(world, 20, () => world.input('a', { x: 0, z: -1 }))
  assert.equal(player.z, -7.6)
  tick(world, 20, () => world.input('a', { x: 1, z: 0 }))
  assert.equal(player.x, 10.4)
})

test('every ride allocates exclusive seats, denies remote boarding and frees a seat on disconnect', () => {
  for (const ride of RIDES) {
    const world = new PlaygroundWorld()
    for (let i = 0; i <= ride.seats; i++) world.join(String(i), `친구${i}`, i)
    const first = world.players.get('0'); first.x = 0; first.z = 0
    assert.match(world.board('0', ride.id), /가까이/)
    for (let i = 0; i < ride.seats; i++) {
      place(world, String(i), ride.id)
      assert.equal(world.board(String(i), ride.id), null)
      assert.equal(world.players.get(String(i)).seat, i)
    }
    place(world, String(ride.seats), ride.id)
    assert.match(world.board(String(ride.seats), ride.id), /가득/)
    assert.match(world.board('0', ride.id), /먼저/)
    world.disconnect('0')
    assert.equal(world.board(String(ride.seats), ride.id), null)
    assert.equal(world.players.get(String(ride.seats)).seat, 0)
  }
})

test('swing riders follow their shared pendulums while walking input cannot move a seated character', () => {
  const world = new PlaygroundWorld()
  for (const id of ['a', 'b']) { world.join(id, id, 1); place(world, id, 'swing'); world.board(id, 'swing') }
  const a = world.players.get('a'), original = { x: a.x, z: a.z }
  tick(world, 1, () => world.input('a', { x: 1, z: -1 }))
  assert.deepEqual({ x: a.x, z: a.z }, original)
  const snapshot = world.snapshot(), first = characterPose(a, snapshot), second = characterPose(world.players.get('b'), snapshot)
  assert.ok(Math.abs(Math.hypot(2.9 - (first.y + .32), first.z + 3.7) - 1.85) < 1e-8)
  assert.ok(second.x - first.x > 1.7)
  assert.notEqual(first.z, second.z)
  world.leave('a'); assert.equal(a.ride, null)
  const exitX = a.x
  tick(world, .1, () => world.input('a', { x: 1, z: 0 }))
  assert.ok(a.x > exitX)
})

test('two seesaw riders move up and down on opposite ends of the same beam', () => {
  const world = new PlaygroundWorld()
  for (const id of ['a', 'b']) { world.join(id, id, 1); place(world, id, 'seesaw'); world.board(id, 'seesaw') }
  tick(world, .7)
  const snapshot = world.snapshot(), poses = snapshot.players.map(player => characterPose(player, snapshot))
  assert.ok(Math.abs((poses[0].y + poses[1].y) / 2 - .5) < 1e-8)
  assert.ok(Math.abs(poses[0].y - poses[1].y) > .5)
  assert.ok(poses.every(pose => pose.sitting))
})

test('a slide rider climbs, follows the actual curved chute, then returns to walking at the exit', () => {
  const world = new PlaygroundWorld(), player = world.join('a', '친구', 1)
  place(world, 'a', 'slide'); world.board('a', 'slide')
  tick(world, 1)
  assert.equal(characterPose(player, world.snapshot()).sitting, false)
  assert.ok(characterPose(player, world.snapshot()).y > 1)
  tick(world, 1.75)
  const pose = characterPose(player, world.snapshot()), track = slideTrack(((world.time - 2) / 2.25) ** 2)
  assert.equal(pose.sitting, true)
  assert.ok(Math.abs(pose.y + .31 - track.y) < 1e-8)
  assert.ok(Math.abs(pose.z - 3.6 - track.z) < 1e-8)
  tick(world, 2)
  assert.equal(player.ride, null)
  assert.equal(player.z, 6.65)
  tick(world, .2, () => world.input('a', { x: 0, z: 1 }))
  assert.ok(player.z > 7)
})

test('the spinner accelerates with friends, bracing preserves grip, and letting go ejects the rider', () => {
  const world = new PlaygroundWorld(), player = world.join('a', '친구', 1)
  place(world, 'a', 'spinner'); world.board('a', 'spinner')
  tick(world, 15, () => world.input('a', { brace: true }))
  assert.equal(player.ride, 'spinner'); assert.ok(player.stamina > 99)
  const alone = world.spinnerSpeed
  for (const id of ['b', 'c', 'd']) { world.join(id, id, 1); place(world, id, 'spinner'); world.board(id, 'spinner') }
  tick(world, 2, () => { for (const id of ['a', 'b', 'c', 'd']) world.input(id, { brace: true }) })
  assert.ok(world.spinnerSpeed > alone + 1)
  const snapshot = world.snapshot(), poses = snapshot.players.map(p => characterPose(p, snapshot))
  assert.ok(Math.hypot(poses[0].x - poses[1].x, poses[0].z - poses[1].z) > 1)
  tick(world, 15)
  assert.equal(player.ride, null)
  assert.equal(world.players.size, 4)
  assert.ok(player.z > 6.5)
})

test('snapshots are detached from server state and the park supports 32 independent visitors', () => {
  const world = new PlaygroundWorld()
  for (let i = 0; i < 32; i++) assert.ok(world.join(String(i), '친구', i))
  assert.equal(world.join('extra', '친구', 0), null)
  const snapshot = world.snapshot(); snapshot.players[0].x = 999
  assert.notEqual(world.players.get('0').x, 999)
  world.disconnect('0')
  assert.ok(world.join('extra', '새 친구', 42))
})

test('the same interaction boards and then dismounts, including two presses before a snapshot arrives', () => {
  const world = new PlaygroundWorld(), player = world.join('a', '친구', 1)
  place(world, 'a', 'swing')
  assert.equal(world.interact('a', 'swing'), null)
  assert.equal(player.ride, 'swing')
  assert.equal(world.interact('a', 'swing'), null)
  assert.equal(player.ride, null)
  assert.equal(player.seat, -1)
  assert.equal(world.interact('a', 'swing'), null)
  assert.equal(player.seat, 0)
})

test('a moving character jumps once, follows gravity, lands, and can jump again', () => {
  const world = new PlaygroundWorld(), player = world.join('a', '친구', 1)
  player.x = 0; player.z = 0
  assert.equal(world.jump('a'), true)
  assert.equal(world.jump('a'), false)
  tick(world, .2, () => world.input('a', { x: 1, z: 0 }))
  assert.ok(player.y > .7 && player.vy > 0)
  assert.ok(player.x > .6)
  const pose = characterPose(player, world.snapshot())
  assert.equal(pose.y, player.y)
  assert.equal(world.jump('a'), false)
  tick(world, .25)
  assert.ok(player.y > .7 && player.vy < 0)
  tick(world, .4)
  assert.equal(player.y, 0); assert.equal(player.vy, 0)
  assert.equal(world.jump('a'), true)
})

test('jumping cannot interrupt a ride or allow boarding in midair', () => {
  const world = new PlaygroundWorld(), player = world.join('a', '친구', 1)
  place(world, 'a', 'seesaw')
  world.jump('a')
  assert.match(world.interact('a', 'seesaw'), /착지/)
  tick(world, .8)
  assert.equal(world.interact('a', 'seesaw'), null)
  assert.equal(world.jump('a'), false)
  tick(world, .2)
  assert.equal(player.ride, 'seesaw')
  assert.equal(player.y, 0)
  world.interact('a', 'seesaw')
  assert.equal(world.jump('a'), true)
})
