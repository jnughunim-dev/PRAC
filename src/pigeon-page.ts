import { PIGEON_INTERVAL_SECONDS, FeedBurst, PigeonFlock, PigeonLayoutCache, PigeonTakeoff, PigeonReturnScroll, pigeonIntroPose, type PigeonHead } from './pigeon-attack.ts'
import { PigeonRenderer } from './pigeon-renderer.ts'
import './pigeon-style.css'

type Mode = 'idle' | 'loading' | 'live' | 'error'
type TrackingResult = { bitmap: ImageBitmap; mask: Uint8Array; maskWidth: number; maskHeight: number; head: PigeonHead | null; present: boolean; moving: boolean; wave: boolean }
export function mountPigeonAttack() {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#ffffff')
  document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
    <main class="pigeon-scene" data-mode="idle">
      <h1 class="pigeon-title"><span>PIGEON</span><span>ATTACK</span></h1>
      <div class="pigeon-scroll" tabindex="0" aria-label="Pigeon tower. Scroll to explore the stack.">
        <div class="pigeon-world"><canvas class="pigeon-canvas" aria-label="Camera cutout with pigeons perched on your head"></canvas></div>
      </div>
      <video class="pigeon-video" playsinline muted aria-hidden="true"></video>
      <div class="pigeon-counter"><span class="pigeon-count" aria-label="Perched pigeons">0/10</span><button class="pigeon-lightning" type="button" aria-label="Strike lightning and turn the pigeons into fried chicken" hidden><svg viewBox="0 0 32 40" aria-hidden="true"><path d="M19 1 3 23h11l-2 16 17-24H18Z"/></svg></button><div class="pigeon-wait" role="progressbar" aria-label="Waiting for the next pigeon" aria-valuemin="0" aria-valuemax="${PIGEON_INTERVAL_SECONDS}" aria-valuenow="0"><i></i></div></div>
      <button class="pigeon-idle" type="button" aria-label="Turn camera on"></button>
      <button class="pigeon-feed" type="button" aria-label="Scatter feed and attract pigeons">FEED</button>
      <button class="pigeon-camera" type="button" aria-label="Turn camera on" aria-pressed="false">CAMERA ON</button>
      <p class="pigeon-message" role="status" aria-live="polite"></p>
    </main>`
  const root = document.querySelector<HTMLElement>('.pigeon-scene')!
  const scroll = root.querySelector<HTMLElement>('.pigeon-scroll')!, world = root.querySelector<HTMLElement>('.pigeon-world')!
  const canvas = root.querySelector<HTMLCanvasElement>('.pigeon-canvas')!, context = canvas.getContext('2d')!
  const video = root.querySelector<HTMLVideoElement>('.pigeon-video')!, message = root.querySelector<HTMLElement>('.pigeon-message')!
  const cameraButton = root.querySelector<HTMLButtonElement>('.pigeon-camera')!, idleButton = root.querySelector<HTMLButtonElement>('.pigeon-idle')!
  const lightningButton = root.querySelector<HTMLButtonElement>('.pigeon-lightning')!, count = root.querySelector<HTMLElement>('.pigeon-count')!
  const waitBar = root.querySelector<HTMLElement>('.pigeon-wait')!, waitRemaining = waitBar.querySelector<HTMLElement>('i')!
  const feedButton = root.querySelector<HTMLButtonElement>('.pigeon-feed')!, counter = root.querySelector<HTMLElement>('.pigeon-counter')!
  const renderer = new PigeonRenderer(), flock = new PigeonFlock(), returnScroll = new PigeonReturnScroll()
  const feed = new FeedBurst(), layoutCache = new PigeonLayoutCache()
  let takeoff: PigeonTakeoff | null = null, introDeparted = false, lastFeedAt = -Infinity
  let wasAction = false, hovered = false, flutterUntil = 0
  let mode: Mode = 'idle', generation = 0, disposed = false, busy = false, previous = 0, animation = 0
  let stream: MediaStream | null = null, worker: Worker | null = null
  let rejectInit: ((error: Error) => void) | null = null, initTimer = 0, lastCapture = 0, lastVideo = -1
  let width = 1, height = 1, ratio = 1, lift = 0, lastCount = -1, lastWait = -1, assetError = false
  let lastWorldHeight = '', lastScale = '', lastMax = PIGEON_INTERVAL_SECONDS
  function setMode(next: Mode) {
    mode = next; root.dataset.mode = next
    const cameraActive = next === 'live' || next === 'loading'
    idleButton.hidden = next === 'live'
    idleButton.disabled = assetError || next === 'loading'
    cameraButton.disabled = assetError
    cameraButton.textContent = cameraActive ? 'CAMERA OFF' : 'CAMERA ON'
    cameraButton.setAttribute('aria-pressed', String(cameraActive))
    cameraButton.setAttribute('aria-busy', String(next === 'loading'))
    cameraButton.setAttribute('aria-label', next === 'live' ? 'Turn camera off' : next === 'loading' ? 'Cancel camera preparation' : 'Turn camera on')
    if (next === 'live') hovered = false
  }
  function resetScene() {
    flock.reset(); returnScroll.reset(); wasAction = false; lift = 0; scroll.scrollTop = 0; renderer.clear()
    feed.reset(); takeoff = null; introDeparted = false
  }
  function release() {
    worker?.terminate(); worker = null; busy = false
    stream?.getTracks().forEach(track => track.stop()); stream = null; video.pause(); video.srcObject = null
    clearTimeout(initTimer); rejectInit?.(new Error('cancelled')); rejectInit = null; lastVideo = -1
  }
  function stop() { generation++; release(); resetScene(); setMode('idle'); message.textContent = '' }
  function fail(error: unknown, session: number) {
    if (disposed || session !== generation) return
    console.warn('Pigeon Attack:', error); generation++; release(); resetScene(); setMode('error')
    const name = error instanceof Error ? error.name : ''
    message.textContent = name === 'NotAllowedError' ? 'Allow camera access, then try again.' : name === 'NotFoundError' ? 'No camera found. Connect a camera and try again.' : name === 'NotReadableError' ? 'Check whether another app is using your camera.' : error instanceof Error && !/\p{Script=Hangul}/u.test(error.message) ? error.message : 'Unable to start the camera. Please try again.'
  }
  function receive(data: TrackingResult) {
    renderer.setFrame(data.bitmap, data.mask, data.maskWidth, data.maskHeight, data.head)
    flock.chickens?.resize(width, height, renderer.personBounds(width, height))
    flock.observe(data.present, data.moving, data.wave)
  }
  function init(session: number) {
    return new Promise<void>((resolve, reject) => {
      const active = new Worker(new URL('./pigeon-worker.ts', import.meta.url), { type: 'module' })
      worker = active; rejectInit = reject
      initTimer = window.setTimeout(() => reject(new Error('Tracking took too long to start. Please try again.')), 45000)
      active.onmessage = event => {
        const data = event.data
        if (session !== generation || disposed) { data.bitmap?.close(); return }
        if (data.type === 'ready') { clearTimeout(initTimer); rejectInit = null; resolve() }
        else if (data.type === 'progress') cameraButton.setAttribute('aria-label', data.message)
        else if (data.type === 'result') {
          busy = false
          try { receive(data) } catch (error) { fail(error, session) }
        } else if (data.type === 'error') {
          const error = new Error('Unable to start tracking. Restart the camera to try again.')
          console.warn('MediaPipe:', data.message)
          if (rejectInit) { clearTimeout(initTimer); rejectInit = null; reject(error) } else fail(error, session)
        }
      }
      active.onerror = event => {
        if (session !== generation || disposed) return
        console.warn('Pigeon worker:', event.message)
        const error = new Error('Unable to load tracking. Refresh the page and try again.')
        if (rejectInit) { clearTimeout(initTimer); rejectInit = null; reject(error) } else fail(error, session)
      }
      active.postMessage({ type: 'init', root: new URL(`${import.meta.env.BASE_URL}vendor/mediapipe`, location.origin).href })
    })
  }
  async function start() {
    if (mode === 'loading' || disposed || assetError) return
    generation++; const session = generation
    const feeding = flock.feeding
    release(); resetScene(); setMode('loading'); message.textContent = ''
    if (feeding) flock.feed()
    takeoff = new PigeonTakeoff(); introDeparted = true
    try {
      if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error('Camera access requires localhost or HTTPS.')
      const capture = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } } })
      if (session !== generation || disposed) { capture.getTracks().forEach(track => track.stop()); return }
      stream = capture; video.srcObject = capture; await video.play()
      if (session !== generation || disposed) return
      await Promise.all([init(session), renderer.ready])
      if (session !== generation || disposed) return
      capture.getVideoTracks()[0]?.addEventListener('ended', () => fail(new Error('Camera disconnected. Please start it again.'), session), { once: true })
      setMode('live'); lastCapture = 0; message.textContent = ''
    } catch (error) { fail(error, session) }
  }
  cameraButton.addEventListener('click', () => { if (mode === 'live' || mode === 'loading') stop(); else void start() })
  idleButton.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') hovered = true })
  idleButton.addEventListener('pointerleave', () => { hovered = false })
  idleButton.addEventListener('focus', () => { hovered = true })
  idleButton.addEventListener('blur', () => { hovered = false })
  idleButton.addEventListener('click', () => { flutterUntil = performance.now() + 700; void start() })
  lightningButton.addEventListener('click', () => { flock.strike(width, height, renderer.personBounds(width, height)) })
  function scatterFeed(point?: { x: number; y: number }) {
    const now = performance.now()
    if (now - lastFeedAt < 120) return
    lastFeedAt = now; feed.scatter(Math.random, point); flock.feed()
  }
  feedButton.addEventListener('click', () => scatterFeed())
  root.addEventListener('dblclick', event => {
    if ((event.target as Element).closest('button')) return
    event.preventDefault(); const rect = root.getBoundingClientRect()
    scatterFeed({ x: (event.clientX - rect.left) / width, y: (event.clientY - rect.top) / height })
  })
  let touchDown = { x: 0, y: 0, time: 0 }, lastTap = { x: 0, y: 0, time: -Infinity }
  root.addEventListener('pointerdown', event => { if (event.pointerType !== 'mouse') touchDown = { x: event.clientX, y: event.clientY, time: performance.now() } })
  root.addEventListener('pointerup', event => {
    if (event.pointerType === 'mouse' || (event.target as Element).closest('button')) return
    const now = performance.now()
    if (now - touchDown.time > 350 || Math.hypot(event.clientX - touchDown.x, event.clientY - touchDown.y) > 18) { lastTap.time = -Infinity; return }
    if (now - lastTap.time < 300 && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 24) {
      const rect = root.getBoundingClientRect(); scatterFeed({ x: (event.clientX - rect.left) / width, y: (event.clientY - rect.top) / height }); lastTap.time = -Infinity
    } else lastTap = { x: event.clientX, y: event.clientY, time: now }
  })
  root.addEventListener('pointercancel', () => { lastTap.time = -Infinity })
  void renderer.ready.catch(() => {
    if (disposed) return
    assetError = true; generation++; release(); resetScene(); setMode('error'); message.textContent = 'Unable to load the images. Please refresh the page.'
  })
  function resize() {
    const w = Math.max(1, root.clientWidth), h = Math.max(1, root.clientHeight), dpr = Math.min(devicePixelRatio || 1, 1.75)
    if (w === width && h === height && ratio === dpr) return
    width = w; height = h; ratio = dpr
    root.style.setProperty('--pigeon-intro-foot', `${pigeonIntroPose(w, h).y}px`)
    canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio)
    canvas.style.height = `${h}px`; context.setTransform(ratio, 0, 0, ratio, 0, 0)
    flock.chickens?.resize(w, h, renderer.personBounds(w, h)); flock.pause()
  }
  function animate(now: number) {
    animation = 0; if (disposed || document.hidden) return
    const dt = previous ? Math.min(.1, (now - previous) / 1000) : 0; previous = now
    if (mode === 'live' && worker && !busy && video.readyState >= 2 && video.currentTime !== lastVideo && now - lastCapture >= 1000 / 24) {
      busy = true; lastCapture = now; lastVideo = video.currentTime
      const session = generation, active = worker
      void createImageBitmap(video, { resizeWidth: 640, resizeHeight: Math.round(640 * video.videoHeight / video.videoWidth), resizeQuality: 'high' }).then(bitmap => {
        if (disposed || session !== generation) { bitmap.close(); return }
        active.postMessage({ type: 'frame', bitmap, timestamp: now }, [bitmap])
      }).catch(error => fail(error, session))
    }
    flock.step(dt)
    feed.step(dt); takeoff?.step(dt)
    if (takeoff?.done) takeoff = null
    const action = flock.flying.length > 0 || flock.transforming || flock.chickens !== null
    if (action && !wasAction) returnScroll.start(scroll.scrollTop)
    wasAction = action
    const { layout } = layoutCache.get(width, height, flock.stackSize)
    lift += (layout.extension - lift) * (1 - Math.exp(-dt * 6))
    if (Math.abs(lift - layout.extension) < .2) lift = layout.extension
    const worldHeight = `${height + lift}px`
    if (worldHeight !== lastWorldHeight) { world.style.height = worldHeight; lastWorldHeight = worldHeight }
    const returnPosition = returnScroll.step(dt, lift)
    if (returnPosition !== null) scroll.scrollTop = returnPosition
    context.clearRect(0, 0, width, height)
    if (mode === 'live') renderer.draw(context, width, height, lift - scroll.scrollTop, flock, false, true, dt)
    else if (!introDeparted) renderer.drawIntro(context, width, height, hovered || now < flutterUntil, now / 1000, dt)
    if (takeoff) renderer.drawTakeoff(context, width, height, takeoff)
    renderer.drawFeed(context, width, height, feed)
    if (lastCount !== flock.birds.length) {
      const added = flock.birds.length > lastCount
      lastCount = flock.birds.length; count.textContent = `${lastCount}/10`
      if (added && layout.extension > 0) scroll.scrollTo({ top: 0, behavior: 'smooth' })
    }
    const canStrike = mode === 'live' && flock.canStrike
    count.hidden = canStrike; lightningButton.hidden = !canStrike
    counter.classList.toggle('has-lightning', canStrike)
    waitBar.hidden = flock.birds.length === 10
    const waiting = mode === 'live' && flock.tracking && !action && flock.birds.length < 10
    // Elapsed time is gray; the black segment on the right is the remaining wait.
    const scale = `${waiting ? 1 - flock.progress : 0} 1`
    if (scale !== lastScale) { waitRemaining.style.scale = scale; lastScale = scale }
    if (lastMax !== flock.interval) { waitBar.setAttribute('aria-valuemax', String(flock.interval)); lastMax = flock.interval }
    const elapsed = waiting ? Math.round(flock.stillFor * 10) / 10 : 0
    if (elapsed !== lastWait) {
      lastWait = elapsed; waitBar.setAttribute('aria-valuenow', String(elapsed))
      waitBar.setAttribute('aria-valuetext', `${Math.max(0, flock.interval - elapsed).toFixed(1)} seconds remaining`)
    }
    animation = requestAnimationFrame(animate)
  }
  function visibility() {
    if (document.hidden) { cancelAnimationFrame(animation); animation = 0; flock.pause() }
    else if (!animation && !disposed) { previous = 0; flock.pause(); animation = requestAnimationFrame(animate) }
  }
  document.addEventListener('visibilitychange', visibility)
  const observer = new ResizeObserver(resize); observer.observe(root)
  window.addEventListener('pagehide', () => {
    disposed = true; generation++; release(); renderer.clear(); cancelAnimationFrame(animation)
    observer.disconnect(); document.removeEventListener('visibilitychange', visibility)
  }, { once: true })
  resize(); animation = requestAnimationFrame(animate)
}
