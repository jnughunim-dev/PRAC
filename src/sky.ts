// Deterministic stars keep their positions when the screen is resized.
let seed = 147
function random() {
  seed = (seed * 16807) % 2147483647
  return (seed - 1) / 2147483646
}
const stars = Array.from({ length: 580 }, () => ({
  x: random(), y: random(), radius: random() * .7 + .35,
  alpha: random() * .55 + .2, phase: random() * Math.PI * 2,
  speed: random() * .0005 + .00015,
}))

export function paintSky(canvas: HTMLCanvasElement, width: number, height: number, time: number) {
  const context = canvas.getContext('2d')!
  context.clearRect(0, 0, width, height)
  context.fillStyle = '#000'
  context.fillRect(0, 0, width, height)
  const density = Math.min(1, width / 1100)
  stars.slice(0, Math.max(160, Math.round(stars.length * density))).forEach((star) => {
    const x = star.x * width
    const y = star.y * height
    const opacity = star.alpha * (.7 + Math.sin(time * star.speed + star.phase) * .3) * (1 - star.y * .5)
    // Small luminous dots, matching the pinpoints in the firework particles.
    context.fillStyle = `rgba(255, 255, 255, ${opacity})`
    context.shadowColor = `rgba(255, 255, 255, ${opacity * .45})`
    context.shadowBlur = star.radius > .85 ? 3 : 0
    context.beginPath()
    context.arc(x, y, star.radius, 0, Math.PI * 2)
    context.fill()
  })
  context.shadowBlur = 0
}
