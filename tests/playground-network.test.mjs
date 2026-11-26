import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { WebSocket } from 'ws'
import { attachPlayground, playgroundInfo } from '../server/playground-room.mjs'
import { getRide } from '../src/playground-world.ts'

async function fixture(t) {
  const server = createServer((request, response) => { if (!playgroundInfo(request, response)) response.end('ok') })
  const room = attachPlayground(server)
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const clients = []
  t.after(async () => { clients.forEach(client => client.socket.terminate()); room.close(); await new Promise(resolve => server.close(resolve)) })
  async function client(name) {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/playground/socket`)
    const messages = [], listeners = new Set()
    socket.on('message', raw => {
      const data = JSON.parse(raw.toString()); messages.push(data)
      for (const listener of listeners) listener(data)
    })
    function wait(predicate) {
      const old = messages.findLast(predicate)
      if (old) return Promise.resolve(old)
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { listeners.delete(check); reject(new Error('Expected multiplayer message was not received')) }, 2500)
        const check = data => { if (predicate(data)) { clearTimeout(timeout); listeners.delete(check); resolve(data) } }
        listeners.add(check)
      })
    }
    await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject) })
    const send = data => socket.send(JSON.stringify(data))
    send({ type: 'join', name })
    const joined = await wait(data => data.type === 'joined')
    const result = { socket, send, wait, id: joined.id, player: joined.player }
    clients.push(result)
    return result
  }
  return { server, room, port, client }
}

test('real WebSocket visitors see each other and share server movement with different random outfits', async t => {
  const f = await fixture(t), a = await f.client('첫째'), b = await f.client('둘째')
  assert.notEqual(a.id, b.id)
  assert.notEqual(a.player.avatar % 48, b.player.avatar % 48)
  const both = await a.wait(data => data.type === 'snapshot' && data.players.length === 2)
  assert.deepEqual(both.players.map(player => player.name), ['첫째', '둘째'])
  const start = both.players.find(player => player.id === a.id)
  a.send({ type: 'input', x: 1, z: 0 })
  const moved = await b.wait(data => data.type === 'snapshot' && data.players.some(player => player.id === a.id && player.x > start.x + .2))
  assert.ok(moved.players.find(player => player.id === a.id).x > start.x)
  const info = await fetch(`http://127.0.0.1:${f.port}/playground/info`).then(response => response.json())
  assert.ok(Array.isArray(info.urls)); assert.ok(info.urls.every(url => url.endsWith(`:${f.port}/?view=playground`)))
})

test('simultaneous boarding is shared, full rides reject entry, and a departing visitor releases the seat', async t => {
  const f = await fixture(t), a = await f.client('그네하나'), b = await f.client('그네둘'), c = await f.client('기다리는친구')
  const ride = getRide('swing')
  for (const client of [a, b, c]) Object.assign(f.room.world.players.get(client.id), { x: ride.entry.x, z: ride.entry.z })
  a.send({ type: 'board', ride: 'swing' }); b.send({ type: 'board', ride: 'swing' })
  const seated = await c.wait(data => data.type === 'snapshot' && data.players.filter(player => player.ride === 'swing').length === 2)
  assert.deepEqual(seated.players.filter(player => player.ride === 'swing').map(player => player.seat).sort(), [0, 1])
  c.send({ type: 'board', ride: 'swing' })
  const error = await c.wait(data => data.type === 'error')
  assert.match(error.message, /가득/)
  a.socket.close()
  await c.wait(data => data.type === 'snapshot' && !data.players.some(player => player.id === a.id))
  c.send({ type: 'board', ride: 'swing' })
  const reclaimed = await b.wait(data => data.type === 'snapshot' && data.players.some(player => player.id === c.id && player.ride === 'swing'))
  assert.equal(reclaimed.players.find(player => player.id === c.id).seat, 0)
})

test('interaction toggles a shared ride and jump height reaches other visitors over WebSocket', async t => {
  const f = await fixture(t), a = await f.client('점프친구'), b = await f.client('구경친구')
  const ride = getRide('swing')
  Object.assign(f.room.world.players.get(a.id), { x: ride.entry.x, z: ride.entry.z })
  a.send({ type: 'interact', ride: 'swing' })
  const seated = await b.wait(data => data.type === 'snapshot' && data.players.some(p => p.id === a.id && p.ride === 'swing'))
  a.send({ type: 'interact', ride: 'swing' })
  await b.wait(data => data.type === 'snapshot' && data.time > seated.time && data.players.some(p => p.id === a.id && p.ride === null))
  a.send({ type: 'jump' })
  const airborne = await b.wait(data => data.type === 'snapshot' && data.players.some(p => p.id === a.id && p.y > .2 && p.vy > 0))
  const landed = await b.wait(data => data.type === 'snapshot' && data.time > airborne.time + .6 && data.players.some(p => p.id === a.id && p.y === 0 && p.vy === 0))
  assert.ok(landed.time > airborne.time)
})
