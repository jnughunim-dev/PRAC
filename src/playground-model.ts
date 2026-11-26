import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { RIDES, seesawAngle, swingAngle, slideTrack, type PlaygroundSnapshot } from './playground-world.ts'
const sphere = new THREE.SphereGeometry(1, 20, 14)
const materials = new Map<string, THREE.MeshStandardMaterial>()
function mat(color: string, roughness = .7) {
  const key = `${color}/${roughness}`
  if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, roughness }))
  return materials.get(key)!
}
function mesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry, color: string | THREE.Material, x = 0, y = 0, z = 0) {
  const object = new THREE.Mesh(geometry, typeof color === 'string' ? mat(color) : color)
  object.position.set(x, y, z); object.castShadow = true; object.receiveShadow = true; parent.add(object)
  return object
}
function box(parent: THREE.Object3D, dimensions: number[], position: number[], color: string, radius = .06) {
  return mesh(parent, new RoundedBoxGeometry(dimensions[0]!, dimensions[1]!, dimensions[2]!, 2, radius), color, ...position as [number, number, number])
}
function ball(parent: THREE.Object3D, position: number[], scale: number[], color: string) {
  const object = mesh(parent, sphere, color, ...position as [number, number, number]); object.scale.set(...scale as [number, number, number]); return object
}
function rod(parent: THREE.Object3D, a: number[], b: number[], radius: number, color: string) {
  const from = new THREE.Vector3(...a as [number, number, number]), to = new THREE.Vector3(...b as [number, number, number])
  const delta = to.clone().sub(from)
  const object = mesh(parent, new THREE.CylinderGeometry(radius, radius, delta.length(), 12), color)
  object.position.copy(from).add(to).multiplyScalar(.5)
  object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize())
  return object
}
function torus(parent: THREE.Object3D, radius: number, tube: number, position: number[], color: string) {
  return mesh(parent, new THREE.TorusGeometry(radius, tube, 8, 48), color, ...position as [number, number, number])
}
export function nameBadge(name: string, self = false) {
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 128
  const context = canvas.getContext('2d')!
  context.font = '600 42px system-ui, sans-serif'
  const width = Math.min(470, context.measureText(name).width + 66)
  context.fillStyle = self ? '#2c775b' : '#fffffff2'
  context.beginPath(); context.roundRect((512 - width) / 2, 22, width, 80, 40); context.fill()
  context.fillStyle = self ? '#ffffff' : '#364e43'
  context.textAlign = 'center'; context.textBaseline = 'middle'; context.fillText(name, 256, 63, 430)
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace
  const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true }))
  badge.scale.set(2.4, .6, 1); badge.position.y = 1.8; badge.renderOrder = 10
  return badge
}
export function createPlaygroundCharacter(seed: number) {
  const root = new THREE.Group()
  const skins = ['#f2c8a5', '#dfac88', '#b9805f', '#f7dbc5', '#9d694d']
  const colors = ['#ed867c', '#58a9a0', '#e5bc5a', '#a194d0', '#659ec1', '#e8a878', '#90ad6e', '#d28eab']
  const skin = skins[Math.floor(seed / 48) % skins.length]!, color = colors[seed % colors.length]!
  const pants = ['#446b77', '#596b93', '#956c69', '#68856c'][Math.floor(seed / 40) % 4]!
  const hair = ['#53413a', '#88674a', '#353a3b', '#b18b5e'][Math.floor(seed / 200) % 4]!
  const style = Math.floor(seed / 8) % 6
  box(root, [.47, .43, .31], [0, .51, 0], color, .11)
  box(root, [.43, .17, .29], [0, .32, -.015], pants, .055)
  ball(root, [0, .74, 0], [.12, .10, .12], skin)
  ball(root, [0, 1.05, 0], [.39, .38, .345], skin)
  for (const side of [-1, 1]) {
    ball(root, [side * .38, 1.04, 0], [.075, .10, .055], skin)
    ball(root, [side * .135, 1.07, .319], [.044, .056, .025], '#303d3b')
    ball(root, [side * .135 - .008, 1.088, .342], [.012, .015, .006], '#ffffff')
    ball(root, [side * .24, .97, .273], [.058, .028, .013], '#e9a29a')
  }
  const smile = new THREE.CatmullRomCurve3([new THREE.Vector3(-.045, .963, .337), new THREE.Vector3(0, .944, .348), new THREE.Vector3(.045, .963, .337)])
  mesh(root, new THREE.TubeGeometry(smile, 12, .007, 6, false), '#876755')
  const cap = mesh(root, new THREE.SphereGeometry(.402, 24, 16, 0, Math.PI * 2, 0, 1.43), hair, 0, 1.05, -.018)
  cap.scale.z = .89
  for (let i = 0; i < 4; i++) ball(root, [-.24 + i * .15, 1.27 - i % 2 * .025, .255], [.10, .09, .055], hair)
  if (style === 2 || style === 5) {
    mesh(root, new THREE.CylinderGeometry(.24, .36, .18, 24), style === 2 ? color : pants, 0, 1.43, 0)
    mesh(root, new THREE.CylinderGeometry(.43, .43, .035, 32), style === 2 ? color : pants, 0, 1.35, 0)
  }
  if (style === 0) {
    box(root, [.28, .25, .035], [0, .51, .17], pants, .03)
    for (const side of [-1, 1]) box(root, [.045, .26, .03], [side * .13, .64, .17], pants, .01)
    box(root, [.13, .09, .03], [0, .54, .195], color, .015)
  } else if (style === 1) {
    for (const y of [.42, .51, .60]) box(root, [.455, .026, .035], [0, y, .154], '#f9eddc', .008)
  } else if (style === 3) {
    for (const side of [-1, 1]) {
      const collar = box(root, [.16, .12, .04], [side * .09, .665, .17], '#fff5e5', .025); collar.rotation.z = side * -.3
    }
    box(root, [.05, .15, .04], [0, .57, .185], '#597684', .015)
  } else if (style === 4) {
    mesh(root, new THREE.CylinderGeometry(.22, .32, .21, 24), color, 0, .37, 0)
    box(root, [.45, .035, .32], [0, .48, 0], '#f4e7d0', .01)
  } else {
    for (const y of [.43, .54, .65]) ball(root, [0, y, .17], [.018, .018, .012], '#f9ebcd')
    for (const x of [-.14, .14]) box(root, [.10, .075, .03], [x, .46, .17], '#ffffff', .015)
  }
  const arms: THREE.Group[] = [], legs: THREE.Group[] = []
  for (const side of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(side * .285, .65, 0); root.add(arm)
    box(arm, [.15, .20, .17], [0, -.07, 0], color, .055)
    ball(arm, [0, -.225, 0], [.078, .09, .075], skin)
    arm.rotation.z = side * .12; arms.push(arm)
    const leg = new THREE.Group(); leg.position.set(side * .125, .29, 0); root.add(leg)
    box(leg, [.15, .19, .17], [0, -.055, 0], pants, .045)
    box(leg, [.18, .115, .27], [0, -.19, .045], '#f6f0df', .045)
    box(leg, [.18, .028, .27], [0, -.24, .045], color, .01)
    legs.push(leg)
  }
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.34, 32), new THREE.MeshBasicMaterial({ color: '#466743', transparent: true, opacity: .12, depthWrite: false }))
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = .007; root.add(shadow)
  return {
    root,
    dispose() {
      root.traverse(object => { if (object instanceof THREE.Mesh && object.geometry !== sphere) object.geometry.dispose() })
    },
    animate(time: number, walking: number, sitting: boolean, bracing: boolean, jumpHeight = 0) {
      legs.forEach((leg, i) => { leg.rotation.x = sitting ? -Math.PI / 2 : jumpHeight > .04 ? -.32 : Math.sin(time * 9 + i * Math.PI) * walking * .62 })
      arms.forEach((arm, i) => { arm.rotation.x = sitting ? (bracing ? -1.35 : -.72) : jumpHeight > .04 ? -.65 : -Math.sin(time * 9 + i * Math.PI) * walking * .55 })
      shadow.visible = !sitting
      shadow.position.y = .007 - jumpHeight
      shadow.scale.setScalar(1 - Math.min(.3, jumpHeight * .25))
    },
  }
}

export function createPlaygroundMap() {
  const root = new THREE.Group()
  box(root, [23, .4, 18.8], [0, -.25, 0], '#c7d6b3', .18)
  box(root, [22.6, .12, 18.4], [0, -.035, 0], '#a8c6a0', .05)
  box(root, [3.7, .04, 17.9], [0, .015, 0], '#e7d8b6', .018)
  box(root, [21.7, .04, 2.9], [0, .018, -.10], '#e7d8b6', .018)
  for (const ride of RIDES) {
    const dimensions = ride.id === 'swing' ? [5.25, .09, 4.4] : ride.id === 'seesaw' ? [5.6, .09, 3.1] : ride.id === 'slide' ? [4.4, .09, 6.2] : [5.7, .09, 5.7]
    box(root, dimensions, [ride.x, .025, ride.z], ride.id === 'swing' ? '#d5cead' : ride.id === 'seesaw' ? '#c6c3ce' : ride.id === 'slide' ? '#d9c5ac' : '#b9cdca', .04)
  }
  // Fences, gateways, and a small border of soft, rounded trees.
  for (const side of [-1, 1]) {
    for (let z = -8.5; z <= 8.5; z += .58) box(root, [.09, .70, .10], [side * 11.05, .38, z], '#f5efd9', .04)
    for (const y of [.3, .6]) box(root, [.09, .08, 17.8], [side * 11.05, y, 0], '#f5efd9', .03)
    for (let x = -10.8; x <= 10.8; x += .58) {
      if (side === 1 && Math.abs(x) < 2.2) continue
      box(root, [.10, .70, .09], [x, .38, side * 8.8], '#f5efd9', .04)
    }
    for (const y of [.3, .6]) {
      box(root, [22.2, .08, .09], [0, y, -8.8], '#f5efd9', .03)
      for (const x of [-6.65, 6.65]) box(root, [8.9, .08, .09], [x, y, 8.8], '#f5efd9', .03)
    }
  }
  const trees = [[-9.5,-6.5],[-2.5,-7.2],[1.8,-7.3],[9.3,-6.6],[-9.5,1],[-9.5,7.3],[9.7,.1],[9.5,7.4]]
  trees.forEach(([x, z], index) => {
    mesh(root, new THREE.CylinderGeometry(.14, .20, 1.4, 10), '#9b8061', x, .7, z)
    ball(root, [x!, 2.0 + index % 2 * .2, z!], [.85, 1.05, .80], index % 3 ? '#75a780' : '#8bb17a')
    ball(root, [x! + .3, 2.35, z! - .15], [.6, .7, .6], '#91bb8c')
  })
  for (const x of [-2.7, 2.7]) {
    for (const z of [-6.7, 7.3]) {
      const bench = new THREE.Group(); bench.position.set(x, 0, z); root.add(bench)
      for (const y of [.48, .64, .80]) box(bench, [1.65, .10, .13], [0, y, -.23], '#c39a76', .035)
      for (const zz of [-.14, .03, .20]) box(bench, [1.65, .10, .13], [0, .43, zz], '#d0aa81', .035)
      for (const xx of [-.6, .6]) rod(bench, [xx, .1, .05], [xx, .85, -.27], .045, '#607b6f')
    }
  }
  // Inlaid stepping stones and flower beds make the open walking space legible.
  for (let i = 0; i < 10; i++) {
    const stone = mesh(root, new THREE.CylinderGeometry(.29, .32, .045, 12), '#f4e9ce', Math.sin(i * .8) * .32, .055, -7 + i * 1.55)
    stone.scale.z = .72
  }
  const flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(.065, 6, 4), mat('#f2ddb2'), 80)
  const transform = new THREE.Object3D()
  for (let i = 0; i < 80; i++) {
    transform.position.set((i % 2 ? -1 : 1) * (8.6 + Math.sin(i * 5.2) * .6), .1, -7.8 + (i % 20) * .8)
    transform.scale.set(1, .5, 1); transform.updateMatrix(); flowers.setMatrixAt(i, transform.matrix)
  }
  root.add(flowers)

  const swing = new THREE.Group(); swing.position.set(-6, 0, -3.7); root.add(swing)
  for (const x of [-1.85, 1.85]) for (const z of [-.95, .95]) {
    rod(swing, [x, .1, z], [x, 2.95, 0], .09, '#569c97')
    ball(swing, [x, .1, z], [.16, .09, .16], '#f1dbb4')
  }
  rod(swing, [-2.03, 2.95, 0], [2.03, 2.95, 0], .11, '#e7bf73')
  const swingPivots: THREE.Group[] = []
  for (const x of [-.88, .88]) {
    const pivot = new THREE.Group(); pivot.position.set(x, 2.9, 0); swing.add(pivot)
    for (const xx of [-.27, .27]) rod(pivot, [xx, 0, 0], [xx, -1.85, 0], .017, '#6f7e76')
    box(pivot, [.71, .12, .46], [0, -1.88, 0], '#e9a07d', .06)
    swingPivots.push(pivot)
  }

  const seesaw = new THREE.Group(); seesaw.position.set(5, 0, -3.8); root.add(seesaw)
  const support = mesh(seesaw, new THREE.ConeGeometry(.52, .7, 3), '#e7b676', 0, .39, 0); support.rotation.y = Math.PI / 2
  rod(seesaw, [0, .7, -.43], [0, .7, .43], .11, '#718c89')
  const beam = new THREE.Group(); beam.position.y = .7; seesaw.add(beam)
  box(beam, [4.5, .17, .36], [0, 0, 0], '#eaa08d', .07)
  for (const side of [-1, 1]) {
    box(beam, [.66, .13, .61], [side * 1.65, .12, 0], '#edd4aa', .06)
    rod(beam, [side * 1.25, .10, 0], [side * 1.25, .59, 0], .045, '#5f9291')
    rod(beam, [side * 1.25, .59, -.28], [side * 1.25, .59, .28], .055, '#5f9291')
  }

  const slide = new THREE.Group(); slide.position.set(-6, 0, 3.6); root.add(slide)
  for (const x of [-.67, .67]) for (const z of [-.9, -.2]) rod(slide, [x, .1, z], [x, 2.4, z], .065, '#7397a8')
  box(slide, [1.35, .14, 1.25], [0, 2.26, -.55], '#d5bd91', .05)
  for (const x of [-.64, .64]) {
    for (const z of [-1.1, -.3]) rod(slide, [x, 2.25, z], [x, 3.0, z], .045, '#e4bb70')
    rod(slide, [x, 3, -1.1], [x, 3, -.3], .05, '#e4bb70')
  }
  // A smooth curved chute with raised side walls.
  const points = Array.from({ length: 41 }, (_, index) => {
    const p = slideTrack(index / 40); return new THREE.Vector3(0, p.y, p.z)
  })
  const vertices: number[] = [], indices: number[] = []
  for (let i = 0; i <= 40; i++) {
    const p = points[i]!
    for (const x of [-.55, .55]) vertices.push(x, p.y, p.z)
    if (i < 40) { const n = i * 2; indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2) }
  }
  const surface = new THREE.BufferGeometry(); surface.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); surface.setIndex(indices); surface.computeVertexNormals()
  mesh(slide, surface, new THREE.MeshStandardMaterial({ color: '#ecc866', roughness: .35, side: THREE.DoubleSide }))
  for (const x of [-.56, .56]) {
    const rim = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(x, p.y + .14, p.z)))
    mesh(slide, new THREE.TubeGeometry(rim, 40, .07, 8, false), '#e8ac58')
  }
  for (let i = 0; i < 8; i++) {
    const t = i / 7
    rod(slide, [.62, .18 + t * 2.15, -2.02 + t * 1.17], [1.30, .18 + t * 2.15, -2.02 + t * 1.17], .05, '#edd8aa')
  }
  for (const x of [.61, 1.31]) rod(slide, [x, .08, -2.1], [x, 2.65, -.7], .055, '#7397a8')

  const carousel = new THREE.Group(); carousel.position.set(5, 0, 3.8); root.add(carousel)
  mesh(carousel, new THREE.CylinderGeometry(.42, .52, .22, 24), '#899c8c', 0, .11, 0)
  const spinner = new THREE.Group(); carousel.add(spinner)
  mesh(spinner, new THREE.CylinderGeometry(2.0, 2.02, .20, 64), '#72aaa7', 0, .24, 0)
  const rim = torus(spinner, 1.98, .07, [0, .34, 0], '#efc67c'); rim.rotation.x = Math.PI / 2
  for (let i = 0; i < 4; i++) {
    const angle = i * Math.PI / 2, sx = Math.sin(angle), sz = Math.cos(angle)
    const bench = box(spinner, [.72, .14, .43], [sx * 1.25, .51, sz * 1.25], i % 2 ? '#e8ae9a' : '#ead4a9', .05); bench.rotation.y = angle
    rod(spinner, [sx * .70, .3, sz * .70], [sx * .70, 1.05, sz * .70], .045, '#f3d39a')
    rod(spinner, [sx * .70 - Math.cos(angle) * .27, 1.05, sz * .70 + Math.sin(angle) * .27], [sx * .70 + Math.cos(angle) * .27, 1.05, sz * .70 - Math.sin(angle) * .27], .045, '#f3d39a')
  }
  rod(spinner, [0, .32, 0], [0, 1.08, 0], .065, '#efcf99')
  const handrail = torus(spinner, .7, .045, [0, 1.05, 0], '#f3d39a'); handrail.rotation.x = Math.PI / 2
  return { root, update(snapshot: PlaygroundSnapshot) {
    swingPivots.forEach((pivot, i) => { pivot.rotation.x = swingAngle(snapshot.time, i) })
    beam.rotation.z = seesawAngle(snapshot.time, snapshot.players)
    spinner.rotation.y = snapshot.spinnerAngle
  } }
}
