import { GAME_FONT } from './typography.ts'

interface Dot { x: number; y: number; strength: number }
interface DotArt { dots: Dot[]; columns: number; rows: number }
const wordCache = new Map<string, DotArt>()
const pigeonCache = new Map<string, HTMLCanvasElement>()

function sampleDots(source: HTMLCanvasElement, columns: number, rows: number): DotArt {
  const sample = document.createElement('canvas')
  sample.width = columns; sample.height = rows
  const ctx = sample.getContext('2d')!
  ctx.drawImage(source, 0, 0, columns, rows)
  const pixels = ctx.getImageData(0, 0, columns, rows).data
  const dots: Dot[] = []
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const index = (y * columns + x) * 4
      const strength = pixels[index]! / 255 * pixels[index + 3]! / 255
      if (strength > .12) dots.push({ x: x + .5, y: y + .5, strength })
    }
  }
  return { dots, columns, rows }
}

export function dotWord(word: string): DotArt {
  const cached = wordCache.get(word)
  if (cached) return cached
  const source = document.createElement('canvas')
  const ctx = source.getContext('2d')!
  const font = `700 96px ${GAME_FONT}`
  ctx.font = font
  source.width = Math.ceil(ctx.measureText(word).width) + 12
  source.height = 116
  ctx.font = font
  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(word, 6, 91)
  const columns = [...word].reduce((sum, char) => sum + (/[a-z]/i.test(char) ? 10 : 16), 0)
  const art = sampleDots(source, columns, 17)
  wordCache.set(word, art)
  return art
}

function drawRings(ctx: CanvasRenderingContext2D, art: DotArt, width: number, height: number, accent = false) {
  const cellX = width / art.columns, cellY = height / art.rows
  const cell = Math.min(cellX, cellY)
  for (const dot of art.dots) {
    // Stable variation gives a photographic halftone texture without frame flicker.
    const variation = ((Math.floor(dot.x) * 37 + Math.floor(dot.y) * 19) % 23) / 22
    const alpha = .24 + dot.strength * .56 + variation * .16
    const radius = cell * (.29 + dot.strength * .12)
    const x = dot.x * cellX, y = dot.y * cellY
    ctx.strokeStyle = `rgba(${accent ? '224,248,255' : '242,247,255'},${alpha})`
    ctx.lineWidth = cell * (.12 + dot.strength * .1)
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.stroke()
    if (dot.strength > .8 && variation > .76) {
      ctx.fillStyle = `rgba(247,251,255,${alpha * .5})`
      ctx.beginPath(); ctx.arc(x, y, radius * .35, 0, Math.PI * 2); ctx.fill()
    }
  }
}

export function drawDotWord(ctx: CanvasRenderingContext2D, word: string, width: number, height: number, accent = false) {
  ctx.save()
  ctx.translate(-width / 2, -height / 2)
  drawRings(ctx, dotWord(word), width, height, accent)
  ctx.restore()
}

function makePigeon(step: number, hit: boolean) {
  const source = document.createElement('canvas')
  source.width = 210; source.height = 228
  const ctx = source.getContext('2d')!
  const ellipse = (x: number, y: number, rx: number, ry: number, rotation: number, color: string) => {
    ctx.fillStyle = color
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2); ctx.fill()
  }
  const stroke = (points: number[][], color: string, lineWidth: number) => {
    ctx.strokeStyle = color; ctx.lineWidth = lineWidth; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    ctx.beginPath()
    points.forEach(([x, y], index) => index ? ctx.lineTo(x!, y!) : ctx.moveTo(x!, y!))
    ctx.stroke()
  }
  // A filled silhouette lets the rings describe real feathers, neck, beak and feet,
  // rather than merely replacing the old ASCII strokes with sparse circles.
  ctx.fillStyle = '#a0a0a0'
  ctx.beginPath(); ctx.moveTo(55, 131); ctx.lineTo(4, 171); ctx.lineTo(15, 185); ctx.lineTo(79, 165); ctx.fill()
  stroke([[82, 179], [80 - step * 7, 205], [73 - step * 14, 219], [59 - step * 14, 219]], '#dedede', 5)
  stroke([[113, 179], [116 + step * 7, 205], [119 + step * 14, 219], [134 + step * 14, 219]], '#efefef', 5)
  ellipse(89, 133, 68, 55, -.18, '#e2e2e2')
  ctx.fillStyle = '#d0d0d0'
  ctx.beginPath(); ctx.moveTo(105, 121); ctx.quadraticCurveTo(114, 86, 123, 57)
  ctx.lineTo(159, 57); ctx.quadraticCurveTo(143, 97, 149, 135); ctx.closePath(); ctx.fill()
  ellipse(142, 42, 25, 28, -.16, '#f6f6f6')
  ctx.fillStyle = '#fff'
  ctx.beginPath(); ctx.moveTo(162, 33); ctx.lineTo(188, 36); ctx.lineTo(164, 48); ctx.closePath(); ctx.fill()
  ellipse(82, 132 - Math.abs(step) * 3, 47, 32, -.28 - step * .04, '#979797')
  stroke([[54, 130], [71, 151], [103, 143]], '#d0d0d0', 5)
  stroke([[66, 120], [83, 141], [113, 132]], '#c8c8c8', 4)
  stroke([[124, 72], [140, 80]], '#858585', 7)
  ellipse(151, 32, 5.5, 5.5, 0, '#000')
  if (hit) {
    stroke([[146, 27], [156, 37]], '#fff', 3)
    stroke([[156, 27], [146, 37]], '#fff', 3)
  }
  const art = sampleDots(source, 45, 49)
  const texture = document.createElement('canvas')
  texture.width = 420; texture.height = 456
  const textureContext = texture.getContext('2d')!
  textureContext.scale(2, 2)
  drawRings(textureContext, art, 210, 228)
  return texture
}

export function drawDotPigeon(ctx: CanvasRenderingContext2D, walking: boolean, stride: number, hit: boolean, left: boolean, height: number) {
  const step = walking ? stride > 0 ? 1 : -1 : 0
  const key = `${step}/${hit}`
  let texture = pigeonCache.get(key)
  if (!texture) { texture = makePigeon(step, hit); pigeonCache.set(key, texture) }
  const width = height * 210 / 228
  ctx.save()
  if (left) ctx.scale(-1, 1)
  ctx.drawImage(texture, -width / 2, -height, width, height)
  ctx.restore()
}
