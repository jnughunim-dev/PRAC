import { WebSocketServer, WebSocket } from 'ws'
import { randomBytes, randomInt } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { PlaygroundWorld } from '../src/playground-world.ts'

export function networkUrls(port, protocol = 'http') {
  return Object.values(networkInterfaces()).flat().filter(address => address && address.family === 'IPv4' && !address.internal)
    .map(address => `${protocol}://${address.address}:${port}/?view=playground`)
    .sort((a, b) => Number(!/^http:\/\/192\.168\./.test(a)) - Number(!/^http:\/\/192\.168\./.test(b)))
}
export function attachPlayground(server) {
  const world = new PlaygroundWorld()
  const sockets = new Map()
  let lastOutfit = -1, closed = false
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 })
  const send = (socket, message) => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)) }
  function upgrade(request, socket, head) {
    if (request.url?.split('?')[0] !== '/playground/socket') return
    wss.handleUpgrade(request, socket, head, ws => wss.emit('connection', ws, request))
  }
  server.on('upgrade', upgrade)
  wss.on('connection', socket => {
    const id = randomBytes(6).toString('hex')
    sockets.set(id, socket)
    socket.alive = true
    socket.on('pong', () => { socket.alive = true })
    let budget = 0, budgetAt = Date.now()
    send(socket, { type: 'hello', id })
    socket.on('message', raw => {
      const now = Date.now()
      if (now - budgetAt > 1000) { budgetAt = now; budget = 0 }
      if (++budget > 90) return
      let data
      try { data = JSON.parse(raw.toString()) } catch { return }
      if (!data || typeof data !== 'object') return
      if (data.type === 'join') {
        const used = new Set([...world.players.values()].map(player => player.avatar % 48))
        const outfits = Array.from({ length: 48 }, (_, index) => index).filter(index => !used.has(index) && index !== lastOutfit)
        const outfit = outfits[randomInt(outfits.length)]
        const player = world.join(id, data.name, randomInt(20000) * 48 + outfit)
        if (player) lastOutfit = outfit
        if (player) send(socket, { type: 'joined', id, player, snapshot: world.snapshot() })
        else send(socket, { type: 'error', message: '닉네임을 입력해 주세요. 놀이터는 최대 32명이 함께할 수 있어요.' })
      } else if (data.type === 'input') world.input(id, data)
      else if (data.type === 'board') {
        const error = world.board(id, data.ride)
        if (error) send(socket, { type: 'error', message: error })
      } else if (data.type === 'interact') {
        const error = world.interact(id, data.ride)
        if (error) send(socket, { type: 'error', message: error })
      } else if (data.type === 'jump') world.jump(id)
      else if (data.type === 'leave') world.leave(id)
    })
    socket.on('close', () => { sockets.delete(id); world.disconnect(id) })
    socket.on('error', () => socket.close())
  })
  let previous = performance.now(), broadcast = 0
  const timer = setInterval(() => {
    const now = performance.now(), dt = Math.min((now - previous) / 1000, .1)
    previous = now; world.step(dt)
    if (++broadcast % 2) return
    const message = JSON.stringify({ type: 'snapshot', ...world.snapshot() })
    for (const socket of sockets.values()) {
      if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 65536) socket.send(message)
    }
  }, 25)
  const heartbeat = setInterval(() => {
    for (const socket of sockets.values()) {
      if (!socket.alive) { socket.terminate(); continue }
      socket.alive = false; socket.ping()
    }
  }, 15000)
  timer.unref(); heartbeat.unref()
  function close() {
    if (closed) return
    closed = true
    clearInterval(timer); clearInterval(heartbeat); server.off('upgrade', upgrade)
    for (const socket of sockets.values()) socket.terminate()
    sockets.clear(); wss.close()
  }
  server.once('close', close)
  return { world, close }
}

export function playgroundInfo(request, response, next) {
  if (request.url?.split('?')[0] !== '/playground/info') { next?.(); return false }
  const port = request.socket.localPort
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  response.end(JSON.stringify({ urls: networkUrls(port, request.socket.encrypted ? 'https' : 'http') }))
  return true
}
