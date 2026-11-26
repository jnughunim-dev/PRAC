import * as THREE from 'three'
import { WaterField } from './water-touch.ts'
const vertexShader = `varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`
const fragmentShader = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uVideo;
uniform sampler2D uWater;
uniform vec2 uTexel;
uniform vec2 uVideoSize;
uniform vec2 uScreen;
uniform float uLive;
uniform float uMirror;
uniform float uTime;
uniform float uStrength;
float heightAt(vec2 p) { return texture2D(uWater, clamp(p, uTexel, 1.0 - uTexel)).r; }
vec2 cover(vec2 p) {
  float scale = max(uScreen.x / uVideoSize.x, uScreen.y / uVideoSize.y);
  vec2 uv = (p * uScreen + (uVideoSize * scale - uScreen) * .5) / (uVideoSize * scale);
  if (uMirror > .5) uv.x = 1.0 - uv.x;
  return clamp(uv, vec2(.001), vec2(.999));
}
vec3 background(vec2 uv) {
  vec2 p = uv * vec2(uScreen.x / uScreen.y, 1.0);
  float light = exp(-length((p - vec2(.65, .48)) * vec2(.75, 1.2)) * 2.5);
  float rays = sin((p.x * .6 + p.y * .9 + sin(p.y * 6.0 + uTime * .13) * .08) * 30.0);
  float line = pow(max(0.0, rays), 14.0) * .065;
  return mix(vec3(.018, .048, .057), vec3(.09, .23, .25), light) + line * vec3(.5, .85, .9);
}
void main() {
  // Simulation data has a top-left origin; WebGL fragment UVs have a bottom-left origin.
  vec2 fieldUv = vec2(vUv.x, 1.0 - vUv.y);
  float l = heightAt(fieldUv - vec2(uTexel.x, 0.0));
  float r = heightAt(fieldUv + vec2(uTexel.x, 0.0));
  float t = heightAt(fieldUv - vec2(0.0, uTexel.y));
  float b = heightAt(fieldUv + vec2(0.0, uTexel.y));
  vec2 slope = vec2(r - l, t - b);
  vec2 offset = slope * .055 * uStrength;
  offset.x *= uScreen.y / uScreen.x;
  vec2 refracted = clamp(vUv + offset, vec2(.001), vec2(.999));
  vec3 color;
  if (uLive > .5) {
    vec2 uv = cover(refracted);
    vec2 dispersion = offset * .065;
    color = vec3(texture2D(uVideo, clamp(uv + dispersion, .001, .999)).r,
      texture2D(uVideo, uv).g, texture2D(uVideo, clamp(uv - dispersion, .001, .999)).b);
    color = sRGBTransferEOTF(vec4(color, 1.0)).rgb;
  } else { color = background(refracted); }
  vec3 normal = normalize(vec3(-slope * 2.2 * uStrength, 1.0));
  float specular = pow(max(0.0, dot(reflect(normalize(vec3(-.45, .6, -1.0)), normal), vec3(0.0, 0.0, 1.0))), 28.0);
  float activity = min(1.0, length(slope) * 3.0);
  color += vec3(.54, .80, .86) * specular * activity * .38;
  color += (l + r + t + b - heightAt(fieldUv) * 4.0) * .08 * uStrength;
  gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
  #include <colorspace_fragment>
}`
export class WaterRenderer {
  renderer: THREE.WebGLRenderer
  field = new WaterField(224, 144)
  private scene = new THREE.Scene()
  private camera = new THREE.Camera()
  private texture: THREE.DataTexture
  private videoTexture: THREE.VideoTexture
  private material: THREE.ShaderMaterial
  private geometry = new THREE.PlaneGeometry(2, 2)
  private uploadedRevision = 0
  private width = 0
  private height = 0
  private pixelRatio = 0
  private frameValid = false
  private lastVideoVersion = -1
  private lastFieldRevision = -1
  private lastLive = false
  private lastMirror = true
  private lastStrength = 1
  constructor(video: HTMLVideoElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'default' })
    // The opaque full-screen shader writes every pixel; no depth buffer or clear pass is needed.
    this.renderer.autoClear = false
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75))
    this.videoTexture = new THREE.VideoTexture(video)
    // Three keeps video uploads in sRGB; the custom shader explicitly decodes before lighting.
    this.videoTexture.colorSpace = THREE.SRGBColorSpace
    this.texture = this.makeTexture()
    this.material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, depthTest: false, depthWrite: false, uniforms: {
      uVideo: { value: this.videoTexture }, uWater: { value: this.texture }, uTexel: { value: new THREE.Vector2(1 / this.field.width, 1 / this.field.height) },
      uVideoSize: { value: new THREE.Vector2(1280, 720) }, uScreen: { value: new THREE.Vector2(1, 1) },
      uLive: { value: 0 }, uMirror: { value: 1 }, uTime: { value: 0 }, uStrength: { value: 1 },
    } })
    const quad = new THREE.Mesh(this.geometry, this.material); quad.frustumCulled = false; this.scene.add(quad)
  }
  private makeTexture() {
    const texture = new THREE.DataTexture(this.field.current, this.field.width, this.field.height, THREE.RedFormat, THREE.FloatType)
    const filter = this.renderer.extensions.has('OES_texture_float_linear') ? THREE.LinearFilter : THREE.NearestFilter
    texture.minFilter = filter; texture.magFilter = filter
    texture.needsUpdate = true; return texture
  }
  resize(width: number, height: number) {
    const pixelRatio = Math.min(devicePixelRatio || 1, 1.75)
    if (this.width === width && this.height === height && this.pixelRatio === pixelRatio) return
    const dimensionsChanged = this.width !== width || this.height !== height
    this.width = width; this.height = height; this.pixelRatio = pixelRatio
    this.frameValid = false
    if (this.renderer.getPixelRatio() !== pixelRatio) this.renderer.setPixelRatio(pixelRatio)
    this.renderer.setSize(width, height)
    if (!dimensionsChanged) return
    const longest = 256, scale = longest / Math.max(width, height)
    this.field = new WaterField(Math.max(48, width * scale), Math.max(48, height * scale))
    this.texture.dispose(); this.texture = this.makeTexture()
    this.uploadedRevision = this.field.revision
    this.material.uniforms.uWater!.value = this.texture
    this.material.uniforms.uTexel!.value.set(1 / this.field.width, 1 / this.field.height)
    this.material.uniforms.uScreen!.value.set(width, height)
  }
  draw(time: number, dt: number, video: HTMLVideoElement, live: boolean, mirror: boolean, strength: number) {
    this.field.step(dt)
    // With no waves, the live image changes only when a new camera frame arrives.
    // Keep the displayed frame instead of drawing the exact same pixels again.
    if (live && this.lastLive && this.frameValid && this.field.isPristine
      && typeof video.requestVideoFrameCallback === 'function'
      && this.lastVideoVersion === this.videoTexture.version && this.lastFieldRevision === this.field.revision
      && this.lastMirror === mirror && this.lastStrength === strength) return
    if (this.uploadedRevision !== this.field.revision) {
      this.texture.image.data = this.field.current
      this.texture.needsUpdate = true
      this.uploadedRevision = this.field.revision
    }
    const u = this.material.uniforms
    u.uTime!.value = time; u.uLive!.value = live ? 1 : 0; u.uMirror!.value = mirror ? 1 : 0; u.uStrength!.value = strength
    if (live) u.uVideoSize!.value.set(video.videoWidth || 1280, video.videoHeight || 720)
    this.renderer.render(this.scene, this.camera)
    this.frameValid = true; this.lastLive = live; this.lastMirror = mirror; this.lastStrength = strength
    this.lastVideoVersion = this.videoTexture.version; this.lastFieldRevision = this.field.revision
  }
  dispose() { this.texture.dispose(); this.videoTexture.dispose(); this.geometry.dispose(); this.material.dispose(); this.renderer.dispose() }
}
