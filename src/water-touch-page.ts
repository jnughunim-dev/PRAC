import { cameraPointToScreen, FingerTracker, type FingerTip, type WaterPoint } from './water-touch.ts'
import { WaterRenderer } from './water-renderer.ts'
import './water-touch-style.css'

type Phase = 'idle' | 'loading' | 'live' | 'demo' | 'error'
export function mountWaterTouch() {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#0c2027')
  document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
    <main class="water-scene" data-phase="idle">
      <div class="water-stage" aria-label="손끝의 움직임에 반응하는 물결 카메라"></div>
      <video class="water-video" playsinline muted aria-hidden="true"></video>
      <canvas class="water-markers" aria-hidden="true"></canvas>
      <div class="water-shade" aria-hidden="true"></div>
      <header class="water-header"><span class="water-kicker">EXPERIMENT 007 <i></i> AN INTERACTIVE WATER STUDY</span><div class="water-live"><i></i><span id="water-status">CAMERA OFF</span></div></header>
      <aside class="water-stats" aria-label="손 인식 상태"><div><span>HANDS</span><strong id="water-hand-count">0<small>/ 2</small></strong></div><i></i><div><span>FINGERTIPS</span><strong id="water-finger-count">0<small>/ 10</small></strong></div></aside>
      <div class="water-intro"><div class="water-intro-card"><div class="water-emblem" aria-hidden="true"><i></i><i></i><i></i><b>↓</b></div><span class="water-intro-eyebrow">A SURFACE THAT FEELS YOU.</span><h2>손끝으로<br>물을 만져 보세요.</h2><p class="water-intro-copy">카메라를 향해 두 손을 펼쳐 보세요.<br>열 개의 손끝을 따라 물결이 번져요.</p><button class="water-start" type="button">카메라 켜기 <span>↗</span></button><button class="water-preview" type="button">카메라 없이 물결 미리보기</button><p class="water-message" role="status" aria-live="polite"></p></div></div>
      <div class="water-brand"><div class="water-wordmark">Water<span>Touch</span><sup>07</sup></div><p id="water-guide">손끝의 작은 움직임이, 화면 가득 물결이 되는 순간.</p></div>
      <div class="water-controls"><label class="water-intensity">물결 강도 <input type="range" min="0.3" max="1.8" step="0.05" value="1" aria-label="물결 강도"><output>1.0</output></label><i class="water-control-divider"></i><button class="water-show-markers" type="button" aria-pressed="true">손끝 표시 <span>ON</span></button><button class="water-reset" type="button" aria-label="물결 초기화" title="물결 초기화">↻</button><button class="water-camera-toggle" type="button" hidden>카메라 끄기</button></div>
      <footer class="water-footer"><span>MEDIAPIPE HAND TRACKING <i>·</i> TWO HANDS, TEN TOUCHES.</span><span>카메라 영상은 이 기기에서만 처리합니다.</span></footer>
    </main>`
  const root = document.querySelector<HTMLElement>('.water-scene')!
  const stage = root.querySelector<HTMLElement>('.water-stage')!
  const video = root.querySelector<HTMLVideoElement>('.water-video')!
  const markerCanvas = root.querySelector<HTMLCanvasElement>('.water-markers')!
  const markers = markerCanvas.getContext('2d')!
  const intro = root.querySelector<HTMLElement>('.water-intro')!
  const startButton = root.querySelector<HTMLButtonElement>('.water-start')!
  const previewButton = root.querySelector<HTMLButtonElement>('.water-preview')!
  const message = root.querySelector<HTMLElement>('.water-message')!
  const cameraButton = root.querySelector<HTMLButtonElement>('.water-camera-toggle')!
  const markerButton = root.querySelector<HTMLButtonElement>('.water-show-markers')!
  const intensity = root.querySelector<HTMLInputElement>('.water-intensity input')!
  const handCountText = root.querySelector('#water-hand-count')!.firstChild!
  const fingerCountText = root.querySelector('#water-finger-count')!.firstChild!
  const intensityOutput = root.querySelector('output')!
  const tracker = new FingerTracker()
  let water: WaterRenderer
  try { water = new WaterRenderer(video); stage.append(water.renderer.domElement) }
  catch {
    message.textContent = '물결 화면을 열 수 없어요. WebGL 2를 지원하는 브라우저에서 다시 열어 주세요.'
    startButton.disabled = true; previewButton.disabled = true; return
  }
  let phase: Phase = 'idle', disposed = false, session = 0, stream: MediaStream | null = null, worker: Worker | null = null
  let initReject: ((error: Error) => void) | null = null, initTimer = 0
  let busy = false, frame = 0, previous = 0, lastInference = 0, lastVideoTime = -1, lastResult = -Infinity
  let hands = 0, fingers: FingerTip[] = [], showMarkers = true, mirror = true
  let width = 1, height = 1, pixelRatio = 1, previousPointer: WaterPoint | null = null
  let lastHandCount = 0, lastFingerCount = 0, strength = Number(intensity.value)
  let markerLeft = 0, markerTop = 0, markerRight = 0, markerBottom = 0, markersPainted = false

  function setPhase(next: Phase) {
    phase = next; root.dataset.phase = next
    intro.hidden = next === 'live' || next === 'demo'
    cameraButton.hidden = next === 'idle' || next === 'error'
    cameraButton.textContent = next === 'loading' ? '취소' : next === 'demo' ? '카메라 켜기' : '카메라 끄기'
    startButton.disabled = next === 'loading'
    startButton.innerHTML = next === 'loading' ? '카메라 준비 중… <span>◌</span>' : '카메라 켜기 <span>↗</span>'
    previewButton.disabled = next === 'loading'
    root.querySelector('#water-status')!.textContent = next === 'live' ? 'CAMERA LIVE' : next === 'loading' ? 'CONNECTING' : next === 'demo' ? 'WATER PREVIEW' : 'CAMERA OFF'
    root.querySelector('#water-guide')!.textContent = next === 'live' ? '두 손을 펼쳐, 손끝으로 화면을 천천히 가로질러 보세요.' : next === 'demo' ? '마우스나 손가락으로 화면을 쓸어 물결을 만들어 보세요.' : '손끝의 작은 움직임이, 화면 가득 물결이 되는 순간.'
  }
  function updateCounts(visible = 0) {
    if (hands !== lastHandCount) { handCountText.nodeValue = String(hands); lastHandCount = hands }
    if (visible !== lastFingerCount) { fingerCountText.nodeValue = String(visible); lastFingerCount = visible }
  }
  function clearTracking() { fingers = []; hands = 0; tracker.reset(); updateCounts() }
  function releaseCamera() {
    stream?.getTracks().forEach(track => track.stop()); stream = null
    video.pause(); video.srcObject = null
    worker?.terminate(); worker = null; busy = false
    clearTimeout(initTimer); initReject?.(new Error('Camera session cancelled')); initReject = null
    clearTracking(); lastVideoTime = -1; previousPointer = null
  }
  function stop() {
    session++; releaseCamera(); water.field.clear(); message.textContent = ''; setPhase('idle')
  }
  function fail(error: unknown, currentSession: number) {
    if (disposed || currentSession !== session) return
    console.warn('WaterTouch:', error)
    session++; releaseCamera(); setPhase('error')
    const name = error instanceof Error ? error.name : ''
    message.textContent = name === 'NotAllowedError' ? '카메라 권한이 필요해요. 주소 표시줄의 카메라 설정에서 허용한 뒤 다시 켜 주세요.'
      : name === 'NotFoundError' ? '연결된 카메라를 찾지 못했어요. 카메라를 연결한 뒤 다시 시도해 주세요.'
      : name === 'NotReadableError' ? '카메라를 열 수 없어요. 다른 앱에서 카메라를 사용 중인지 확인해 주세요.'
      : error instanceof Error ? error.message : '카메라와 손 인식을 시작하지 못했어요. 다시 시도해 주세요.'
  }
  function screen(point: WaterPoint) { return cameraPointToScreen(point, video.videoWidth || 1280, video.videoHeight || 720, width, height, mirror) }
  function receiveFingers(landmarks: WaterPoint[][], timestamp: number) {
    fingers = tracker.update(landmarks, timestamp); hands = Math.min(2, landmarks.length); lastResult = performance.now()
    let visible = 0
    for (const finger of fingers) {
      const to = screen(finger), from = screen(finger.previous)
      if (to.x < 0 || to.x > 1 || to.y < 0 || to.y > 1) continue
      visible++
      const travel = Math.hypot((to.x - from.x) * width, (to.y - from.y) * height) / Math.max(width, height)
      water.field.stroke(finger.fresh ? to : from, to, finger.fresh ? .85 : Math.min(1.7, .075 + travel * 12), finger.fresh ? 2.5 : 2.1)
    }
    updateCounts(visible)
  }
  function initializeTracker(currentSession: number) {
    return new Promise<void>((resolve, reject) => {
      const activeWorker = new Worker(new URL('./water-hand-worker.ts', import.meta.url), { type: 'module' })
      worker = activeWorker; initReject = reject
      initTimer = window.setTimeout(() => reject(new Error('손 인식 모델을 준비하는 데 시간이 걸리고 있어요. 다시 시도해 주세요.')), 25000)
      activeWorker.addEventListener('message', event => {
        if (currentSession !== session || disposed) return
        const data = event.data
        if (data.type === 'ready') { clearTimeout(initTimer); initReject = null; resolve() }
        else if (data.type === 'result') { busy = false; receiveFingers(data.landmarks, data.timestamp) }
        else if (data.type === 'error') {
          busy = false
          const error = new Error('손 인식을 시작하지 못했어요. 카메라를 다시 켜 주세요.')
          console.warn('MediaPipe:', data.message)
          if (initReject) { clearTimeout(initTimer); initReject = null; reject(error) } else fail(error, currentSession)
        }
      })
      activeWorker.addEventListener('error', event => {
        if (currentSession !== session || disposed) return
        const error = new Error('손 인식 작업을 불러오지 못했어요. 새로고침 후 다시 시도해 주세요.')
        console.warn('MediaPipe worker:', event.message)
        if (initReject) { clearTimeout(initTimer); initReject = null; reject(error) } else fail(error, currentSession)
      })
      activeWorker.postMessage({ type: 'init', wasmRoot: new URL(`${import.meta.env.BASE_URL}vendor/mediapipe/wasm`, location.origin).href, model: new URL(`${import.meta.env.BASE_URL}vendor/mediapipe/hand_landmarker.task`, location.origin).href })
    })
  }
  async function startCamera() {
    if (phase === 'loading' || disposed) return
    session++; const currentSession = session
    releaseCamera(); water.field.clear(); setPhase('loading'); message.textContent = '브라우저에서 카메라 사용을 허용해 주세요.'
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error('카메라는 localhost 또는 HTTPS 주소에서 열 수 있어요. 컴퓨터에서 http://localhost:5173/?view=water-touch 를 열어 주세요.')
      const activeStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } } })
      if (currentSession !== session || disposed) { activeStream.getTracks().forEach(track => track.stop()); return }
      stream = activeStream; video.srcObject = stream; mirror = true
      await video.play()
      if (currentSession !== session || disposed) return
      message.textContent = '양손을 알아보는 중이에요. 잠시만 기다려 주세요.'
      await initializeTracker(currentSession)
      if (currentSession !== session || disposed) return
      activeStream.getVideoTracks()[0]?.addEventListener('ended', () => fail(new Error('카메라 연결이 종료되었어요. 다시 켜 주세요.'), currentSession), { once: true })
      lastInference = 0; lastResult = performance.now(); message.textContent = ''; setPhase('live')
    } catch (error) { fail(error, currentSession) }
  }
  startButton.addEventListener('click', startCamera)
  cameraButton.addEventListener('click', () => { if (phase === 'demo') void startCamera(); else stop() })
  previewButton.addEventListener('click', () => {
    session++; releaseCamera(); water.field.clear(); message.textContent = ''; setPhase('demo')
    water.field.stroke({ x: .5, y: .5 }, { x: .5, y: .5 }, 1.5, 3.0)
  })
  markerButton.addEventListener('click', () => {
    showMarkers = !showMarkers; markerButton.setAttribute('aria-pressed', String(showMarkers)); markerButton.querySelector('span')!.textContent = showMarkers ? 'ON' : 'OFF'
  })
  root.querySelector('.water-reset')!.addEventListener('click', () => water.field.clear())
  intensity.addEventListener('input', () => { strength = Number(intensity.value); intensityOutput.textContent = strength.toFixed(1) })
  function pointer(event: PointerEvent) {
    if (phase !== 'demo') return
    const rect = stage.getBoundingClientRect(), point = { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height }
    water.field.stroke(previousPointer ?? point, point, .65, 2.5); previousPointer = point
  }
  stage.addEventListener('pointermove', pointer)
  stage.addEventListener('pointerdown', pointer)
  stage.addEventListener('pointerleave', () => { previousPointer = null })
  stage.addEventListener('pointerup', event => { if (event.pointerType !== 'mouse') previousPointer = null })
  stage.addEventListener('pointercancel', () => { previousPointer = null })
  function resize() {
    const nextWidth = Math.max(1, stage.clientWidth), nextHeight = Math.max(1, stage.clientHeight)
    const nextRatio = Math.min(devicePixelRatio || 1, 1.75)
    if (width === nextWidth && height === nextHeight && pixelRatio === nextRatio) return
    width = nextWidth; height = nextHeight
    water.resize(width, height); tracker.reset(); fingers = []
    pixelRatio = nextRatio; markerCanvas.width = Math.round(width * pixelRatio); markerCanvas.height = Math.round(height * pixelRatio)
    markersPainted = false
    markers.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  }
  function animate(now: number) {
    frame = 0; if (disposed || document.hidden) return
    const dt = previous ? Math.min(.06, (now - previous) / 1000) : 0; previous = now
    if (phase === 'live' && !busy && worker && video.readyState >= 2 && video.currentTime !== lastVideoTime && now - lastInference >= 1000 / 30) {
      busy = true; lastInference = now; lastVideoTime = video.currentTime
      const activeWorker = worker, currentSession = session
      void createImageBitmap(video).then(bitmap => {
        if (currentSession !== session || disposed || phase !== 'live') { bitmap.close(); return }
        activeWorker.postMessage({ type: 'frame', bitmap, timestamp: now }, [bitmap])
      }).catch(error => fail(error, currentSession))
    }
    if (fingers.length && now - lastResult > 240) clearTracking()
    if (markersPainted) {
      markers.clearRect(markerLeft, markerTop, markerRight - markerLeft, markerBottom - markerTop)
      markersPainted = false
    }
    const radius = 10 + Math.sin(now * .004) * 1.3
    let left = width, top = height, right = 0, bottom = 0
    markers.strokeStyle = '#d4ffff8c'; markers.lineWidth = 1; markers.fillStyle = '#eaffff'
    if (showMarkers && phase === 'live') for (const finger of fingers) {
      const p = screen(finger), x = p.x * width, y = p.y * height
      if (x < -14 || x > width + 14 || y < -14 || y > height + 14) continue
      markers.beginPath(); markers.arc(x, y, radius, 0, Math.PI * 2); markers.stroke()
      markers.beginPath(); markers.arc(x, y, 2, 0, Math.PI * 2); markers.fill()
      left = Math.min(left, x - 14); top = Math.min(top, y - 14); right = Math.max(right, x + 14); bottom = Math.max(bottom, y + 14)
    }
    if (left < right && top < bottom) {
      markerLeft = Math.max(0, Math.floor(left)); markerTop = Math.max(0, Math.floor(top))
      markerRight = Math.min(width, Math.ceil(right)); markerBottom = Math.min(height, Math.ceil(bottom))
      markersPainted = true
    }
    water.draw(now / 1000, dt, video, phase === 'live', mirror, strength)
    frame = requestAnimationFrame(animate)
  }
  function visibility() {
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0; clearTracking() }
    else if (!frame && !disposed) { previous = 0; frame = requestAnimationFrame(animate) }
  }
  document.addEventListener('visibilitychange', visibility)
  const observer = new ResizeObserver(resize); observer.observe(stage)
  window.addEventListener('pagehide', () => {
    disposed = true; session++; releaseCamera(); cancelAnimationFrame(frame); observer.disconnect(); document.removeEventListener('visibilitychange', visibility); water.dispose()
  }, { once: true })
  resize(); frame = requestAnimationFrame(animate)
}
