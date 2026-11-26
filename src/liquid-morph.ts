import { liquidProgress, liquidWarp } from './sphere-expansion.ts'

interface MeshVertex {
  sx: number; sy: number; tx: number; ty: number
  angle: number; ring: number; sphereU: number; sphereV: number; waxU: number; waxV: number
}

/** One deforming skin with two registered UV maps, not two independently fading objects. */
export function createLiquidMorph(canvas: HTMLCanvasElement, sphereURL: string, waxURL: string, onReady: () => void) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true })
  let ready = false
  let width = 0, height = 0, diameter = 0, waxSize = 0
  let vertices: MeshVertex[] = []
  let positions = new Float32Array()
  let indexCount = 0
  let waxRadii: number[] = []
  let sourceRadius = .445
  const segments = 112, rings = 14
  if (!gl) return { get ready() { return false }, resize() {}, draw() {}, clear() {} }

  function shader(type: number, source: string) {
    const result = gl!.createShader(type)!
    gl!.shaderSource(result, source)
    gl!.compileShader(result)
    if (!gl!.getShaderParameter(result, gl!.COMPILE_STATUS)) throw new Error('Liquid shader compilation failed')
    return result
  }
  let program: WebGLProgram
  try {
    program = gl.createProgram()!
    gl.attachShader(program, shader(gl.VERTEX_SHADER, `
      attribute vec2 a_position;
      attribute vec2 a_sphereUV;
      attribute vec2 a_waxUV;
      uniform vec2 u_resolution;
      varying vec2 v_sphereUV;
      varying vec2 v_waxUV;
      void main() {
        gl_Position = vec4(a_position.x * 2.0 / u_resolution.x, -a_position.y * 2.0 / u_resolution.y, 0.0, 1.0);
        v_sphereUV = a_sphereUV; v_waxUV = a_waxUV;
      }
    `))
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
      precision mediump float;
      uniform sampler2D u_sphere;
      uniform sampler2D u_wax;
      uniform float u_mix;
      varying vec2 v_sphereUV;
      varying vec2 v_waxUV;
      void main() {
        vec4 sphere = texture2D(u_sphere, v_sphereUV);
        vec4 wax = texture2D(u_wax, v_waxUV);
        gl_FragColor = mix(sphere, wax, u_mix);
      }
    `))
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Liquid program linking failed')
  } catch { return { get ready() { return false }, resize() {}, draw() {}, clear() {} } }

  gl.useProgram(program)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  const positionBuffer = gl.createBuffer()!
  const sphereUVBuffer = gl.createBuffer()!
  const waxUVBuffer = gl.createBuffer()!
  const indexBuffer = gl.createBuffer()!
  const resolution = gl.getUniformLocation(program, 'u_resolution')
  const mixture = gl.getUniformLocation(program, 'u_mix')

  function attribute(name: string, buffer: WebGLBuffer) {
    const location = gl!.getAttribLocation(program, name)
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer)
    gl!.enableVertexAttribArray(location)
    gl!.vertexAttribPointer(location, 2, gl!.FLOAT, false, 0, 0)
  }
  attribute('a_position', positionBuffer)
  attribute('a_sphereUV', sphereUVBuffer)
  attribute('a_waxUV', waxUVBuffer)

  async function image(url: string) {
    const result = new Image()
    result.src = url
    await result.decode()
    return result
  }

  function alphaMap(image: HTMLImageElement) {
    const scratch = document.createElement('canvas')
    scratch.width = scratch.height = 320
    const context = scratch.getContext('2d', { willReadFrequently: true })!
    context.drawImage(image, 0, 0, 320, 320)
    return context.getImageData(0, 0, 320, 320).data
  }

  function texture(image: HTMLImageElement, unit: number, uniform: string) {
    const texture = gl!.createTexture()!
    gl!.activeTexture(gl!.TEXTURE0 + unit)
    gl!.bindTexture(gl!.TEXTURE_2D, texture)
    gl!.pixelStorei(gl!.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, image)
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR)
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR)
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE)
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE)
    gl!.uniform1i(gl!.getUniformLocation(program, uniform), unit)
  }

  function buildMesh() {
    if (!ready) return
    vertices = []
    const sphereUV: number[] = [], waxUV: number[] = [], indices: number[] = []
    for (let ring = 0; ring <= rings; ring++) {
      const fraction = ring / rings
      for (let segment = 0; segment <= segments; segment++) {
        const angle = segment / segments * Math.PI * 2
        const cos = Math.cos(angle), sin = Math.sin(angle)
        const targetRadius = waxRadii[segment % segments]!
        const u = .44 + cos * targetRadius * fraction
        const v = .45 + sin * targetRadius * fraction
        const vertex = {
          sx: cos * diameter / 2 * fraction, sy: sin * diameter / 2 * fraction,
          tx: (u - .5) * waxSize, ty: (v - .5) * waxSize,
          angle, ring: fraction, sphereU: .5 + cos * sourceRadius * fraction,
          sphereV: .5 + sin * sourceRadius * fraction, waxU: u, waxV: v,
        }
        vertices.push(vertex)
        sphereUV.push(vertex.sphereU, vertex.sphereV)
        waxUV.push(u, v)
        if (ring < rings && segment < segments) {
          const a = ring * (segments + 1) + segment, b = a + segments + 1
          indices.push(a, b, a + 1, a + 1, b, b + 1)
        }
      }
    }
    positions = new Float32Array(vertices.length * 2)
    gl!.bindBuffer(gl!.ARRAY_BUFFER, sphereUVBuffer)
    gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array(sphereUV), gl!.STATIC_DRAW)
    gl!.bindBuffer(gl!.ARRAY_BUFFER, waxUVBuffer)
    gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array(waxUV), gl!.STATIC_DRAW)
    gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, indexBuffer)
    gl!.bufferData(gl!.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl!.STATIC_DRAW)
    indexCount = indices.length
  }

  Promise.all([image(sphereURL), image(waxURL)]).then(([sphere, wax]) => {
    const pixels = alphaMap(wax)
    const radii: number[] = []
    for (let segment = 0; segment < segments; segment++) {
      const angle = segment / segments * Math.PI * 2
      let outer = .15
      for (let step = 1; step < 320; step++) {
        const r = step / 320
        const x = Math.round((.44 + Math.cos(angle) * r) * 319)
        const y = Math.round((.45 + Math.sin(angle) * r) * 319)
        if (x < 0 || x >= 320 || y < 0 || y >= 320) break
        if (pixels[(y * 320 + x) * 4 + 3]! > 45) outer = r
      }
      radii.push(outer)
    }
    waxRadii = radii.map((value, i) => (radii[(i + segments - 1) % segments]! + value * 2 + radii[(i + 1) % segments]!) / 4 * 1.035)
    const spherePixels = alphaMap(sphere)
    let edge = 160
    for (let x = 160; x < 320; x++) if (spherePixels[(160 * 320 + x) * 4 + 3]! > 180) edge = x
    sourceRadius = Math.min(.49, (edge - 160) / 320)
    texture(sphere, 0, 'u_sphere')
    texture(wax, 1, 'u_wax')
    ready = true
    buildMesh()
    canvas.dataset.ready = 'true'
    onReady()
  }).catch(() => { canvas.dataset.ready = 'false' })

  function resize(w: number, h: number, sphereSize: number, meltedSize: number) {
    if (width === w && height === h && diameter === sphereSize && waxSize === meltedSize) return
    width = w; height = h; diameter = sphereSize; waxSize = meltedSize
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(w * ratio)
    canvas.height = Math.round(h * ratio)
    gl!.viewport(0, 0, canvas.width, canvas.height)
    buildMesh()
  }

  function clear() {
    gl!.clearColor(0, 0, 0, 0)
    gl!.clear(gl!.COLOR_BUFFER_BIT)
  }

  function draw(progress: number) {
    if (!ready || !vertices.length) return
    const blend = liquidProgress(progress)
    const warp = liquidWarp(progress, diameter)
    for (let i = 0; i < vertices.length; i++) {
      const vertex = vertices[i]!
      const ripple = Math.sin(vertex.angle * 3 + blend * Math.PI * 3) * .035 + Math.sin(vertex.angle * 5 - blend * Math.PI * 2) * .012
      const wave = ripple * warp.elasticity * diameter * vertex.ring
      positions[i * 2] = vertex.sx * (1 - blend) * warp.scaleX + vertex.tx * blend + Math.cos(vertex.angle) * wave
      positions[i * 2 + 1] = vertex.sy * (1 - blend) * warp.scaleY + vertex.ty * blend + Math.sin(vertex.angle) * wave + warp.sag
    }
    clear()
    gl!.useProgram(program)
    gl!.uniform2f(resolution, width, height)
    gl!.uniform1f(mixture, blend)
    gl!.bindBuffer(gl!.ARRAY_BUFFER, positionBuffer)
    gl!.bufferData(gl!.ARRAY_BUFFER, positions, gl!.DYNAMIC_DRAW)
    gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, indexBuffer)
    gl!.drawElements(gl!.TRIANGLES, indexCount, gl!.UNSIGNED_SHORT, 0)
  }

  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); ready = false; canvas.dataset.ready = 'false'; onReady() })
  return { get ready() { return ready }, resize, draw, clear }
}
