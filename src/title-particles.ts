import { blackHoleState, vortexParticle, type VortexSeed } from './black-hole.ts'

interface Grain {
  ox: number; oy: number; x: number; y: number; vx: number; vy: number
  opacity: number; energy: number; size: number; phase: number
  vortex: VortexSeed
}

/** Crisp text at rest; the original glyph cells dissolve into spring-driven dots on hover. */
export function createTitleParticles(title: HTMLElement, canvas: HTMLCanvasElement, reducedMotion: MediaQueryList) {
  const context = canvas.getContext('2d')
  const raster = document.createElement('canvas')
  const rasterContext = raster.getContext('2d', { willReadFrequently: true })
  const source = document.createElement('canvas')
  const sourceContext = source.getContext('2d')
  let grains: Grain[] = []
  let bounds = canvas.getBoundingClientRect()
  let pointer: { x: number; y: number; vx: number; vy: number } | null = null
  let frame = 0
  let previousTime = 0
  let cell = 4
  let ratio = 1
  let radius = 90
  let blackHole: { start: number; origins: { x: number; y: number }[]; reduced: boolean } | null = null

  function paintBase() {
    if (!context) return
    context.clearRect(0, 0, bounds.width, bounds.height)
    context.drawImage(source, 0, 0, bounds.width, bounds.height)
  }

  function resize() {
    if (!context || !rasterContext || !sourceContext) return
    cancelAnimationFrame(frame)
    frame = 0
    pointer = null
    blackHole = null
    bounds = canvas.getBoundingClientRect()
    ratio = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = source.width = Math.ceil(bounds.width * ratio)
    canvas.height = source.height = Math.ceil(bounds.height * ratio)
    raster.width = Math.ceil(bounds.width)
    raster.height = Math.ceil(bounds.height)
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    sourceContext.setTransform(ratio, 0, 0, ratio, 0, 0)
    const style = getComputedStyle(title)
    const fontSize = parseFloat(style.fontSize)
    cell = fontSize > 100 ? 4 : 3
    radius = Math.max(45, Math.min(110, fontSize * .8))
    for (const ctx of [rasterContext, sourceContext]) {
      ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
      ctx.letterSpacing = style.letterSpacing
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      ctx.fillStyle = '#fff'
      for (const line of title.querySelectorAll('span')) {
        const rect = line.getBoundingClientRect()
        const metrics = ctx.measureText(line.textContent ?? '')
        const ascent = metrics.fontBoundingBoxAscent
        const descent = metrics.fontBoundingBoxDescent
        const baseline = rect.top - bounds.top + (rect.height - ascent - descent) / 2 + ascent
        ctx.fillText(line.textContent ?? '', rect.left - bounds.left + rect.width / 2, baseline)
      }
    }
    const pixels = rasterContext.getImageData(0, 0, raster.width, raster.height).data
    grains = []
    for (let y = 0; y < raster.height; y += cell) {
      for (let x = 0; x < raster.width; x += cell) {
        let alpha = 0
        for (let dy = 0; dy < cell && y + dy < raster.height; dy++) {
          for (let dx = 0; dx < cell && x + dx < raster.width; dx++) {
            alpha += pixels[((y + dy) * raster.width + x + dx) * 4 + 3]!
          }
        }
        const opacity = alpha / (cell * cell * 255)
        if (opacity < .025) continue
        const ox = x + cell / 2
        const oy = y + cell / 2
        grains.push({ ox, oy, x: ox, y: oy, vx: 0, vy: 0, opacity, energy: 0,
          size: .7 + Math.random() * .65, phase: Math.random() * Math.PI * 2,
          vortex: {
            latitude: Math.asin(Math.random() * 2 - 1), longitude: Math.random() * Math.PI * 2,
            shell: .72 + Math.random() * .28, delay: Math.random() * 180,
            driftX: (Math.random() - .5) * 34, driftY: (Math.random() - .5) * 34,
          } })
      }
    }
    paintBase()
    title.classList.add('title-rendered')
  }

  function wake() {
    if (!frame && !document.hidden) {
      previousTime = performance.now()
      frame = requestAnimationFrame(animate)
    }
  }

  function move(clientX: number, clientY: number) {
    if (blackHole || reducedMotion.matches || !context) return
    const titleBounds = title.getBoundingClientRect()
    if (clientX < titleBounds.left || clientX > titleBounds.right || clientY < titleBounds.top || clientY > titleBounds.bottom) {
      leave()
      return
    }
    const x = clientX - bounds.left
    const y = clientY - bounds.top
    const vx = pointer ? Math.max(-40, Math.min(40, x - pointer.x)) : 0
    const vy = pointer ? Math.max(-40, Math.min(40, y - pointer.y)) : 0
    pointer = { x, y, vx, vy }
    wake()
  }

  function leave() {
    pointer = null
    if (grains.some(grain => grain.energy > .002)) wake()
  }

  function reset() {
    cancelAnimationFrame(frame)
    frame = 0
    pointer = null
    blackHole = null
    for (const grain of grains) {
      grain.x = grain.ox
      grain.y = grain.oy
      grain.vx = grain.vy = grain.energy = 0
    }
    paintBase()
  }

  function collapse() {
    if (!context || !grains.length || blackHole || document.hidden) return false
    pointer = null
    blackHole = { start: performance.now(), origins: grains.map(grain => ({ x: grain.x, y: grain.y })), reduced: reducedMotion.matches }
    wake()
    return true
  }

  function drawBlackHole(time: number) {
    if (!context || !blackHole) return
    const elapsed = time - blackHole.start
    const state = blackHoleState(elapsed, blackHole.reduced)
    if (state.done) {
      reset()
      return
    }
    context.clearRect(0, 0, bounds.width, bounds.height)
    if (blackHole.reduced) {
      context.globalAlpha = state.baseAlpha
      context.drawImage(source, 0, 0, bounds.width, bounds.height)
      context.globalAlpha = 1
      frame = requestAnimationFrame(animate)
      return
    }

    const dots = grains.map((grain, index) => {
      const origin = elapsed < 1900 ? blackHole!.origins[index]! : { x: grain.ox, y: grain.oy }
      return vortexParticle(origin, grain.vortex, elapsed, bounds.width, bounds.height)
    })
    // Use the same cell-by-cell dissolution as hover rather than rotating intact letters.
    if (dots[0]!.travel < 440) {
      context.drawImage(source, 0, 0, bounds.width, bounds.height)
      context.globalCompositeOperation = 'destination-out'
      for (let index = 0; index < grains.length; index++) {
        const grain = grains[index]!
        context.fillStyle = `rgba(0, 0, 0, ${dots[index]!.released})`
        context.fillRect(grain.ox - cell / 2, grain.oy - cell / 2, cell, cell)
      }
      context.globalCompositeOperation = 'source-over'
    }
    context.lineCap = 'round'
    for (let index = 0; index < grains.length; index++) {
      const grain = grains[index]!
      const dot = dots[index]!
      if (dot.alpha < .001) continue
      const alpha = grain.opacity * dot.alpha * (.85 + .15 * Math.sin(grain.phase + time * .003))
      const dx = dot.x - grain.x
      const dy = dot.y - grain.y
      const distance = Math.hypot(dx, dy)
      // Keep trails as small as the hover grains, so the globe remains a cloud of dots.
      const trail = distance > 0 ? Math.min(2, distance * .18) / distance : 0
      context.strokeStyle = `rgba(255, 255, 255, ${alpha})`
      context.lineWidth = grain.size * dot.depthScale
      context.beginPath()
      context.moveTo(dot.x - dx * trail, dot.y - dy * trail)
      context.lineTo(dot.x + .1, dot.y + .1)
      context.stroke()
      grain.x = dot.x
      grain.y = dot.y
    }
    frame = requestAnimationFrame(animate)
  }

  function animate(time: number) {
    frame = 0
    if (!context) return
    if (blackHole) {
      drawBlackHole(time)
      return
    }
    const delta = Math.max(1 / 240, Math.min((time - previousTime) / 1000, .035))
    previousTime = time
    paintBase()
    let unsettled = false
    const moving: Grain[] = []
    for (const grain of grains) {
      let influence = 0
      let targetX = grain.ox
      let targetY = grain.oy
      if (pointer) {
        const dx = grain.ox - pointer.x
        const dy = grain.oy - pointer.y
        const distance = Math.hypot(dx, dy)
        influence = Math.max(0, 1 - distance / radius)
        if (influence > 0) {
          const angle = distance > .01 ? Math.atan2(dy, dx) : grain.phase
          const drift = influence * (25 + Math.min(18, Math.hypot(pointer.vx, pointer.vy)))
          targetX += Math.cos(angle) * drift + pointer.vx * influence * .35
          targetY += Math.sin(angle) * drift + pointer.vy * influence * .35 + Math.sin(time * .0015 + grain.phase) * influence * 4
        }
      }
      const targetEnergy = influence > 0 ? Math.min(1, influence * 3) : 0
      grain.energy += (targetEnergy - grain.energy) * (1 - Math.exp(-delta * (targetEnergy > grain.energy ? 14 : 4)))
      if (grain.energy < .002 && Math.hypot(grain.x - grain.ox, grain.y - grain.oy) < .15) {
        grain.x = grain.ox; grain.y = grain.oy; grain.vx = grain.vy = grain.energy = 0
        continue
      }
      grain.vx += (targetX - grain.x) * 110 * delta
      grain.vy += (targetY - grain.y) * 110 * delta
      grain.vx *= Math.exp(-12 * delta)
      grain.vy *= Math.exp(-12 * delta)
      grain.x += grain.vx * delta
      grain.y += grain.vy * delta
      unsettled = true
      moving.push(grain)
    }
    // Remove the original letter cells, then replace them with drifting firework-like dots.
    context.globalCompositeOperation = 'destination-out'
    for (const grain of moving) {
      context.fillStyle = `rgba(0, 0, 0, ${grain.energy})`
      context.fillRect(grain.ox - cell / 2, grain.oy - cell / 2, cell, cell)
    }
    context.globalCompositeOperation = 'source-over'
    for (const grain of moving) {
      const alpha = grain.opacity * grain.energy * (.85 + Math.sin(time * .003 + grain.phase) * .15)
      context.strokeStyle = `rgba(255, 255, 255, ${alpha})`
      context.lineWidth = grain.size
      context.lineCap = 'round'
      context.beginPath()
      context.moveTo(grain.x - grain.vx * .012, grain.y - grain.vy * .012)
      context.lineTo(grain.x + .1, grain.y + .1)
      context.stroke()
    }
    if (pointer) { pointer.vx *= .87; pointer.vy *= .87 }
    if (unsettled || pointer) frame = requestAnimationFrame(animate)
  }

  return { resize, move, leave, reset, collapse }
}
