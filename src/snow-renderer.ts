import * as THREE from 'three'
import { FrostField } from './snow-simulation.ts'
const vertex = `varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`
const fragment = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uVideo; uniform sampler2D uFog;
uniform vec2 uScreen; uniform vec2 uVideoSize; uniform float uLive;
vec2 cameraUV(vec2 p) {
 float scale=max(uScreen.x/uVideoSize.x,uScreen.y/uVideoSize.y);
 vec2 uv=(p*uScreen+(uVideoSize*scale-uScreen)*.5)/(uVideoSize*scale);
 uv.x=1.-uv.x; return clamp(uv,.001,.999);
}
vec3 image(vec2 p) {
 if(uLive<.5) return mix(vec3(.20,.29,.34),vec3(.56,.66,.70),smoothstep(0.,1.,p.y));
 return sRGBTransferEOTF(texture2D(uVideo,cameraUV(p))).rgb;
}
void main() {
 vec3 color=image(vUv);float fog=texture2D(uFog,vec2(vUv.x,1.-vUv.y)).r;
 if(fog>.002){
  vec2 d=vec2(7.)/uScreen;
  vec3 blur=color*.20;
  blur+=(image(vUv+vec2(d.x,0.))+image(vUv-vec2(d.x,0.))+image(vUv+vec2(0.,d.y))+image(vUv-vec2(0.,d.y)))*.12;
  blur+=(image(vUv+d)+image(vUv-d)+image(vUv+vec2(d.x,-d.y))+image(vUv+vec2(-d.x,d.y)))*.08;
  color=mix(color,mix(blur,vec3(.83,.89,.91),.60),min(.94,fog*.96));
 }
 gl_FragColor=vec4(color,1.);
 #include <colorspace_fragment>
}`
export class SnowRenderer {
  renderer: THREE.WebGLRenderer
  frost = new FrostField()
  private video: THREE.VideoTexture
  private fog: THREE.DataTexture
  private scene = new THREE.Scene(); private camera = new THREE.Camera()
  private material: THREE.ShaderMaterial; private geometry = new THREE.PlaneGeometry(2, 2)
  private revision = -1; private width = 0; private height = 0
  private valid = false; private lastLive = false; private lastVideoVersion = -1; private lastFogRevision = -1
  constructor(video: HTMLVideoElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, depth: false, stencil: false })
    this.renderer.autoClear = false; this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75))
    this.video = new THREE.VideoTexture(video); this.video.colorSpace = THREE.SRGBColorSpace
    this.fog = this.makeFog()
    this.material = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, depthTest: false, depthWrite: false, uniforms: {
      uVideo: { value: this.video }, uFog: { value: this.fog }, uScreen: { value: new THREE.Vector2(1, 1) }, uVideoSize: { value: new THREE.Vector2(1280, 720) }, uLive: { value: 0 },
    } })
    const quad = new THREE.Mesh(this.geometry, this.material); quad.frustumCulled = false; this.scene.add(quad)
  }
  private makeFog() {
    const texture = new THREE.DataTexture(this.frost.pixels, this.frost.width, this.frost.height, THREE.RedFormat, THREE.UnsignedByteType)
    texture.minFilter = texture.magFilter = THREE.LinearFilter; texture.needsUpdate = true; return texture
  }
  resize(width: number, height: number) {
    if (this.width === width && this.height === height) return
    this.width = width; this.height = height; this.renderer.setSize(width, height)
    this.valid = false
    const scale = 256 / Math.max(width, height)
    this.frost = new FrostField(Math.max(48, Math.round(width * scale)), Math.max(48, Math.round(height * scale)))
    this.fog.dispose(); this.fog = this.makeFog(); this.revision = -1
    this.material.uniforms.uFog!.value = this.fog; this.material.uniforms.uScreen!.value.set(width, height)
  }
  draw(video: HTMLVideoElement, live: boolean, dt: number) {
    this.frost.step(dt)
    if (this.valid && live === this.lastLive && this.frost.revision === this.lastFogRevision
      && (!live || typeof video.requestVideoFrameCallback === 'function' && this.video.version === this.lastVideoVersion)) return
    if (this.frost.revision !== this.revision) { this.fog.image.data = this.frost.pixels; this.fog.needsUpdate = true; this.revision = this.frost.revision }
    this.material.uniforms.uLive!.value = live ? 1 : 0
    if (live) this.material.uniforms.uVideoSize!.value.set(video.videoWidth || 1280, video.videoHeight || 720)
    this.renderer.render(this.scene, this.camera)
    this.valid = true; this.lastLive = live; this.lastVideoVersion = this.video.version; this.lastFogRevision = this.frost.revision
  }
  dispose() { this.video.dispose(); this.fog.dispose(); this.material.dispose(); this.geometry.dispose(); this.renderer.dispose() }
}

export function cloudSprite() {
  const canvas = document.createElement('canvas'); canvas.width = 360; canvas.height = 210
  const ctx = canvas.getContext('2d')!
  const puffs = [[90,125,54],[136,93,66],[203,98,63],[252,127,51],[173,132,68]]
  for (const [x, y, radius] of puffs) {
    const gradient = ctx.createRadialGradient(x! - 12, y! - 22, 2, x!, y!, radius!)
    gradient.addColorStop(0, '#ffffff'); gradient.addColorStop(.65, '#f2f8fc'); gradient.addColorStop(1, '#cddde8')
    ctx.fillStyle = gradient; ctx.beginPath(); ctx.arc(x!, y!, radius!, 0, Math.PI * 2); ctx.fill()
  }
  return canvas
}
