import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createPlaygroundMap, createPlaygroundCharacter, nameBadge } from './playground-model.ts'
import { RIDES, characterPose, getRide, type PlaygroundPlayer, type PlaygroundSnapshot } from './playground-world.ts'
import './playground-style.css'

export function mountPlayground() {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#eaf0dd')
  document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
    <main class="play-scene">
      <div class="play-stage" aria-label="함께 노는 3D 놀이터"></div>
      <header class="play-header"><div class="play-eyebrow">OUR LITTLE NEIGHBORHOOD <span>NO. 006</span></div><h1>놀이터<span>함께라서 더 재밌는 오후.</span></h1></header>
      <div class="play-network"><span class="play-connection-dot"></span><span id="play-connection">연결 중</span><span class="play-network-divider"></span><b id="play-count">0</b><span>명</span><button class="play-share" type="button">친구 초대 ↗</button></div>
      <aside class="play-guide"><span class="play-guide-heading">오늘은 뭐 하고 놀까?</span>${RIDES.map((ride, index) => `<div data-guide="${ride.id}"><i class="play-ride-number">0${index + 1}</i><span>${ride.name}</span><small data-occupancy="${ride.id}">0 / ${ride.seats}</small></div>`).join('')}<p>가까이 다가가서 탑승해 보세요.<br>그네와 시소는 친구와 함께!</p></aside>
      <div class="play-self" hidden><span class="play-self-dot"></span><b id="play-my-name"></b><small>나</small></div>
      <div class="play-action" hidden><div><span class="play-action-eyebrow">PLAY WITH FRIENDS</span><h2 id="play-ride-name"></h2><p id="play-ride-detail"></p></div><button class="play-board" type="button">탑승하기 <span>↗</span></button></div>
      <div class="play-grip" hidden><div><span>손아귀 힘</span><strong id="play-grip-value">100%</strong></div><div class="play-grip-track"><i></i></div><button class="play-brace" type="button">꾹 눌러 버티기 <kbd>SHIFT</kbd></button></div>
      <div class="play-joystick" aria-label="이동 조이스틱"><div class="play-stick-arrows">↕<span>↔</span></div><div class="play-stick-knob"></div></div>
      <div class="play-key-guide"><span>↑</span><div><span>←</span><span>↓</span><span>→</span></div><p>이동 <i>·</i> F 탑승 / 하차 <i>·</i> SPACE 점프</p></div>
      <button class="play-jump" type="button" aria-label="점프"><span>↑</span>점프<kbd>SPACE</kbd></button>
      <canvas class="play-minimap" width="264" height="216" aria-label="놀이터 지도"></canvas>
      <div class="play-toast" role="status" aria-live="polite" hidden></div>
      <div class="play-invite" hidden><div><button class="play-invite-close" type="button" aria-label="초대 창 닫기">×</button><span class="play-modal-eyebrow">MEET ME AT THE PLAYGROUND</span><h2>같이 놀 친구를 불러요.</h2><p>같은 Wi-Fi에 연결한 기기에서<br>아래 주소를 열면 같은 놀이터에 입장해요.</p><input class="play-invite-url" readonly aria-label="친구 초대 주소"><button class="play-copy" type="button">주소 복사하기 ↗</button></div></div>
      <div class="play-entry"><form class="play-entry-card"><span class="play-modal-eyebrow">A LITTLE PLACE FOR ALL OF US</span><div class="play-entry-icon" aria-hidden="true">✳</div><h2>우리, 같이 놀자.</h2><p>이름을 알려 주세요.<br>오늘의 랜덤 친구가 기다리고 있어요.</p><label for="play-nickname">놀이터에서 부를 이름</label><input id="play-nickname" name="nickname" maxlength="12" placeholder="닉네임을 입력해 주세요" autocomplete="nickname" required><button class="play-enter" type="submit" disabled>서버에 연결 중… <span>↗</span></button><small class="play-entry-note">같은 Wi-Fi에서 친구와 함께 들어올 수 있어요.</small><span class="play-entry-error" role="alert"></span></form></div>
      <footer class="play-footer">작은 동네, 큰 즐거움. <span>드래그로 둘러보기 · 스크롤로 확대</span></footer>
    </main>`
  const root = document.querySelector<HTMLElement>('.play-scene')!
  const stage = root.querySelector<HTMLElement>('.play-stage')!
  const entry = root.querySelector<HTMLElement>('.play-entry')!
  const form = root.querySelector<HTMLFormElement>('.play-entry-card')!
  const nickname = root.querySelector<HTMLInputElement>('#play-nickname')!
  const enter = root.querySelector<HTMLButtonElement>('.play-enter')!
  const entryError = root.querySelector<HTMLElement>('.play-entry-error')!
  const connection = root.querySelector<HTMLElement>('#play-connection')!
  const action = root.querySelector<HTMLElement>('.play-action')!
  const board = root.querySelector<HTMLButtonElement>('.play-board')!
  const grip = root.querySelector<HTMLElement>('.play-grip')!
  const brace = root.querySelector<HTMLButtonElement>('.play-brace')!
  const jumpButton = root.querySelector<HTMLButtonElement>('.play-jump')!
  const joystick = root.querySelector<HTMLElement>('.play-joystick')!
  const knob = root.querySelector<HTMLElement>('.play-stick-knob')!
  const mini = root.querySelector<HTMLCanvasElement>('.play-minimap')!.getContext('2d')!
  const toast = root.querySelector<HTMLElement>('.play-toast')!
  const invite = root.querySelector<HTMLElement>('.play-invite')!
  const inviteURL = root.querySelector<HTMLInputElement>('.play-invite-url')!
  let disposed = false, joined = false, selfId = '', requestedName = '', connected = false
  let socket: WebSocket | null = null, reconnect = 0, attempts = 0, toastTimer = 0
  let snapshot: PlaygroundSnapshot = { time: 0, players: [], spinnerAngle: 0, spinnerSpeed: 0 }, receivedAt = performance.now()
  const held = new Set<string>()
  let stick = { x: 0, z: 0 }, pressingBrace = false, stickPointer: number | null = null
  let nearest = RIDES[0]!, canBoard = false, lastHUD = ''
  try { nickname.value = localStorage.getItem('playground-nickname') || '' } catch { /* storage is optional */ }
  let renderer: THREE.WebGLRenderer
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }) }
  catch {
    entryError.textContent = '3D 화면을 열 수 없어요. WebGL을 지원하는 브라우저에서 열어 주세요.'
    enter.textContent = '3D 화면을 지원하지 않아요'; return
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75)); renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.25
  stage.append(renderer.domElement)
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#eaf0dd'); scene.fog = new THREE.Fog('#eaf0dd', 42, 95)
  scene.add(new THREE.HemisphereLight('#fff7e3', '#94ad83', 2.5))
  const sun = new THREE.DirectionalLight('#fff4db', 3.3); sun.position.set(-10, 23, 12); sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 15, bottom: -15, near: .5, far: 60 })
  sun.shadow.normalBias = .025; sun.shadow.bias = -.0002; scene.add(sun)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: '#eaf0dd', roughness: 1 }))
  ground.rotation.x = -Math.PI / 2; ground.position.y = -.48; ground.receiveShadow = true; scene.add(ground)
  const park = createPlaygroundMap(); scene.add(park.root)
  const camera = new THREE.PerspectiveCamera(36, 1, .1, 150)
  const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.enablePan = false
  controls.minPolarAngle = .45; controls.maxPolarAngle = 1.15; controls.minDistance = 16; controls.maxDistance = 57; controls.rotateSpeed = .5
  const avatars = new Map<string, { model: ReturnType<typeof createPlaygroundCharacter>; walk: number; seed: number }>()
  // A few empty-park markers indicate the four meeting places without pretending to be online players.
  for (const ride of RIDES) {
    const badge = nameBadge(ride.name); badge.position.set(ride.x, ride.id === 'slide' ? 3.6 : 3.7, ride.z)
    badge.scale.set(2.65, .66, 1); scene.add(badge)
  }
  function notify(message: string) {
    toast.textContent = message; toast.hidden = false; clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => { toast.hidden = true }, 3200)
  }
  function send(message: object) { if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)) }
  function connect() {
    if (disposed) return
    socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/playground/socket`)
    socket.addEventListener('open', () => {
      connected = true; attempts = 0; root.dataset.connected = 'true'; connection.textContent = '연결됨'
      enter.disabled = false; enter.innerHTML = '놀이터 입장하기 <span>↗</span>'; entryError.textContent = ''
      if (requestedName) send({ type: 'join', name: requestedName })
    })
    socket.addEventListener('message', event => {
      let data
      try { data = JSON.parse(event.data) } catch { return }
      if (data.type === 'hello') selfId = data.id
      else if (data.type === 'joined') {
        selfId = data.id; joined = true; snapshot = data.snapshot; receivedAt = performance.now()
        entry.hidden = true; root.querySelector<HTMLElement>('.play-self')!.hidden = false
        root.querySelector('#play-my-name')!.textContent = data.player.name
        nickname.blur(); resize(); notify(`${data.player.name}, 놀이터에 온 걸 환영해요!`)
      } else if (data.type === 'snapshot') {
        snapshot = data; receivedAt = performance.now()
      } else if (data.type === 'error') {
        entryError.textContent = data.message; enter.disabled = !connected; notify(data.message)
      }
    })
    socket.addEventListener('close', () => {
      if (disposed) return
      connected = false; joined = false; clearInput(); root.dataset.connected = 'false'
      connection.textContent = '다시 연결 중'; enter.disabled = true
      if (!entry.hidden) entryError.textContent = '놀이터 서버에 연결하고 있어요. 잠시만 기다려 주세요.'
      else notify('연결이 끊겨 다시 연결하고 있어요.')
      reconnect = window.setTimeout(connect, Math.min(5000, 800 + attempts++ * 700))
    })
    socket.addEventListener('error', () => { entryError.textContent = '놀이터 서버에 연결할 수 없어요. 서버가 실행 중인지 확인해 주세요.' })
  }
  form.addEventListener('submit', event => {
    event.preventDefault()
    if (!connected) return
    requestedName = nickname.value.trim()
    if (!requestedName) { nickname.focus(); return }
    try { localStorage.setItem('playground-nickname', requestedName) } catch { /* optional */ }
    enter.disabled = true; send({ type: 'join', name: requestedName })
  })
  function self() { return snapshot.players.find(player => player.id === selfId) }
  function interact() {
    const player = self()
    if (!joined || !connected || !player) return
    if (player.ride || canBoard) send({ type: 'interact', ride: nearest.id })
  }
  board.addEventListener('click', interact)
  function jump() { if (joined && connected && !self()?.ride) send({ type: 'jump' }) }
  jumpButton.addEventListener('click', jump)
  function clearInput() {
    held.clear(); stick = { x: 0, z: 0 }; pressingBrace = false; stickPointer = null
    knob.style.transform = ''; brace.classList.remove('is-pressed')
    send({ type: 'input', x: 0, z: 0, brace: false })
  }
  function keyboard(event: KeyboardEvent, down: boolean) {
    if ((event.target as HTMLElement).closest('input, textarea') || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return
    if (!joined) return
    if (!invite.hidden) { if (event.key === 'Escape') invite.hidden = true; return }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Shift'].includes(event.key)) {
      event.preventDefault()
      if (down) held.add(event.key); else held.delete(event.key)
    } else if (event.code === 'Space' || event.key === ' ') {
      event.preventDefault()
      if (down && !event.repeat) jump()
    } else if (event.code === 'KeyF' || event.key.toLowerCase() === 'f') {
      event.preventDefault()
      if (down && !event.repeat) interact()
    }
  }
  const keydown = (event: KeyboardEvent) => keyboard(event, true), keyup = (event: KeyboardEvent) => keyboard(event, false)
  window.addEventListener('keydown', keydown); window.addEventListener('keyup', keyup); window.addEventListener('blur', clearInput)
  document.addEventListener('visibilitychange', clearInput)
  function moveStick(event: PointerEvent) {
    if (event.pointerId !== stickPointer) return
    const rect = joystick.getBoundingClientRect(), dx = event.clientX - rect.left - rect.width / 2, dz = event.clientY - rect.top - rect.height / 2
    const radius = rect.width * .34, length = Math.max(radius, Math.hypot(dx, dz))
    stick = { x: dx / length, z: dz / length }
    knob.style.transform = `translate(${stick.x * radius}px, ${stick.z * radius}px)`
  }
  joystick.addEventListener('pointerdown', event => {
    event.preventDefault(); if (!joined || stickPointer !== null) return
    stickPointer = event.pointerId; joystick.setPointerCapture(event.pointerId); moveStick(event)
  })
  joystick.addEventListener('pointermove', moveStick)
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) joystick.addEventListener(type, event => {
    if ((event as PointerEvent).pointerId !== stickPointer) return
    stickPointer = null; stick = { x: 0, z: 0 }; knob.style.transform = ''
  })
  brace.addEventListener('pointerdown', event => { event.preventDefault(); brace.setPointerCapture(event.pointerId); pressingBrace = true; brace.classList.add('is-pressed') })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) brace.addEventListener(type, () => { pressingBrace = false; brace.classList.remove('is-pressed') })
  const forward = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
  const inputTimer = window.setInterval(() => {
    if (!joined || !connected) return
    const dx = Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft')) + stick.x
    const dz = Number(held.has('ArrowDown')) - Number(held.has('ArrowUp')) + stick.z
    camera.getWorldDirection(forward); forward.y = 0; forward.normalize(); right.crossVectors(forward, up).normalize()
    send({ type: 'input', x: right.x * dx - forward.x * dz, z: right.z * dx - forward.z * dz, brace: pressingBrace || held.has('Shift') })
  }, 50)
  root.querySelector('.play-share')!.addEventListener('click', async () => {
    invite.hidden = false; clearInput()
    inviteURL.value = new URL('?view=playground', location.href).href
    try {
      const info = await fetch('/playground/info').then(response => response.json())
      if (['localhost', '127.0.0.1', '0.0.0.0'].includes(location.hostname) && info.urls?.length) inviteURL.value = info.urls[0]
    } catch { /* current host remains usable */ }
  })
  root.querySelector('.play-invite-close')!.addEventListener('click', () => { invite.hidden = true })
  invite.addEventListener('click', event => { if (event.target === invite) invite.hidden = true })
  root.querySelector('.play-copy')!.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(inviteURL.value); notify('초대 주소를 복사했어요.') }
    catch { inviteURL.focus(); inviteURL.select(); notify('주소를 선택했어요. 복사해서 친구에게 보내 주세요.') }
  })

  function resize() {
    const width = stage.clientWidth, height = stage.clientHeight
    renderer.setSize(width, height); camera.aspect = width / Math.max(1, height); camera.updateProjectionMatrix()
    const mobile = width < 700
    const focus = joined && mobile && self() ? new THREE.Vector3(self()!.x, 0, self()!.z) : new THREE.Vector3(0, 0, 0)
    controls.target.copy(focus)
    camera.position.copy(focus).add(mobile && joined ? new THREE.Vector3(9, 15, 18) : new THREE.Vector3(16, 23, 29))
    if (mobile && !joined) camera.position.multiplyScalar(1.35)
    controls.update()
  }
  function updateHUD(player: PlaygroundPlayer | undefined) {
    const occupied = RIDES.map(ride => snapshot.players.filter(other => other.ride === ride.id).length)
    const signature = `${connected}/${joined}/${player?.ride}/${nearest.id}/${canBoard}/${occupied}/${snapshot.players.length}`
    if (signature !== lastHUD) {
      lastHUD = signature
      root.querySelector('#play-count')!.textContent = String(snapshot.players.length)
      RIDES.forEach((ride, index) => {
        root.querySelector(`[data-occupancy="${ride.id}"]`)!.textContent = `${occupied[index]} / ${ride.seats}`
        root.querySelector(`[data-guide="${ride.id}"]`)!.classList.toggle('is-nearby', player?.ride === ride.id || (!player?.ride && canBoard && nearest.id === ride.id))
      })
      jumpButton.disabled = !joined || !connected || !!player?.ride
      action.hidden = !joined || !connected || (!player?.ride && !canBoard)
      grip.hidden = player?.ride !== 'spinner' || !joined || !connected
      const ride = player?.ride ? getRide(player.ride) : nearest
      root.querySelector('#play-ride-name')!.textContent = ride.name
      root.querySelector('#play-ride-detail')!.textContent = player?.ride === 'spinner' ? 'SHIFT 또는 버튼을 꾹 눌러 버텨 보세요.' : player?.ride === 'slide' ? '사다리를 올라가서 슝! 자동으로 내려와요.' : player?.ride ? 'F키를 다시 누르면 내릴 수 있어요.' : `F키로 탑승 · ${ride.seats}명까지 함께 탈 수 있어요.`
      board.innerHTML = player?.ride ? '내리기 <span>↙</span>' : `탑승하기 <span>↗</span>`
      board.disabled = !player?.ride && occupied[RIDES.indexOf(ride)]! >= ride.seats
    }
    if (player?.ride === 'spinner') {
      const value = Math.round(player.stamina)
      root.querySelector('#play-grip-value')!.textContent = `${value}%`
      root.querySelector<HTMLElement>('.play-grip-track i')!.style.width = `${value}%`
      grip.dataset.low = String(value < 30)
    }
  }
  function drawMap(player: PlaygroundPlayer | undefined) {
    mini.clearRect(0, 0, 264, 216); mini.fillStyle = '#d4e1c7'; mini.beginPath(); mini.roundRect(0, 0, 264, 216, 18); mini.fill()
    mini.fillStyle = '#e9dec3'; mini.fillRect(113, 10, 38, 196); mini.fillRect(10, 94, 244, 30)
    RIDES.forEach((ride, index) => {
      const x = 132 + ride.x * 10.5, y = 108 + ride.z * 10.5
      mini.fillStyle = ['#96bdb1', '#d7aaa3', '#dec181', '#8ab5bc'][index]!
      mini.beginPath(); mini.arc(x, y, 21, 0, Math.PI * 2); mini.fill()
      mini.fillStyle = '#ffffffe0'; mini.font = '600 16px system-ui'; mini.textAlign = 'center'; mini.fillText(String(index + 1), x, y + 6)
    })
    for (const other of snapshot.players) {
      const pose = characterPose(other, snapshot)
      mini.fillStyle = other.id === selfId ? '#287759' : '#f9fbef'
      mini.beginPath(); mini.arc(132 + pose.x * 10.5, 108 + pose.z * 10.5, other.id === selfId ? 5 : 3.5, 0, Math.PI * 2); mini.fill()
    }
    if (player) { const pose = characterPose(player, snapshot); mini.strokeStyle = '#28775970'; mini.lineWidth = 1; mini.beginPath(); mini.arc(132 + pose.x * 10.5, 108 + pose.z * 10.5, 9, 0, Math.PI * 2); mini.stroke() }
  }
  let frame = 0, previous = 0
  function animate(now: number) {
    if (disposed) return
    const dt = previous ? Math.min(.05, (now - previous) / 1000) : 0
    previous = now
    const elapsed = Math.min(.15, (now - receivedAt) / 1000)
    const display = { ...snapshot, time: snapshot.time + elapsed, spinnerAngle: snapshot.spinnerAngle + snapshot.spinnerSpeed * elapsed }
    park.update(display)
    const ids = new Set(snapshot.players.map(player => player.id))
    for (const [id, avatar] of avatars) if (!ids.has(id)) { scene.remove(avatar.model.root); avatars.delete(id); disposeObject(avatar.model.root, false); avatar.model.dispose() }
    for (const player of snapshot.players) {
      let avatar = avatars.get(player.id)
      if (!avatar) {
        const model = createPlaygroundCharacter(player.avatar), pose = characterPose(player, display)
        model.root.position.set(pose.x, pose.y, pose.z); model.root.add(nameBadge(player.name, player.id === selfId)); scene.add(model.root)
        avatar = { model, walk: 0, seed: player.avatar }; avatars.set(player.id, avatar)
      }
      const pose = characterPose(player, display), object = avatar.model.root
      const distance = Math.hypot(object.position.x - pose.x, object.position.z - pose.z)
      const walking = !player.ride ? Math.min(1, distance * 10) : 0
      avatar.walk += (walking - avatar.walk) * Math.min(1, dt * 15)
      const factor = 1 - Math.exp(-dt * (player.ride ? 30 : 18))
      object.position.lerp(new THREE.Vector3(pose.x, pose.y + (!pose.sitting ? Math.abs(Math.sin(display.time * 9)) * avatar.walk * .035 : 0), pose.z), factor)
      const yaw = object.rotation.y + Math.atan2(Math.sin(pose.yaw - object.rotation.y), Math.cos(pose.yaw - object.rotation.y)) * factor
      object.rotation.set(pose.pitch, yaw, pose.roll, 'YXZ')
      avatar.model.animate(display.time, avatar.walk, pose.sitting, player.id === selfId && (pressingBrace || held.has('Shift')), player.ride ? 0 : player.y)
    }
    const player = self()
    if (player) {
      nearest = [...RIDES].sort((a, b) => Math.hypot(player.x - a.entry.x, player.z - a.entry.z) - Math.hypot(player.x - b.entry.x, player.z - b.entry.z))[0]!
      canBoard = Math.hypot(player.x - nearest.entry.x, player.z - nearest.entry.z) <= nearest.radius
      if (stage.clientWidth < 700 && joined) {
        const pose = characterPose(player, display), next = new THREE.Vector3(pose.x * .8, .1, pose.z * .8)
        const delta = next.sub(controls.target).multiplyScalar(1 - Math.exp(-dt * 3))
        camera.position.add(delta); controls.target.add(delta)
      }
    }
    updateHUD(player); drawMap(player); controls.update(); renderer.render(scene, camera)
    frame = requestAnimationFrame(animate)
  }
  function disposeObject(object: THREE.Object3D, all: boolean) {
    object.traverse(child => {
      if (child instanceof THREE.Sprite) { child.material.map?.dispose(); child.material.dispose() }
      else if (all && child instanceof THREE.Mesh) { child.geometry.dispose(); for (const material of Array.isArray(child.material) ? child.material : [child.material]) material.dispose() }
    })
  }
  const observer = new ResizeObserver(resize); observer.observe(stage)
  window.addEventListener('pagehide', () => {
    disposed = true; clearTimeout(reconnect); clearTimeout(toastTimer); clearInterval(inputTimer); cancelAnimationFrame(frame)
    socket?.close(); observer.disconnect(); controls.dispose(); window.removeEventListener('keydown', keydown); window.removeEventListener('keyup', keyup)
    window.removeEventListener('blur', clearInput); document.removeEventListener('visibilitychange', clearInput)
    disposeObject(scene, true); renderer.dispose()
  }, { once: true })
  resize(); connect(); frame = requestAnimationFrame(animate)
}
