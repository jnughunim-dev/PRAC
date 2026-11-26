import { chargePower, createBurst, samplePath, type Particle, type Point } from './fireworks.ts'
import { paintSky } from './sky.ts'
import { createTitleParticles } from './title-particles.ts'

export function mountFireworks() {
  document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
    <main class="fireworks-scene" aria-label="밤하늘 폭죽. 클릭하거나 드래그한 뒤 놓으면 흰색 별 모양 폭죽이 터집니다.">
      <canvas class="sky-canvas" aria-hidden="true"></canvas>
      <h1 class="workshop-title"><span>VIBE CODING</span><span>WORKSHOP</span></h1>
      <canvas class="title-canvas" aria-hidden="true"></canvas>
      <canvas class="fireworks-canvas" aria-hidden="true"></canvas>
    </main>`
  const scene = document.querySelector<HTMLElement>('.fireworks-scene')!
  const sky = scene.querySelector<HTMLCanvasElement>('.sky-canvas')!
  const canvas = scene.querySelector<HTMLCanvasElement>('.fireworks-canvas')!
  const context = canvas.getContext('2d')!
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const title = createTitleParticles(scene.querySelector<HTMLElement>('h1')!, scene.querySelector<HTMLCanvasElement>('.title-canvas')!, reduced)
  let width = 0, height = 0, frame = 0, previous = 0
  let particles: Particle[] = []
  let scheduled: { point: Point; power: number; at: number }[] = []
  let gesture: { id: number; start: number; path: Point[] } | null = null

  function resize() {
    width = innerWidth; height = innerHeight
    const ratio = Math.min(devicePixelRatio || 1, 2)
    for (const layer of [sky, canvas]) {
      layer.width = Math.ceil(width * ratio); layer.height = Math.ceil(height * ratio)
      layer.getContext('2d')!.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    title.resize()
  }

  function animate(now: number) {
    frame = 0
    const dt = Math.max(0, Math.min(.04, (now - previous) / 1000))
    previous = now
    paintSky(sky, width, height, reduced.matches ? 0 : now)
    const ready = scheduled.filter(burst => burst.at <= now)
    scheduled = scheduled.filter(burst => burst.at > now)
    for (const burst of ready) particles.push(...createBurst(burst.point, burst.power, Math.min(1, width / 900), reduced.matches))
    if (particles.length > 7000) particles = particles.slice(-7000)
    context.clearRect(0, 0, width, height)
    for (const p of particles) {
      p.px = p.x; p.py = p.y
      p.age += dt
      p.vx *= Math.exp(-p.drag * dt); p.vy *= Math.exp(-p.drag * dt)
      p.vy += p.gravity * dt
      p.x += p.vx * dt; p.y += p.vy * dt
      const fade = Math.max(0, 1 - p.age / p.life)
      context.globalAlpha = fade * (p.sparkle ? .72 + Math.sin(p.age * 20) * .28 : 1)
      context.strokeStyle = '#fff'; context.lineWidth = p.size; context.lineCap = 'round'
      context.beginPath(); context.moveTo(p.px, p.py); context.lineTo(p.x + .1, p.y + .1); context.stroke()
    }
    context.globalAlpha = 1
    particles = particles.filter(p => p.age < p.life)
    if (!document.hidden) frame = requestAnimationFrame(animate)
  }

  scene.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return
    scene.setPointerCapture(event.pointerId)
    gesture = { id: event.pointerId, start: performance.now(), path: [{ x: event.clientX, y: event.clientY }] }
  })
  scene.addEventListener('pointermove', event => {
    if (!event.isPrimary) return
    title.move(event.clientX, event.clientY)
    if (gesture?.id === event.pointerId) {
      const last = gesture.path[gesture.path.length - 1]!
      if (Math.hypot(event.clientX - last.x, event.clientY - last.y) > 4) gesture.path.push({ x: event.clientX, y: event.clientY })
    }
  })
  scene.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return
    gesture.path.push({ x: event.clientX, y: event.clientY })
    const now = performance.now(), power = chargePower(now - gesture.start)
    const path = samplePath(gesture.path)
    path.forEach((point, index) => scheduled.push({ point, power, at: now + index * 45 }))
    gesture = null
    scene.releasePointerCapture(event.pointerId)
  })
  scene.addEventListener('pointercancel', () => { gesture = null; title.leave() })
  scene.addEventListener('pointerleave', () => title.leave())
  scene.addEventListener('dblclick', event => { event.preventDefault(); title.collapse() })
  window.addEventListener('resize', resize)
  window.addEventListener('blur', () => { gesture = null; title.leave() })
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(frame); frame = 0; gesture = null; title.reset()
    if (!document.hidden) { previous = performance.now(); frame = requestAnimationFrame(animate) }
  })
  resize()
  previous = performance.now()
  frame = requestAnimationFrame(animate)
}
