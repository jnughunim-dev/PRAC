import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { buildClawMachine, createRubberDuck } from './claw-model.ts'
import { BED_Y, DUCK_COUNT, OUTLET, PRIZE_SECONDS, ClawGame, type ClawPhase } from './claw-game.ts'
import './claw-style.css'

const phases: Record<ClawPhase, { title: string; detail: string; index: number }> = {
  aiming: { title: '러버덕을 골라 보세요', detail: '방향키로 몸통 중심에 집게를 맞춘 뒤, SPACE를 누르세요.', index: 0 },
  lowering: { title: '집게가 내려갑니다', detail: '지금부터는 기계가 알아서 움직여요. 잠시 지켜봐 주세요.', index: 1 },
  closing: { title: '살며시, 꼭 잡기', detail: '세 개의 집게가 러버덕을 감싸고 있어요.', index: 2 },
  lifting: { title: '이번에는 잡혔을까요?', detail: '흔들리는 러버덕은 중간에 미끄러질 수도 있어요.', index: 3 },
  transporting: { title: '출구를 향해 이동 중', detail: '끝까지 잘 잡고 있어야 할 텐데요.', index: 4 },
  opening: { title: '집게를 펼치는 중', detail: '출구 위에서 러버덕을 놓아 줍니다.', index: 4 },
  delivering: { title: '선물이 내려오는 길', detail: '출구 아래를 확인해 보세요.', index: 4 },
  returning: { title: '다음 기회를 준비 중', detail: '집게가 제자리로 돌아오면 다시 조작할 수 있어요.', index: 4 },
}

export function mountClaw() {
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', '#e7e9df')
  document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
    <main class="claw-scene" aria-label="3D 러버덕 인형뽑기">
      <div class="claw-editorial">
        <div class="claw-kicker"><span></span> THE LITTLE ARCADE <i>NO. 005</i></div>
        <h1>LUCKY<br><em>DUCK.</em><span class="claw-title-star" aria-hidden="true">✳</span></h1>
        <p class="claw-intro">작은 행운을, 하나 건져 올려요.<br>유리 너머 노란 친구가 기다리고 있어요.</p>
        <div class="claw-score"><div><span>데려온 러버덕</span><strong id="claw-won">00 <small>/ ${DUCK_COUNT}</small></strong></div><div><span>도전 횟수</span><strong id="claw-attempts">00</strong></div></div>
        <div class="claw-live" role="status" aria-live="polite"><span class="claw-state-dot"></span><div><h2 id="claw-phase-title"></h2><p id="claw-phase-detail"></p></div></div>
        <div class="claw-steps" aria-hidden="true">${['조준', '하강', '집기', '상승', '배출'].map((label, i) => `<span data-step="${i}"><i>${String(i + 1).padStart(2, '0')}</i>${label}</span>`).join('')}</div>
        <button class="claw-restock" type="button">러버덕 다시 채우기 <span>↻</span></button>
      </div>
      <div class="claw-stage" aria-label="러버덕 인형뽑기 기계. 드래그하면 기계 자체를 360도 회전할 수 있습니다."></div>
      <aside class="claw-map"><div><span>TOP VIEW</span><span>↑ 뒤</span></div><canvas width="300" height="240" aria-label="집게와 러버덕의 위에서 본 위치"></canvas><p>출구 <span>↓ 앞</span></p></aside>
      <div class="claw-controls">
        <div class="claw-direction-pad" aria-label="집게 이동">
          <button data-direction="ArrowUp" aria-label="집게 뒤로 이동" title="뒤로">↑</button>
          <button data-direction="ArrowLeft" aria-label="집게 왼쪽 이동" title="왼쪽">←</button>
          <span aria-hidden="true">MOVE</span>
          <button data-direction="ArrowRight" aria-label="집게 오른쪽 이동" title="오른쪽">→</button>
          <button data-direction="ArrowDown" aria-label="집게 앞으로 이동" title="앞으로">↓</button>
        </div>
        <div class="claw-control-divider"></div>
        <button class="claw-drop" type="button"><span class="claw-drop-icon" aria-hidden="true">↓</span><span><b>집게 내리기</b><kbd>SPACE</kbd></span></button>
      </div>
      <button class="claw-front-view" type="button" title="기계를 정면으로 돌리기">↺ 정면으로</button>
      <div class="claw-prize" hidden role="status" aria-live="polite" aria-label="러버덕을 뽑았어요!">
        <div class="claw-prize-card"><span class="claw-prize-kicker">A LITTLE LUCK, ALL YOURS.</span>
          <div class="claw-prize-model"></div><h2>LUCKY YOU!</h2><p>러버덕을 뽑았어요!</p>
        </div>
      </div>
      <footer class="claw-footer"><span>한 번 누르면, 행운에 맡겨 보세요.</span><span>드래그로 기계 360° 회전 <i>↔</i></span></footer>
    </main>`
  const root = document.querySelector<HTMLElement>('.claw-scene')!
  const stage = root.querySelector<HTMLElement>('.claw-stage')!
  const drop = root.querySelector<HTMLButtonElement>('.claw-drop')!
  const restock = root.querySelector<HTMLButtonElement>('.claw-restock')!
  const frontView = root.querySelector<HTMLButtonElement>('.claw-front-view')!
  const prizeOverlay = root.querySelector<HTMLElement>('.claw-prize')!
  const prizeStage = root.querySelector<HTMLElement>('.claw-prize-model')!
  const directionButtons = [...root.querySelectorAll<HTMLButtonElement>('[data-direction]')]
  const map = root.querySelector<HTMLCanvasElement>('.claw-map canvas')!.getContext('2d')!
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  } catch {
    stage.innerHTML = '<p class="claw-webgl-error">3D 화면을 열 수 없습니다.<br>WebGL을 지원하는 브라우저에서 다시 열어 주세요.</p>'
    drop.disabled = true; restock.disabled = true; directionButtons.forEach(button => { button.disabled = true })
    return
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.22
  renderer.domElement.setAttribute('aria-hidden', 'true')
  stage.append(renderer.domElement)
  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog('#e7e9df', 22, 70)
  const environment = new RoomEnvironment()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const environmentTarget = pmrem.fromScene(environment, .04)
  scene.environment = environmentTarget.texture
  environment.dispose(); pmrem.dispose()
  const camera = new THREE.PerspectiveCamera(34, 1, .1, 100)
  // The camera stays in front. Dragging rotates the complete cabinet and its contents.
  const turntable = new THREE.Group()
  turntable.position.y = 3
  const contents = new THREE.Group(); contents.position.y = -3
  turntable.add(contents); scene.add(turntable)
  let targetYaw = 0, targetPitch = 0
  let drag: { id: number; x: number; y: number } | null = null
  function pointerDown(event: PointerEvent) {
    if (event.button !== 0 || drag) return
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY }
    renderer.domElement.setPointerCapture(event.pointerId)
    stage.classList.add('is-dragging')
  }
  function pointerMove(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return
    targetYaw += (event.clientX - drag.x) * .008
    targetPitch = THREE.MathUtils.clamp(targetPitch + (event.clientY - drag.y) * .005, -.22, .42)
    drag.x = event.clientX; drag.y = event.clientY
  }
  function pointerUp(event: PointerEvent) {
    if (event.pointerId !== drag?.id) return
    drag = null; stage.classList.remove('is-dragging')
  }
  renderer.domElement.addEventListener('pointerdown', pointerDown)
  renderer.domElement.addEventListener('pointermove', pointerMove)
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    renderer.domElement.addEventListener(name, pointerUp as EventListener)
  }
  frontView.addEventListener('click', () => {
    targetYaw = Math.round(turntable.rotation.y / (Math.PI * 2)) * Math.PI * 2
    targetPitch = 0
  })
  const hemisphere = new THREE.HemisphereLight('#ffffff', '#aab6a3', 1.8)
  scene.add(hemisphere)
  const key = new THREE.DirectionalLight('#fff8e9', 3.8)
  key.position.set(-4, 10, 7); key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.camera.left = -7; key.shadow.camera.right = 7
  key.shadow.camera.top = 8; key.shadow.camera.bottom = -6
  key.shadow.camera.near = .5; key.shadow.camera.far = 28
  key.shadow.normalBias = .025; key.shadow.bias = -.0001
  key.shadow.radius = 4
  scene.add(key)
  const fill = new THREE.DirectionalLight('#d8e9ff', 2)
  fill.position.set(6, 5, -4); scene.add(fill)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: '#e7e9df', roughness: .9 }))
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.position.y = -.012; scene.add(floor)
  const machine = buildClawMachine()
  contents.add(machine.root)
  const duckMeshes: THREE.Group[] = []
  let game = new ClawGame()
  const held = new Set<string>()
  let frame = 0, previous = 0, accumulator = 0, lastHUD = ''

  function addDucks() {
    for (const old of duckMeshes) contents.remove(old)
    duckMeshes.length = 0
    for (const duck of game.ducks) {
      const model = createRubberDuck(duck.id)
      model.scale.setScalar(duck.scale)
      duckMeshes.push(model); contents.add(model)
    }
  }
  addDucks()

  function resize() {
    const width = stage.clientWidth, height = stage.clientHeight
    renderer.setSize(width, height)
    camera.aspect = width / Math.max(height, 1)
    const distance = Math.max(8.2, 6.5 / camera.aspect) / (2 * Math.tan(THREE.MathUtils.degToRad(17)))
    camera.position.set(0, 3, distance)
    camera.lookAt(0, 3, 0)
    camera.updateProjectionMatrix()
  }

  function updateHUD() {
    const signature = `${game.phase}/${game.won}/${game.attempts}/${game.result}`
    if (signature === lastHUD) return
    lastHUD = signature
    const phase = phases[game.phase]
    root.querySelector('#claw-phase-title')!.textContent = phase.title
    root.querySelector('#claw-phase-detail')!.textContent = game.phase === 'aiming' && game.result ? game.result : phase.detail
    root.querySelector('#claw-won')!.innerHTML = `${String(game.won).padStart(2, '0')} <small>/ ${DUCK_COUNT}</small>`
    root.querySelector('#claw-attempts')!.textContent = String(game.attempts).padStart(2, '0')
    root.dataset.locked = String(game.locked)
    drop.disabled = game.locked || !game.remaining
    drop.querySelector('b')!.textContent = game.locked ? '진행 중이에요' : game.remaining ? '집게 내리기' : '모두 데려왔어요!'
    directionButtons.forEach(button => { button.disabled = game.locked })
    restock.disabled = game.locked
    root.querySelectorAll<HTMLElement>('[data-step]').forEach(step => {
      step.classList.toggle('is-active', Number(step.dataset.step) === phase.index)
    })
  }

  function drawMap() {
    map.clearRect(0, 0, 300, 240)
    map.fillStyle = '#dce3da'; map.fillRect(12, 12, 276, 216)
    map.fillStyle = '#254c88'; map.fillRect(150 - OUTLET.halfWidth * 75, 120 + OUTLET.back * 74, OUTLET.halfWidth * 150, 62)
    for (const duck of game.ducks) {
      if (duck.state === 'won' || duck.state === 'chute') continue
      map.fillStyle = duck.state === 'held' ? '#fa9948' : '#edbd35'
      map.beginPath(); map.arc(150 + duck.x * 75, 120 + duck.z * 74, 8, 0, Math.PI * 2); map.fill()
    }
    const x = 150 + game.claw.x * 75, y = 120 + game.claw.z * 74
    map.strokeStyle = '#163d52'; map.lineWidth = 2
    map.beginPath(); map.arc(x, y, 16, 0, Math.PI * 2); map.stroke()
    map.beginPath(); map.moveTo(x - 22, y); map.lineTo(x + 22, y); map.moveTo(x, y - 22); map.lineTo(x, y + 22); map.stroke()
  }

  let prizeRenderer: THREE.WebGLRenderer | undefined
  let prizeEnvironment: THREE.WebGLRenderTarget | undefined
  const prizeScene = new THREE.Scene()
  const prizeCamera = new THREE.PerspectiveCamera(32, 1, .1, 20)
  prizeCamera.position.set(1.05, .43, 2.7); prizeCamera.lookAt(0, .05, 0)
  let prizeModel: THREE.Group | undefined, lastPrizeId = -1
  function showPrize() {
    const prize = game.visiblePrize
    if (!prize) { prizeOverlay.hidden = true; return }
    if (!prizeRenderer) {
      prizeRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
      prizeRenderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
      prizeRenderer.toneMapping = THREE.ACESFilmicToneMapping
      prizeRenderer.toneMappingExposure = 1.15
      prizeRenderer.domElement.setAttribute('aria-hidden', 'true')
      prizeStage.append(prizeRenderer.domElement)
      const environment = new RoomEnvironment()
      const generator = new THREE.PMREMGenerator(prizeRenderer)
      prizeEnvironment = generator.fromScene(environment, .04)
      prizeScene.environment = prizeEnvironment.texture
      environment.dispose(); generator.dispose()
      prizeScene.add(new THREE.HemisphereLight('#ffffff', '#d2b56a', 2))
      const light = new THREE.DirectionalLight('#fff7de', 4)
      light.position.set(-2, 4, 5); prizeScene.add(light)
    }
    if (lastPrizeId !== prize.duckId) {
      lastPrizeId = prize.duckId
      if (prizeModel) prizeScene.remove(prizeModel)
      prizeModel = duckMeshes[prize.duckId]!.clone(true)
      prizeModel.visible = true
      prizeModel.position.set(0, -.03, 0); prizeModel.scale.setScalar(1)
      prizeScene.add(prizeModel)
      prizeOverlay.hidden = false
      prizeOverlay.style.animation = 'none'
      void prizeOverlay.offsetWidth
      prizeOverlay.style.animation = ''
    }
    const elapsed = game.time - prize.startedAt
    prizeModel!.rotation.set(-.04, -.25 + Math.sin(elapsed * 1.5) * .35, .02, 'YXZ')
    const size = prizeStage.clientWidth
    if (prizeRenderer.domElement.clientWidth !== size || prizeRenderer.domElement.width !== Math.round(size * prizeRenderer.getPixelRatio())) {
      prizeRenderer.setSize(size, size)
    }
    prizeRenderer.render(prizeScene, prizeCamera)
  }

  function animate(now: number) {
    frame = 0
    const dt = previous ? Math.min(.05, (now - previous) / 1000) : 0
    previous = now; accumulator += dt
    while (accumulator >= 1 / 120) {
      game.move(Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft')), Number(held.has('ArrowDown')) - Number(held.has('ArrowUp')), 1 / 120)
      game.step(1 / 120)
      accumulator -= 1 / 120
    }
    machine.bridge.position.x = game.claw.x
    machine.trolley.position.set(game.claw.x, 5.1, game.claw.z)
    machine.claw.position.set(game.claw.x, game.claw.y, game.claw.z)
    machine.claw.rotation.z = game.locked ? Math.sin(game.time * 2.8) * .012 : 0
    machine.setClosure(game.claw.closure)
    const cableLength = Math.max(.06, 5.02 - (game.claw.y + .08))
    machine.cable.scale.y = cableLength
    machine.cable.position.set(game.claw.x, game.claw.y + .08 + cableLength / 2, game.claw.z)
    machine.target.position.set(game.claw.x, BED_Y + .014, game.claw.z)
    machine.target.visible = !game.locked
    game.ducks.forEach((duck, index) => {
      const model = duckMeshes[index]!
      model.visible = duck.state !== 'won' || game.time - duck.wonAt < PRIZE_SECONDS
      model.position.set(duck.x, duck.y, duck.z)
      model.rotation.set(duck.pitch, duck.yaw, duck.roll, 'YXZ')
    })
    const turn = 1 - Math.exp(-dt * 14)
    turntable.rotation.set(
      THREE.MathUtils.lerp(turntable.rotation.x, targetPitch, turn),
      THREE.MathUtils.lerp(turntable.rotation.y, targetYaw, turn), 0, 'YXZ')
    turntable.position.y = 3 * Math.cos(turntable.rotation.x) + 1.95 * Math.abs(Math.sin(turntable.rotation.x))
    updateHUD(); drawMap(); renderer.render(scene, camera); showPrize()
    if (!document.hidden) frame = requestAnimationFrame(animate)
  }

  function begin() {
    if (!game.start()) return
    held.clear(); directionButtons.forEach(button => button.classList.remove('is-pressed')); updateHUD()
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
    if (event.key.startsWith('Arrow')) {
      event.preventDefault()
      if (!game.locked) held.add(event.key)
    } else if (event.code === 'Space' && !(event.target as HTMLElement).closest('button')) {
      event.preventDefault()
      if (!event.repeat) begin()
    }
  }
  function onKeyUp(event: KeyboardEvent) { held.delete(event.key) }
  function clearInput() { held.clear(); directionButtons.forEach(button => button.classList.remove('is-pressed')) }
  directionButtons.forEach(button => {
    button.addEventListener('pointerdown', event => {
      event.preventDefault()
      if (game.locked) return
      button.setPointerCapture(event.pointerId); held.add(button.dataset.direction!); button.classList.add('is-pressed')
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, () => {
      held.delete(button.dataset.direction!); button.classList.remove('is-pressed')
    })
  })
  drop.addEventListener('click', begin)
  restock.addEventListener('click', () => {
    if (game.locked) return
    clearInput(); game = new ClawGame(); lastPrizeId = -1; prizeOverlay.hidden = true; updateHUD()
  })
  function visibility() {
    clearInput()
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0 }
    else if (!frame) { previous = 0; accumulator = 0; frame = requestAnimationFrame(animate) }
  }
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', clearInput)
  document.addEventListener('visibilitychange', visibility)
  const observer = new ResizeObserver(resize); observer.observe(stage)
  window.addEventListener('pagehide', () => {
    cancelAnimationFrame(frame); observer.disconnect()
    window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp)
    window.removeEventListener('blur', clearInput); document.removeEventListener('visibilitychange', visibility)
    const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), textures = new Set<THREE.Texture>()
    scene.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return
      geometries.add(object.geometry)
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        materials.add(material)
        for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value)
      }
    })
    geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose()); textures.forEach(texture => texture.dispose())
    environmentTarget.dispose(); renderer.dispose()
    prizeEnvironment?.dispose(); prizeRenderer?.dispose()
  }, { once: true })
  resize(); updateHUD(); frame = requestAnimationFrame(animate)
}
