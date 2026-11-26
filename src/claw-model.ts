import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { BED_Y, OUTLET } from './claw-game.ts'

const sphere = new THREE.SphereGeometry(1, 24, 18)
const metal = new THREE.MeshStandardMaterial({ color: '#bac8d2', metalness: .94, roughness: .22 })
const darkMetal = new THREE.MeshStandardMaterial({ color: '#263844', metalness: .82, roughness: .3 })
const enamel = new THREE.MeshPhysicalMaterial({ color: '#2851a0', metalness: .32, roughness: .28, clearcoat: .7, clearcoatRoughness: .18 })
const cream = new THREE.MeshPhysicalMaterial({ color: '#f0eee6', metalness: .1, roughness: .35, clearcoat: .35 })
const bedMaterial = new THREE.MeshStandardMaterial({ color: '#d6e0dc', roughness: .87 })
const rubber = new THREE.MeshPhysicalMaterial({ color: '#ffcb20', roughness: .34, metalness: 0, clearcoat: .22, clearcoatRoughness: .35 })
const orange = new THREE.MeshPhysicalMaterial({ color: '#f68321', roughness: .29, clearcoat: .25 })
const black = new THREE.MeshStandardMaterial({ color: '#11151c', roughness: .19 })
const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .18 })

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const object = new THREE.Mesh(geometry, material)
  object.position.set(x, y, z)
  object.castShadow = true; object.receiveShadow = true
  parent.add(object)
  return object
}

function box(parent: THREE.Object3D, w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, radius = .035) {
  return mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, w / 3, h / 3, d / 3)), material, parent, x, y, z)
}

function ellipsoid(parent: THREE.Object3D, material: THREE.Material, position: number[], scale: number[]) {
  const object = mesh(sphere, material, parent, ...position as [number, number, number])
  object.scale.set(...scale as [number, number, number])
  return object
}

function tube(parent: THREE.Object3D, points: number[][], radius: number, material = metal) {
  const curve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point as [number, number, number])))
  return mesh(new THREE.TubeGeometry(curve, 28, radius, 10, false), material, parent)
}

function label(parent: THREE.Object3D, text: string, detail: string, width: number, height: number, x: number, y: number, z: number, background = '#f0eee6', color = '#203e75') {
  const canvas = document.createElement('canvas')
  canvas.width = 1024; canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = background; ctx.fillRect(0, 0, 1024, 256)
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillStyle = color; ctx.font = '700 100px Helvetica, Arial, sans-serif'
  ctx.fillText(text, 512, detail ? 103 : 128, 950)
  if (detail) { ctx.font = '400 26px Helvetica, Arial, sans-serif'; ctx.fillText(detail, 512, 194) }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const material = new THREE.MeshBasicMaterial({ map: texture })
  const plane = mesh(new THREE.PlaneGeometry(width, height), material, parent, x, y, z)
  plane.castShadow = false
  return plane
}

export function createRubberDuck(index = 0) {
  const root = new THREE.Group()
  root.name = `rubber-duck-${index}`
  const bodyMaterial = rubber.clone()
  bodyMaterial.color.set(['#ffd12d', '#ffca16', '#f8c52b', '#ffd849'][index % 4]!)
  ellipsoid(root, bodyMaterial, [0, .3, -.025], [.37, .3, .43])
  ellipsoid(root, bodyMaterial, [0, .49, .19], [.18, .25, .19])
  ellipsoid(root, bodyMaterial, [0, .7, .22], [.246, .249, .245])
  for (const side of [-1, 1]) {
    const wing = ellipsoid(root, bodyMaterial, [side * .32, .34, -.085], [.085, .165, .255])
    wing.rotation.x = -.28; wing.rotation.z = side * .16
    ellipsoid(root, black, [side * .194, .756, .375], [.039, .043, .031])
    ellipsoid(root, white, [side * .198, .769, .402], [.01, .012, .006])
  }
  const tail = ellipsoid(root, bodyMaterial, [0, .39, -.37], [.19, .18, .23])
  tail.rotation.x = -.55
  const tip = mesh(new THREE.ConeGeometry(.12, .25, 24), bodyMaterial, root, 0, .52, -.46)
  tip.rotation.x = -.65
  const beak = box(root, .275, .105, .25, orange, 0, .66, .455, .047)
  beak.rotation.x = -.1
  box(root, .23, .047, .19, orange, 0, .609, .47, .02)
  tube(root, [[-.115, .621, .515], [0, .616, .581], [.115, .621, .515]], .006,
    new THREE.MeshStandardMaterial({ color: '#a54112', roughness: .6 }))
  for (const x of [-.045, .045]) ellipsoid(root, black, [x, .713, .50], [.009, .004, .015])
  // Rotate each duck about its body centre, rather than a point beneath its feet.
  for (const child of root.children) child.position.y -= .36
  root.rotation.order = 'YXZ'
  return root
}

export const FINGER_OPEN_ANGLE = .67

export function createThreeProngClaw() {
  const claw = new THREE.Group()
  claw.name = 'three-prong-claw'
  mesh(new THREE.CylinderGeometry(.11, .17, .24, 32), metal, claw, 0, -.025, 0)
  mesh(new THREE.CylinderGeometry(.175, .175, .055, 32), darkMetal, claw, 0, -.135, 0)
  const collar = mesh(new THREE.CylinderGeometry(.10, .10, .075, 24), metal, claw, 0, .04, 0)
  const fingers: THREE.Group[] = []
  const links: THREE.Mesh[] = []
  // A curved flat steel strip: each fingertip stays in its own 120-degree sector.
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(.13, -.22, 0),
    new THREE.Vector3(.16, -.46, 0), new THREE.Vector3(.06, -.64, 0),
    new THREE.Vector3(-.07, -.70, 0),
  ])
  const edgeA: THREE.Vector2[] = [], edgeB: THREE.Vector2[] = []
  for (let i = 0; i <= 48; i++) {
    const point = curve.getPoint(i / 48), tangent = curve.getTangent(i / 48)
    const width = i > 37 ? .025 : .031
    edgeA.push(new THREE.Vector2(point.x - tangent.y * width, point.y + tangent.x * width))
    edgeB.push(new THREE.Vector2(point.x + tangent.y * width, point.y - tangent.x * width))
  }
  const shape = new THREE.Shape([...edgeA, ...edgeB.reverse()])
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: .055, steps: 1, bevelEnabled: true, bevelSegments: 2, bevelSize: .005, bevelThickness: .005 })
  geometry.translate(0, 0, -.0275)
  for (let i = 0; i < 3; i++) {
    const radial = new THREE.Group()
    radial.rotation.y = -Math.PI / 2 + i * Math.PI * 2 / 3
    claw.add(radial)
    box(radial, .16, .07, .11, metal, .145, -.16, 0, .02)
    const finger = new THREE.Group()
    finger.position.set(.19, -.16, 0); radial.add(finger)
    const pin = mesh(new THREE.CylinderGeometry(.052, .052, .13, 20), darkMetal, radial, .19, -.16, 0)
    pin.rotation.x = Math.PI / 2
    mesh(geometry, metal, finger)
    const pad = box(finger, .075, .045, .075, darkMetal, -.056, -.692, 0, .018)
    pad.rotation.z = .22
    const link = mesh(new THREE.CylinderGeometry(.014, .014, 1, 10), metal, radial)
    fingers.push(finger); links.push(link)
  }
  const up = new THREE.Vector3(0, 1, 0)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), delta = new THREE.Vector3()
  function setClosure(closure: number) {
    const amount = THREE.MathUtils.clamp(closure, 0, 1)
    const angle = FINGER_OPEN_ANGLE * (1 - amount)
    collar.position.y = .065 - amount * .09
    fingers.forEach((finger, i) => {
      finger.rotation.z = angle
      a.set(.085, collar.position.y, 0)
      b.set(.19 + .065 * Math.cos(angle) + .12 * Math.sin(angle), -.16 + .065 * Math.sin(angle) - .12 * Math.cos(angle), 0)
      const link = links[i]!
      link.position.copy(a).add(b).multiplyScalar(.5)
      delta.subVectors(b, a)
      link.scale.y = delta.length()
      link.quaternion.setFromUnitVectors(up, delta.normalize())
    })
  }
  setClosure(0)
  return { claw, fingers, setClosure }
}

export function buildClawMachine() {
  const root = new THREE.Group()
  root.name = 'lucky-duck-machine'
  // A full lower cabinet, with a real opening in the centre of its front panel.
  box(root, 4.16, 1.78, .12, cream, 0, 1.09, -1.74, .04)
  for (const x of [-2.01, 2.01]) box(root, .14, 1.78, 3.48, cream, x, 1.09, 0, .04)
  for (const x of [-1.38, 1.38]) box(root, 1.4, 1.78, .12, cream, x, 1.09, 1.74, .04)
  box(root, 1.36, .50, .12, cream, 0, 1.73, 1.74, .03)
  box(root, 1.36, .15, .12, cream, 0, .275, 1.74, .03)
  box(root, 4.05, .12, 3.5, cream, 0, .24, 0, .035)
  for (const z of [-1.77, 1.77]) box(root, 4.24, .13, .14, enamel, 0, BED_Y - .06, z, .035)
  for (const x of [-2.05, 2.05]) box(root, .14, .13, 3.42, enamel, x, BED_Y - .06, 0, .035)
  box(root, 4.24, .15, 3.67, enamel, 0, .2, 0, .045)
  for (const x of [-1.72, 1.72]) for (const z of [-1.44, 1.44]) {
    mesh(new THREE.CylinderGeometry(.15, .15, .15, 24), darkMetal, root, x, .08, z)
  }
  for (const x of [-.67, .67]) box(root, .09, 1.14, .11, enamel, x, .91, 1.80, .025)
  for (const y of [.34, 1.48]) box(root, 1.43, .09, .11, enamel, 0, y, 1.80, .025)
  box(root, 1.23, 1.08, .025, black, 0, .91, .84, .02)
  for (const x of [-.62, .62]) box(root, .04, 1.08, .88, darkMetal, x, .91, 1.30, .015)
  label(root, 'PRIZE OUT', '', .87, .15, 0, 1.71, 1.812)
  const chute = box(root, 1.16, .045, 1.34, darkMetal, 0, .53, 1.53, .015)
  chute.rotation.x = .48
  for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
    box(root, .028, .21, .025, darkMetal, side * (1.18 + i * .09), .69, 1.813, .004)
  }
  box(root, 1.1, .13, .49, enamel, 1.24, 2.02, 1.79, .06)
  const joystick = mesh(new THREE.CylinderGeometry(.035, .035, .20, 20), metal, root, 1.01, 2.18, 1.86)
  joystick.rotation.z = -.18
  ellipsoid(root, enamel, [.99, 2.30, 1.86], [.10, .10, .10])
  mesh(new THREE.CylinderGeometry(.12, .13, .07, 32), orange, root, 1.53, 2.12, 1.86)
  label(root, 'ONE MORE TRY', '', 1.0, .14, -1.27, 1.62, 1.811)

  // The bed and trim leave the central delivery well unobstructed.
  box(root, 3.9, .11, 2.20, bedMaterial, 0, BED_Y - .055, -.52, .025)
  for (const x of [-1.265, 1.265]) box(root, 1.37, .11, 1.08, bedMaterial, x, BED_Y - .055, 1.12, .025)
  box(root, OUTLET.halfWidth * 2, .06, .06, metal, 0, BED_Y + .025, OUTLET.back, .015)
  for (const x of [-OUTLET.halfWidth, OUTLET.halfWidth]) {
    box(root, .055, .06, 1.08, metal, x, BED_Y + .025, 1.12, .015)
    const wall = box(root, .035, .30, 1.08, darkMetal, x, BED_Y - .16, 1.12, .01)
    wall.castShadow = false
  }

  const back = new THREE.MeshStandardMaterial({ color: '#203e75', roughness: .48, metalness: .15 })
  box(root, 4, 3.36, .075, back, 0, 3.70, -1.73)
  label(root, 'GOOD LUCK.', 'A LITTLE LUCK. A LITTLE DUCK.', 2.55, .68, 0, 3.70, -1.681, '#203e75', '#a8c7e0')
  for (const x of [-1.99, 1.99]) for (const z of [-1.7, 1.7]) {
    box(root, .13, 3.40, .13, enamel, x, 3.70, z, .035)
    box(root, .027, 3.24, .027, metal, x - Math.sign(x) * .065, 3.70, z + .066, .006)
  }
  box(root, 4.28, .58, 3.76, enamel, 0, 5.67, 0, .12)
  box(root, 4.30, .055, 3.78, metal, 0, 5.38, 0, .018)
  label(root, 'LUCKY DUCK', 'RUBBER DUCK CLUB  /  EST. 2026', 3.5, .46, 0, 5.68, 1.891)
  const led = new THREE.MeshStandardMaterial({ color: '#fff5d9', emissive: '#ffedbe', emissiveIntensity: 2.3 })
  box(root, 3.7, .035, .09, led, 0, 5.345, 1.38, .01)
  const insideLight = new THREE.PointLight('#fff1cf', 15, 6, 2)
  insideLight.position.set(0, 4.9, .1); root.add(insideLight)

  const glass = new THREE.MeshPhysicalMaterial({
    color: '#dfefff', roughness: .06, metalness: 0, transmission: .96, thickness: .035,
    transparent: true, opacity: .19, ior: 1.47, depthWrite: false,
    side: THREE.DoubleSide, envMapIntensity: .7,
  })
  for (const x of [-1.99, 1.99]) {
    const side = mesh(new THREE.PlaneGeometry(3.25, 3.22), glass, root, x, 3.70, 0)
    side.rotation.y = Math.PI / 2; side.castShadow = false; side.renderOrder = 3
  }
  const front = mesh(new THREE.PlaneGeometry(3.86, 3.22), glass, root, 0, 3.70, 1.72)
  front.castShadow = false; front.renderOrder = 4
  // Narrow specular strips make the panes legible without clouding the contents.
  const reflection = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .10, depthWrite: false, side: THREE.DoubleSide })
  const shine = mesh(new THREE.PlaneGeometry(.045, 2.90), reflection, root, -1.61, 3.70, 1.725)
  shine.castShadow = false; shine.rotation.z = -.018; shine.renderOrder = 5
  const latch = box(root, .045, .34, .08, metal, 1.73, 3.25, 1.76, .015)
  latch.castShadow = false

  // Two X rails and a moving Z bridge, with a trolley and visible suspension cable.
  for (const z of [-1.13, 1.13]) {
    const rail = mesh(new THREE.CylinderGeometry(.035, .035, 3.7, 20), metal, root, 0, 5.19, z)
    rail.rotation.z = Math.PI / 2
  }
  const bridge = new THREE.Group(); root.add(bridge)
  for (const x of [-.14, .14]) {
    const rail = mesh(new THREE.CylinderGeometry(.03, .03, 2.6, 20), metal, bridge, x, 5.16, 0)
    rail.rotation.x = Math.PI / 2
  }
  const trolley = new THREE.Group(); root.add(trolley)
  box(trolley, .48, .19, .45, enamel, 0, 0, 0, .04)
  mesh(new THREE.CylinderGeometry(.13, .13, .12, 24), darkMetal, trolley, 0, -.12, 0)
  const cable = mesh(new THREE.CylinderGeometry(.018, .018, 1, 12), darkMetal, root)
  const { claw, fingers, setClosure } = createThreeProngClaw()
  root.add(claw)

  const target = new THREE.Group(); root.add(target)
  const targetMaterial = new THREE.MeshBasicMaterial({ color: '#5bddd0', transparent: true, opacity: .62, side: THREE.DoubleSide, depthWrite: false })
  const ring = mesh(new THREE.RingGeometry(.25, .265, 64), targetMaterial, target)
  ring.rotation.x = -Math.PI / 2; ring.castShadow = false
  for (const x of [-.32, .32]) box(target, .1, .008, .012, targetMaterial, x, 0, 0, .001)
  for (const z of [-.32, .32]) box(target, .012, .008, .1, targetMaterial, 0, 0, z, .001)
  return { root, bridge, trolley, cable, claw, fingers, target, setClosure }
}
