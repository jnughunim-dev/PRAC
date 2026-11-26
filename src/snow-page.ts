import { cameraPointToScreen, FingerTracker, type WaterPoint } from './water-touch.ts'
import { SnowWorld } from './snow-simulation.ts'
import { SnowRenderer, cloudSprite } from './snow-renderer.ts'
import './snow-style.css'

type Mouth = { x: number; y: number; width: number; open: number }
export function mountSnow() {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#b5c6d0')
  document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
    <main class="snow-scene" data-mode="idle">
      <div class="snow-stage" aria-label="사람의 몸에 쌓이는 눈과 손으로 지우는 입김 카메라"></div>
      <video class="snow-video" playsinline muted aria-hidden="true"></video>
      <canvas class="snow-canvas" aria-hidden="true"></canvas><div class="snow-vignette"></div>
      <header class="snow-header"><span>EXPERIMENT 008 <i></i> A LITTLE WINTER, WITH YOU.</span><div class="snow-status"><i></i><span>CAMERA OFF</span></div></header>
      <aside class="snow-stats"><div><span>SNOWFLAKES</span><b id="snow-count">0</b></div><i></i><div><span>HUMAN SEG</span><b id="snow-person">—</b></div></aside>
      <div class="snow-entry"><div><span class="snow-entry-symbol">❄</span><span class="snow-eyebrow">YOUR VERY OWN SNOW DAY</span><h2>오늘은, 눈 오는 날.</h2><p>검지로 구름을 콕 찔러 보세요.<br>머리와 어깨 위로 눈이 소복이 쌓여요.<br>입을 벌려 김을 만들고, 손끝으로 그려 보세요.</p><button class="snow-start" type="button">카메라 켜기 <span>↗</span></button><button class="snow-preview" type="button">카메라 없이 미리보기</button><p class="snow-message" role="status" aria-live="polite"></p></div></div>
      <div class="snow-brand"><h1>Snow<span>❋</span></h1><p class="snow-guide">작은 구름에, 나만의 겨울을 담아요.</p></div>
      <div class="snow-controls"><button class="snow-breath" type="button" hidden>입김 만들기</button><button class="snow-clear" type="button">눈·김 초기화 <span>↻</span></button><i></i><button class="snow-camera" type="button" hidden>카메라 끄기</button></div>
      <footer class="snow-footer"><span>TOUCH A CLOUD. CATCH A SNOWFLAKE.</span><span>영상은 이 기기에서만 처리합니다.</span></footer>
    </main>`
  const root = document.querySelector<HTMLElement>('.snow-scene')!, stage = root.querySelector<HTMLElement>('.snow-stage')!
  const video = root.querySelector<HTMLVideoElement>('.snow-video')!, canvas = root.querySelector<HTMLCanvasElement>('.snow-canvas')!, ctx = canvas.getContext('2d')!
  const entry = root.querySelector<HTMLElement>('.snow-entry')!, message = root.querySelector<HTMLElement>('.snow-message')!
  const startButton = root.querySelector<HTMLButtonElement>('.snow-start')!, preview = root.querySelector<HTMLButtonElement>('.snow-preview')!
  const cameraButton = root.querySelector<HTMLButtonElement>('.snow-camera')!, breathButton = root.querySelector<HTMLButtonElement>('.snow-breath')!
  const countText = root.querySelector('#snow-count')!, personText = root.querySelector('#snow-person')!, statusText = root.querySelector('.snow-status span')!
  const sprite = cloudSprite(), tracker = new FingerTracker()
  let renderer: SnowRenderer
  try { renderer = new SnowRenderer(video); stage.append(renderer.renderer.domElement) }
  catch { message.textContent = '3D 카메라 화면을 열 수 없어요. WebGL 2를 지원하는 브라우저에서 열어 주세요.'; startButton.disabled = preview.disabled = true; return }
  let width = 1, height = 1, ratio = 1, world = new SnowWorld(1, 1)
  let mode: 'idle' | 'loading' | 'live' | 'demo' | 'error' = 'idle', disposed = false, generation = 0
  let stream: MediaStream | null = null, worker: Worker | null = null, busy = false, frame = 0, previous = 0, lastCapture = 0, lastVideo = -1
  let mouth: Mouth | null = null, mouthAt = 0, lastMask = 0, fingersAt = 0, points: WaterPoint[] = [], demoBreathUntil = 0
  let rejectInit: ((error: Error) => void) | null = null, initTimer = 0, pointerPrevious: WaterPoint | null = null, lastCount = -1, lastPerson = ''
  function setMode(next: typeof mode) {
    mode = next; root.dataset.mode = next; entry.hidden = next === 'live' || next === 'demo'
    startButton.disabled = preview.disabled = next === 'loading'
    startButton.innerHTML = next === 'loading' ? '겨울 준비 중… <span>◌</span>' : '카메라 켜기 <span>↗</span>'
    cameraButton.hidden = next === 'idle' || next === 'error'; cameraButton.textContent = next === 'loading' ? '취소' : next === 'demo' ? '카메라 켜기' : '카메라 끄기'
    breathButton.hidden = next !== 'demo'
    statusText.textContent = next === 'live' ? 'CAMERA LIVE' : next === 'demo' ? 'PREVIEW' : next === 'loading' ? 'PREPARING' : 'CAMERA OFF'
    root.querySelector('.snow-guide')!.textContent = next === 'live' ? '구름을 콕 · 입을 벌려 후— · 검지로 그림 그리기' : next === 'demo' ? '구름을 클릭해 눈을 내리고, 입김 버튼을 누른 뒤 화면을 쓸어 보세요.' : '작은 구름에, 나만의 겨울을 담아요.'
  }
  function release() {
    worker?.terminate(); worker = null; busy = false; stream?.getTracks().forEach(track => track.stop()); stream = null
    video.pause(); video.srcObject = null; tracker.reset(); points = []; mouth = null; world.surface.clear(); world.poke([])
    clearTimeout(initTimer); rejectInit?.(new Error('cancelled')); rejectInit = null; lastVideo = -1
  }
  function stop() { generation++; release(); world.reset(); renderer.frost.clear(); setMode('idle'); message.textContent = '' }
  function fail(error: unknown, session: number) {
    if (disposed || session !== generation) return
    console.warn('Snow:', error); generation++; release(); setMode('error')
    const name = error instanceof Error ? error.name : ''
    message.textContent = name === 'NotAllowedError' ? '주소 표시줄에서 카메라 사용을 허용한 뒤 다시 켜 주세요.' : name === 'NotFoundError' ? '연결된 카메라를 찾지 못했어요.' : name === 'NotReadableError' ? '다른 앱에서 카메라를 사용 중인지 확인해 주세요.' : error instanceof Error ? error.message : '카메라를 다시 켜 주세요.'
  }
  function map(point: WaterPoint) { return cameraPointToScreen(point, video.videoWidth || 1280, video.videoHeight || 720, width, height) }
  function result(data: { landmarks: WaterPoint[][]; mouth?: Mouth | null; mask?: Uint8Array; maskWidth: number; maskHeight: number; timestamp: number }) {
    const fingers = tracker.update(data.landmarks, data.timestamp).filter(tip => tip.id.endsWith(':8'))
    points = fingers.map(map); fingersAt = performance.now()
    world.poke(points.map(point => ({ x: point.x * width, y: point.y * height })))
    for (let i = 0; i < fingers.length; i++) {
      const tip = fingers[i]!, to = points[i]!, from = tip.fresh ? to : map(tip.previous)
      renderer.frost.wipe(from, to, 17 / height, width / height)
    }
    if (data.mask) {
      world.surface.update(data.mask, data.maskWidth, data.maskHeight)
      world.surface.configure(width, height, video.videoWidth || 1280, video.videoHeight || 720); lastMask = performance.now()
    }
    if (data.mouth !== undefined) { mouth = data.mouth; mouthAt = performance.now() }
  }
  function init(session: number) {
    return new Promise<void>((resolve, reject) => {
      const active = new Worker(new URL('./snow-worker.ts', import.meta.url), { type: 'module' }); worker = active; rejectInit = reject
      initTimer = window.setTimeout(() => reject(new Error('인식 모델을 준비하는 데 시간이 걸려요. 다시 시도해 주세요.')), 45000)
      active.onmessage = event => {
        if (session !== generation || disposed) return
        const data = event.data
        if (data.type === 'ready') { clearTimeout(initTimer); rejectInit = null; resolve() }
        else if (data.type === 'progress') message.textContent = data.message
        else if (data.type === 'result') { busy = false; if (!document.hidden) result(data) }
        else if (data.type === 'error') {
          console.warn('Snow recognition:', data.message)
          const error = new Error('손·사람·얼굴 인식을 준비하지 못했어요. 다시 켜 주세요.')
          if (rejectInit) { clearTimeout(initTimer); rejectInit = null; reject(error) } else fail(error, session)
        }
      }
      active.onerror = () => {
        if (session !== generation || disposed) return
        const error = new Error('인식 작업을 불러오지 못했어요. 새로고침 후 다시 시도해 주세요.')
        if (rejectInit) { clearTimeout(initTimer); rejectInit = null; reject(error) } else fail(error, session)
      }
      active.postMessage({ type: 'init', root: new URL(`${import.meta.env.BASE_URL}vendor/mediapipe`, location.origin).href, wasmRoot: new URL(`${import.meta.env.BASE_URL}vendor/mediapipe/wasm`, location.origin).href })
    })
  }
  async function start() {
    if (mode === 'loading' || disposed) return
    generation++; const session = generation; release(); world.reset(); renderer.frost.clear(); setMode('loading'); message.textContent = '브라우저에서 카메라 사용을 허용해 주세요.'
    try {
      if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error('카메라는 localhost 또는 HTTPS에서 사용할 수 있어요. 컴퓨터에서 http://localhost:5173/?view=snow 를 열어 주세요.')
      const capture = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } } })
      if (session !== generation || disposed) { capture.getTracks().forEach(track => track.stop()); return }
      stream = capture; video.srcObject = capture; await video.play()
      if (session !== generation || disposed) return
      await init(session)
      if (session !== generation || disposed) return
      capture.getVideoTracks()[0]?.addEventListener('ended', () => fail(new Error('카메라 연결이 끝났어요. 다시 켜 주세요.'), session), { once: true })
      setMode('live'); lastCapture = 0; lastMask = performance.now(); message.textContent = ''
    } catch (error) { fail(error, session) }
  }
  startButton.addEventListener('click', start)
  cameraButton.addEventListener('click', () => { if (mode === 'demo') void start(); else stop() })
  function demoSurface() {
    const w = 160, h = Math.round(160 * height / width), mask = new Uint8Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const xx = x / w, yy = y / h
      if (((xx - .5) / .075) ** 2 + ((yy - .51) / .10) ** 2 < 1 || ((xx - .5) / .23) ** 2 + ((yy - .94) / .31) ** 2 < 1) mask[y * w + x] = 1
    }
    world.surface.update(mask, w, h); world.surface.configure(width, height, width, height)
  }
  preview.addEventListener('click', () => { generation++; release(); world.reset(); renderer.frost.clear(); demoSurface(); setMode('demo') })
  breathButton.addEventListener('click', () => { demoBreathUntil = world.time + 2 })
  root.querySelector('.snow-clear')!.addEventListener('click', () => { world.reset(); renderer.frost.clear() })
  function pointer(event: PointerEvent) {
    if (mode !== 'demo') return
    const rect = stage.getBoundingClientRect(), point = { x: (event.clientX - rect.left) / width, y: (event.clientY - rect.top) / height }
    world.poke([{ x: point.x * width, y: point.y * height }]); renderer.frost.wipe(pointerPrevious ?? point, point, 17 / height, width / height); pointerPrevious = point
  }
  stage.addEventListener('pointermove', pointer); stage.addEventListener('pointerdown', pointer)
  stage.addEventListener('pointerleave', () => { pointerPrevious = null; if (mode === 'demo') world.poke([]) })
  stage.addEventListener('pointercancel', () => { pointerPrevious = null })
  function resize() {
    const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight), dpr = Math.min(devicePixelRatio || 1, 1.75)
    if (width === w && height === h && ratio === dpr) return
    width = w; height = h; ratio = dpr; renderer.resize(w, h); world = new SnowWorld(w, h)
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    tracker.reset(); points = []; mouth = null; if (mode === 'demo') demoSurface()
  }
  function paint() {
    ctx.clearRect(0, 0, width, height)
    if (mode === 'demo') {
      ctx.fillStyle = '#dbe8f12b'; ctx.strokeStyle = '#eaf5ff55'; ctx.lineWidth = 1
      ctx.beginPath(); ctx.ellipse(width * .5, height * .51, width * .075, height * .1, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
      ctx.beginPath(); ctx.ellipse(width * .5, height * .94, width * .23, height * .31, 0, Math.PI, Math.PI * 2); ctx.lineTo(width * .73, height); ctx.lineTo(width * .27, height); ctx.closePath(); ctx.fill(); ctx.stroke()
    }
    for (const cloud of world.clouds) {
      const bounce = Math.max(0, 1 - (world.time - cloud.pulse) / .45), scale = 1 - Math.sin(bounce * Math.PI) * .075
      const w = cloud.width * scale
      ctx.globalAlpha = cloud.until > world.time ? 1 : .88
      ctx.drawImage(sprite, cloud.x - w * .5, cloud.y - w * .28, w, w * 210 / 360)
      if (cloud.until > world.time) { ctx.fillStyle = '#edf7ffb3'; ctx.font = '11px system-ui'; ctx.textAlign = 'center'; ctx.fillText('❄', cloud.x, cloud.y + w * .37) }
    }
    ctx.globalAlpha = 1
    for (const flake of world.flakes) {
      ctx.globalAlpha = Math.min(1, (90 - flake.age) / 5) * (flake.contact ? .97 : .78)
      ctx.fillStyle = '#f7fbff'; ctx.beginPath(); ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2); ctx.fill()
      if (!flake.contact && flake.radius > 2.7) {
        const a = world.time * .5 + flake.phase, radius = flake.radius * 1.6
        ctx.strokeStyle = '#f1f8ffb3'; ctx.lineWidth = .65; ctx.beginPath()
        for (let i = 0; i < 3; i++) { const angle = a + i * Math.PI / 3, dx = Math.cos(angle) * radius, dy = Math.sin(angle) * radius; ctx.moveTo(flake.x - dx, flake.y - dy); ctx.lineTo(flake.x + dx, flake.y + dy) }
        ctx.stroke()
      }
    }
    ctx.globalAlpha = 1
    if (mode === 'live') for (const p of points) {
      ctx.strokeStyle = '#e5f6ffad'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.x * width, p.y * height, 8, 0, Math.PI * 2); ctx.stroke()
      ctx.fillStyle = '#f9fdff'; ctx.beginPath(); ctx.arc(p.x * width, p.y * height, 2, 0, Math.PI * 2); ctx.fill()
    }
  }
  function animate(now: number) {
    frame = 0; if (disposed || document.hidden) return
    const dt = previous ? Math.min(.05, (now - previous) / 1000) : 0; previous = now
    if (mode === 'live' && worker && !busy && video.readyState >= 2 && video.currentTime !== lastVideo && now - lastCapture >= 1000 / 24) {
      busy = true; lastCapture = now; lastVideo = video.currentTime
      const session = generation, active = worker
      void createImageBitmap(video, { resizeWidth: 640, resizeHeight: Math.round(640 * video.videoHeight / video.videoWidth), resizeQuality: 'low' }).then(bitmap => {
        if (session !== generation || disposed) { bitmap.close(); return }
        active.postMessage({ type: 'frame', bitmap, timestamp: now }, [bitmap])
      }).catch(error => fail(error, session))
    }
    if (mode === 'live') {
      if (now - fingersAt > 350 && points.length) { points = []; tracker.reset(); world.poke([]) }
      if (now - lastMask > 850) world.surface.clear()
      if (mouth && now - mouthAt < 600 && mouth.open > .20 && world.falling) {
        renderer.frost.breathe(map(mouth), mouth.width * Math.max(width / (video.videoWidth || 1280), height / (video.videoHeight || 720)) * (video.videoWidth || 1280) / width, dt, width / height)
      }
    }
    if (mode === 'demo' && world.time < demoBreathUntil) renderer.frost.breathe({ x: .5, y: .55 }, .09, dt, width / height)
    world.step(dt); renderer.draw(video, mode === 'live', dt); paint()
    if (lastCount !== world.flakes.length) { lastCount = world.flakes.length; countText.textContent = String(lastCount) }
    const label = mode === 'demo' ? 'DEMO' : world.surface.present ? 'ON' : '—'
    if (label !== lastPerson) { lastPerson = label; personText.textContent = label }
    frame = requestAnimationFrame(animate)
  }
  function visibility() {
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0; tracker.reset(); points = []; mouth = null; world.surface.clear(); world.poke([]) }
    else if (!frame && !disposed) { previous = 0; if (mode === 'demo') demoSurface(); frame = requestAnimationFrame(animate) }
  }
  document.addEventListener('visibilitychange', visibility)
  const observer = new ResizeObserver(resize); observer.observe(stage)
  window.addEventListener('pagehide', () => { disposed = true; generation++; release(); cancelAnimationFrame(frame); observer.disconnect(); document.removeEventListener('visibilitychange', visibility); renderer.dispose() }, { once: true })
  resize(); frame = requestAnimationFrame(animate)
}
