import { HandLandmarker, FaceLandmarker, ImageSegmenter } from '@mediapipe/tasks-vision'
import { visionRuntime } from './vision-runtime.ts'
import { foregroundMotion, measurePigeonHead, RaisedHandMotion, type PigeonHead } from './pigeon-attack.ts'

let hands: HandLandmarker, face: FaceLandmarker, person: ImageSegmenter
const handMotion = new RaisedHandMotion()
const sample = new OffscreenCanvas(96, 54)
const context = sample.getContext('2d', { willReadFrequently: true })!
let previousPixels: Uint8ClampedArray | null = null, previousMask: Uint8Array | null = null
let previousHead: PigeonHead | null = null, previousTimestamp = 0
self.onmessage = async (event: MessageEvent) => {
  const data = event.data
  if (data.type === 'init') {
    try {
      const runtime = await visionRuntime(data.root + '/wasm')
      async function create<T>(factory: (delegate: 'GPU' | 'CPU') => Promise<T>) {
        try { return await factory('GPU') } catch { return await factory('CPU') }
      }
      self.postMessage({ type: 'progress', message: 'Preparing your camera cutout.' })
      person = await create(delegate => ImageSegmenter.createFromOptions(runtime(), {
        baseOptions: { modelAssetPath: data.root + '/selfie_segmenter_landscape.tflite', delegate },
        runningMode: 'VIDEO', outputCategoryMask: false, outputConfidenceMasks: true,
      }))
      self.postMessage({ type: 'progress', message: 'Preparing head and hand tracking.' })
      face = await create(delegate => FaceLandmarker.createFromOptions(runtime(), {
        baseOptions: { modelAssetPath: data.root + '/face_landmarker.task', delegate }, runningMode: 'VIDEO', numFaces: 1,
      }))
      hands = await create(delegate => HandLandmarker.createFromOptions(runtime(), {
        baseOptions: { modelAssetPath: data.root + '/hand_landmarker.task', delegate }, runningMode: 'VIDEO', numHands: 2,
      }))
      self.postMessage({ type: 'ready' })
    } catch (error) { self.postMessage({ type: 'error', message: String(error) }) }
  } else if (data.type === 'frame') {
    const bitmap = data.bitmap as ImageBitmap
    try {
      const timestamp = data.timestamp as number
      const head = measurePigeonHead(face.detectForVideo(bitmap, timestamp).faceLandmarks[0])
      const motionHead = head ? { ...head } : null
      const wave = handMotion.update(hands.detectForVideo(bitmap, timestamp).landmarks, head, timestamp)
      let mask = new Uint8Array(0), maskWidth = 0, maskHeight = 0
      person.segmentForVideo(bitmap, timestamp, result => {
        // The bundled Selfie Segmenter has one foreground channel (label: selfie).
        const masks = result.confidenceMasks
        const confidence = masks?.length === 1 ? masks[0] : masks?.[1]
        if (!confidence) throw new Error('Person confidence mask is unavailable')
        const values = confidence.getAsFloat32Array()
        maskWidth = confidence.width; maskHeight = confidence.height
        mask = new Uint8Array(maskWidth * maskHeight)
        for (let i = 0; i < mask.length; i++) mask[i] = Math.round(values[i]! * 255)
      })
      const smallMask = new Uint8Array(96 * 54)
      let foreground = 0
      for (let y = 0; y < 54; y++) for (let x = 0; x < 96; x++) {
        const value = mask[Math.min(maskHeight - 1, Math.floor(y * maskHeight / 54)) * maskWidth + Math.min(maskWidth - 1, Math.floor(x * maskWidth / 96))] ?? 0
        smallMask[y * 96 + x] = value; if (value > 160) foreground++
      }
      context.drawImage(bitmap, 0, 0, 96, 54)
      const pixels = context.getImageData(0, 0, 96, 54).data
      const dt = (timestamp - previousTimestamp) / 1000
      const continuous = dt > 0 && dt < .4
      const motion = continuous ? foregroundMotion(pixels, previousPixels, smallMask, previousMask) : 0
      // Use the segmentation crown, including hair or a hat, rather than the forehead landmark.
      if (head && maskWidth) {
        const x0 = Math.max(0, Math.floor((head.x - head.width * .22) * maskWidth)), x1 = Math.min(maskWidth - 1, Math.ceil((head.x + head.width * .22) * maskWidth))
        const y0 = Math.max(0, Math.floor((head.y - head.height * .6) * maskHeight)), y1 = Math.min(maskHeight - 1, Math.ceil((head.y + head.height * .3) * maskHeight))
        outer: for (let y = y0; y <= y1; y++) {
          let solid = 0
          for (let x = x0; x <= x1; x++) if (mask[y * maskWidth + x]! > 200) solid++
          if (solid > (x1 - x0 + 1) * .55) { head.y = y / maskHeight; break outer }
        }
      }
      // Measure face motion before the low-resolution mask quantizes the crown position.
      const headSpeed = continuous && motionHead && previousHead ? Math.hypot(motionHead.x - previousHead.x, motionHead.y - previousHead.y) / dt : 0
      previousPixels = pixels; previousMask = smallMask; previousHead = motionHead; previousTimestamp = timestamp
      ;(self as unknown as { postMessage(data: unknown, transfer: Transferable[]): void }).postMessage({
        type: 'result', bitmap, mask, maskWidth, maskHeight, head,
        present: !!head && foreground > 70, moving: motion > .045 || headSpeed > .075, wave,
      }, [bitmap, mask.buffer])
    } catch (error) { bitmap.close(); self.postMessage({ type: 'error', message: String(error) }) }
  }
}
