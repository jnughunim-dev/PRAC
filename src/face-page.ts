import { bodyOutline, createMeltShape, morphAt, motionImpact, BURST_DURATION, REFORM_DURATION, type MeltShape } from './flat-shape.ts'
import { gazeAt, followGaze, expressionPose, eyeOutline, winkAt, WINK_DELAY, WINK_DURATION, type Gaze } from './face-motion.ts'

export function mountFace() {
  document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
    <main class="smile-scene" data-state="sphere" aria-label="마우스를 따라 바라보는 노란 스마일">
      <button class="smile-stage" type="button" aria-pressed="false" aria-label="노란 스마일. 클릭하면 윙크하고, 더블클릭하면 터진 형태로 바뀝니다. 다시 더블클릭하면 원래 모습으로 돌아옵니다. D 키로 형태를 전환하고 Enter 또는 Space로 윙크합니다.">
        <svg class="smile-art" viewBox="-18 -18 136 136" aria-hidden="true" focusable="false">
          <g id="object-turn">
            <path id="body" fill="#ffda00" fill-rule="evenodd"/>
            <g id="features">
              <g id="eyes"><path id="left-eye" fill="#000"/><path id="right-eye" fill="#000"/></g>
              <g id="mouth" fill="none" stroke="#000" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
                <path id="smile" d="M17.5 53C17.5 91 81.5 91 81.5 53"/>
                <path d="M13.8 53.7Q17.5 51.8 21.1 53M77.9 52.8Q81.5 51.8 85 53.7"/>
              </g>
            </g>
          </g>
        </svg>
      </button>
    </main>
  `
  
  const scene = document.querySelector<HTMLElement>('.smile-scene')!
  const stage = document.querySelector<HTMLButtonElement>('.smile-stage')!
  const body = document.querySelector<SVGPathElement>('#body')!
  const object = document.querySelector<SVGGElement>('#object-turn')!
  const features = document.querySelector<SVGGElement>('#features')!
  const eyes = document.querySelector<SVGGElement>('#eyes')!
  const leftEye = document.querySelector<SVGPathElement>('#left-eye')!
  const rightEye = document.querySelector<SVGPathElement>('#right-eye')!
  const mouth = document.querySelector<SVGGElement>('#mouth')!
  const smile = document.querySelector<SVGPathElement>('#smile')!
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let restingEyes: [string, string] | null = null
  let current: Gaze = { x: 0, y: 0 }
  let target: Gaze = { x: 0, y: 0 }
  let lastPointer: { x: number; y: number } | null = null
  let wink: { start: number; target: Gaze; eye: 'left' | 'right' } | null = null
  let winkTimer: ReturnType<typeof setTimeout> | null = null
  let touchDown: { time: number; x: number; y: number } | null = null
  let lastTouchTap: { time: number; x: number; y: number } | null = null
  let lastTouchAction = -Infinity
  let progress = 0
  let melted = false
  let impact = 0
  let meltedShape: MeltShape | undefined
  let transition: { from: number; to: number; start: number; duration: number; impactFrom: number } | null = null
  let frame = 0
  let previousTime = 0
  
  function targetAt(x: number, y: number): Gaze {
    const rect = stage.getBoundingClientRect()
    // The SVG's center stays at (50,50), independently of the changing silhouette.
    return gazeAt(x, y, rect.left + rect.width / 2, rect.top + rect.height / 2, rect.width * 50 / 136)
  }
  
  function renderFace(closure = 0, side: 'left' | 'right' = 'right') {
    const amount = reducedMotion.matches ? .5 : 1
    const x = current.x * amount, y = current.y * amount
    const pose = expressionPose({ x, y })
    // The solid body and its single face turn together. There is no lighting or texture.
    object.setAttribute('transform', `translate(50 50) rotate(${x * 3.2}) skewX(${x * -2}) scale(${1 - Math.abs(x) * .045} ${1 - Math.abs(y) * .025}) translate(-50 -50)`)
    features.setAttribute('transform', `translate(${pose.x * .75} ${pose.y * .8}) translate(50 50) rotate(${pose.rotation * .55}) skewX(${pose.skew * .65}) scale(${pose.scaleX} ${pose.scaleY}) translate(-50 -50)`)
    eyes.setAttribute('transform', `translate(${pose.eyeX} ${pose.eyeY})`)
    leftEye.setAttribute('d', eyeOutline(36, side === 'left' ? closure : 0, pose.leftWidth))
    rightEye.setAttribute('d', eyeOutline(63, side === 'right' ? closure : 0, pose.rightWidth))
    mouth.setAttribute('transform', `translate(${x * .65} ${y * .45 - closure * .45})`)
    smile.setAttribute('d', `M17.5 53C${pose.smileLeftX} ${pose.smileLeftY + closure * 1.2} ${pose.smileRightX} ${pose.smileRightY + closure * 1.2} 81.5 53`)
  }
  
  function wake() {
    if (!frame && !document.hidden) {
      previousTime = performance.now()
      frame = requestAnimationFrame(animate)
    }
  }

  function showPoppedEyes() {
    restingEyes ??= [leftEye.getAttribute('d')!, rightEye.getAttribute('d')!]
    for (const [eye, center] of [[leftEye, 36], [rightEye, 63]] as const) {
      eye.setAttribute('d', `M${center - 6.5} 23L${center + 6.5} 39M${center + 6.5} 23L${center - 6.5} 39`)
      eye.setAttribute('fill', 'none')
      eye.setAttribute('stroke', '#000')
      eye.setAttribute('stroke-width', '3.5')
      eye.setAttribute('stroke-linecap', 'round')
    }
  }

  function restoreEyes() {
    if (!restingEyes) return
    for (const [index, eye] of [leftEye, rightEye].entries()) {
      eye.setAttribute('d', restingEyes[index]!)
      eye.setAttribute('fill', '#000')
      eye.removeAttribute('stroke')
      eye.removeAttribute('stroke-width')
      eye.removeAttribute('stroke-linecap')
    }
    restingEyes = null
  }
  
  function animate(now: number) {
    frame = 0
    const seconds = Math.max(1 / 240, Math.min(.04, (now - previousTime) / 1000))
    previousTime = now
    let running = false
    if (transition) {
      const elapsed = now - transition.start
      progress = morphAt(transition.from, transition.to, elapsed, transition.duration)
      impact = reducedMotion.matches ? 0 : motionImpact(elapsed / transition.duration, transition.impactFrom, transition.to > transition.from)
      body.setAttribute('d', bodyOutline(progress, impact, meltedShape))
      if (now >= transition.start + transition.duration) {
        progress = transition.to
        impact = 0
        body.setAttribute('d', bodyOutline(progress, 0, meltedShape))
        if (!melted) restoreEyes()
        transition = null
        scene.dataset.state = melted ? 'melted' : 'sphere'
        if (!melted && lastPointer) target = targetAt(lastPointer.x, lastPointer.y)
      } else running = true
      // Keep the mouth and all face transforms fixed throughout the transition.
    } else if (!melted) {
      if (wink && now >= wink.start + WINK_DURATION) wink = null
      const gaze = wink?.target ?? target
      current = followGaze(current, gaze, seconds)
      renderFace(wink ? winkAt(now - wink.start) : 0, wink?.eye ?? 'right')
      running = Boolean(wink) || Math.hypot(current.x - gaze.x, current.y - gaze.y) > .0005
    }
    if (running || (!melted && !transition && Math.hypot(current.x - target.x, current.y - target.y) > .0005)) frame = requestAnimationFrame(animate)
  }
  
  function cancelWink() {
    if (winkTimer !== null) clearTimeout(winkTimer)
    winkTimer = null
    wink = null
  }
  
  function toggleShape(force?: boolean) {
    cancelWink()
    const now = performance.now()
    if (transition) {
      const elapsed = now - transition.start
      progress = morphAt(transition.from, transition.to, elapsed, transition.duration)
      impact = reducedMotion.matches ? 0 : motionImpact(elapsed / transition.duration, transition.impactFrom, transition.to > transition.from)
    }
    melted = force ?? !melted
    // Keep the same target when reversing mid-motion; sample a new one from a full circle.
    if (melted && progress === 0) meltedShape = createMeltShape()
    if (melted) showPoppedEyes()
    transition = { from: progress, to: melted ? 1 : 0, start: now, impactFrom: impact,
      duration: reducedMotion.matches ? 180 : Math.max(140, Math.abs((melted ? 1 : 0) - progress) * (melted ? BURST_DURATION : REFORM_DURATION)) }
    stage.setAttribute('aria-pressed', String(melted))
    scene.dataset.state = melted ? 'bursting' : 'reforming'
    wake()
  }
  
  function lookAt(x: number, y: number) {
    lastPointer = { x, y }
    if (melted || transition) return
    target = targetAt(x, y)
    wake()
  }
  
  function queueWink(x: number, y: number, immediate = false) {
    if (melted || transition) return
    lookAt(x, y)
    cancelWink()
    const gaze = { ...target }
    winkTimer = setTimeout(() => {
      winkTimer = null
      if (melted || transition) return
      wink = { start: performance.now() + WINK_DELAY, target: gaze, eye: gaze.x < 0 ? 'left' : 'right' }
      wake()
    }, immediate ? 0 : 250)
  }
  
  window.addEventListener('pointermove', event => { if (event.isPrimary) lookAt(event.clientX, event.clientY) })
  window.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return
    lookAt(event.clientX, event.clientY)
    if (event.pointerType === 'touch') {
      event.preventDefault()
      touchDown = { time: performance.now(), x: event.clientX, y: event.clientY }
    }
  })
  window.addEventListener('click', event => {
    if (performance.now() - lastTouchAction < 700) return
    if (event.detail > 1) return
    if (event.detail === 0) {
      const rect = stage.getBoundingClientRect()
      const point = lastPointer ?? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      queueWink(point.x, point.y, true)
    } else queueWink(event.clientX, event.clientY)
  })
  window.addEventListener('dblclick', event => {
    event.preventDefault()
    if (performance.now() - lastTouchAction > 700) toggleShape()
  })
  window.addEventListener('pointerup', event => {
    if (event.pointerType !== 'touch' || !touchDown) return
    const now = performance.now()
    const isTap = now - touchDown.time < 300 && Math.hypot(event.clientX - touchDown.x, event.clientY - touchDown.y) < 20
    touchDown = null
    lastTouchAction = now
    if (!isTap) { lastTouchTap = null; return }
    if (lastTouchTap && now - lastTouchTap.time < 330 && Math.hypot(event.clientX - lastTouchTap.x, event.clientY - lastTouchTap.y) < 28) {
      lastTouchTap = null
      toggleShape()
    } else {
      lastTouchTap = { time: now, x: event.clientX, y: event.clientY }
      queueWink(event.clientX, event.clientY)
    }
  })
  window.addEventListener('pointercancel', () => { touchDown = lastTouchTap = null; cancelWink() })
  window.addEventListener('pointerout', event => {
    if (event.relatedTarget !== null) return
    lastPointer = null
    if (!melted && !transition) { target = { x: 0, y: 0 }; wake() }
  })
  window.addEventListener('resize', () => {
    if (lastPointer && !melted && !transition) { target = targetAt(lastPointer.x, lastPointer.y); wake() }
  })
  window.addEventListener('keydown', event => {
    if (event.code === 'KeyD' && !event.repeat) { event.preventDefault(); toggleShape() }
    if (event.code === 'Escape') { cancelWink(); if (melted || transition) toggleShape(false); else { target = { x: 0, y: 0 }; wake() } }
  })
  window.addEventListener('blur', () => { cancelWink(); if (!melted && !transition) { target = { x: 0, y: 0 }; wake() } })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0; cancelWink(); touchDown = lastTouchTap = null }
    else wake()
  })
  body.setAttribute('d', bodyOutline(0))
  renderFace()
}
