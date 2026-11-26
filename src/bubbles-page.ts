import atlas from './assets/bubble-wrap-atlas.png'
import { bubblesOnPath, canPop, inflationAt, type GridLayout, type Point } from './bubbles.ts'
import { createPopSound } from './pop-sound.ts'

export function mountBubbles() {
  document.querySelector<HTMLDivElement>('#app')!.innerHTML = '<main class="bubbles-scene" aria-label="실사 뽁뽁이. 클릭, 터치하거나 누른 채 드래그해서 터뜨리세요."></main>'
  const scene = document.querySelector<HTMLElement>('.bubbles-scene')!
  scene.style.setProperty('--bubble-atlas', `url("${atlas}")`)
  const sound = createPopSound()
  let layout: GridLayout
  let cells: HTMLButtonElement[] = []
  let popped: (number | null)[] = []
  let frame = 0
  let gesture: { id: number; point: Point } | null = null

  function resize() {
    cancelAnimationFrame(frame); frame = 0; gesture = null
    const columns = Math.max(3, Math.ceil(innerWidth / 94)), rows = Math.ceil(innerHeight / 94)
    scene.style.gridTemplateColumns = `repeat(${columns}, 1fr)`
    scene.style.gridTemplateRows = `repeat(${rows}, 1fr)`
    scene.innerHTML = Array.from({ length: columns * rows }, (_, index) => `
      <button class="bubble-cell" type="button" aria-label="뽁뽁이 ${index + 1}" aria-pressed="false" style="--variant:${index * 7 % 4 * 100 / 3}%">
        <span class="bubble-flat" aria-hidden="true"></span><span class="bubble-full" aria-hidden="true"></span>
      </button>`).join('')
    cells = [...scene.querySelectorAll<HTMLButtonElement>('.bubble-cell')]
    popped = Array(cells.length).fill(null)
    const rect = scene.getBoundingClientRect()
    layout = { left: rect.left, top: rect.top, width: rect.width, height: rect.height, columns, rows, gap: 0 }
  }

  function animate(now: number) {
    frame = 0
    let growing = false
    popped.forEach((time, index) => {
      if (time === null) return
      const amount = inflationAt(time, now), cell = cells[index]!
      cell.style.setProperty('--inflation', String(amount))
      if (amount >= 1) { popped[index] = null; cell.setAttribute('aria-pressed', 'false') }
      else growing = true
    })
    if (growing && !document.hidden) frame = requestAnimationFrame(animate)
  }

  function pop(index: number) {
    const now = performance.now()
    if (!canPop(popped[index]!, now)) return
    popped[index] = now
    cells[index]!.style.setProperty('--inflation', '0')
    cells[index]!.setAttribute('aria-pressed', 'true')
    void sound.play()
    if (!frame) frame = requestAnimationFrame(animate)
  }

  function popPath(from: Point, to: Point) {
    for (const index of bubblesOnPath(from, to, layout)) pop(index)
  }

  scene.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return
    event.preventDefault()
    void sound.unlock()
    const point = { x: event.clientX, y: event.clientY }
    gesture = { id: event.pointerId, point }
    scene.setPointerCapture(event.pointerId)
    popPath(point, point)
  })
  scene.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return
    const point = { x: event.clientX, y: event.clientY }
    popPath(gesture.point, point)
    gesture.point = point
  })
  scene.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return
    popPath(gesture.point, { x: event.clientX, y: event.clientY })
    gesture = null
    scene.releasePointerCapture(event.pointerId)
  })
  scene.addEventListener('pointercancel', () => { gesture = null })
  scene.addEventListener('click', event => {
    if (event.detail !== 0 || !(event.target instanceof Element)) return
    const button = event.target.closest<HTMLButtonElement>('.bubble-cell')
    if (button) pop(cells.indexOf(button))
  })
  window.addEventListener('resize', resize)
  window.addEventListener('blur', () => { gesture = null })
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(frame); frame = 0; gesture = null
    if (!document.hidden) animate(performance.now())
  })
  resize()
}
