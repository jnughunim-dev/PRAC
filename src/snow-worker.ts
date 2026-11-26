import { HandLandmarker, FaceLandmarker, ImageSegmenter } from '@mediapipe/tasks-vision'
import { visionRuntime } from './vision-runtime.ts'
import { measureMouth } from './snow-simulation.ts'
let hands: HandLandmarker, face: FaceLandmarker, person: ImageSegmenter
let frameNumber = 0
self.onmessage = async (event: MessageEvent) => {
  const data = event.data
  if (data.type === 'init') {
    try {
      const runtime = await visionRuntime(data.wasmRoot)
      async function create<T>(factory: (gpu: boolean) => Promise<T>): Promise<T> {
        try { return await factory(true) } catch { return await factory(false) }
      }
      self.postMessage({ type: 'progress', message: '양손의 검지를 준비하고 있어요.' })
      hands = await create(gpu => HandLandmarker.createFromOptions(runtime(), {
        baseOptions: { modelAssetPath: data.root + '/hand_landmarker.task', delegate: gpu ? 'GPU' : 'CPU' }, runningMode: 'VIDEO', numHands: 2,
      }))
      self.postMessage({ type: 'progress', message: '사람의 실루엣을 준비하고 있어요.' })
      person = await create(gpu => ImageSegmenter.createFromOptions(runtime(), {
        baseOptions: { modelAssetPath: data.root + '/selfie_segmenter_landscape.tflite', delegate: gpu ? 'GPU' : 'CPU' },
        runningMode: 'VIDEO', outputCategoryMask: true, outputConfidenceMasks: false,
      }))
      self.postMessage({ type: 'progress', message: '입김을 알아볼 준비를 하고 있어요.' })
      face = await create(gpu => FaceLandmarker.createFromOptions(runtime(), {
        baseOptions: { modelAssetPath: data.root + '/face_landmarker.task', delegate: gpu ? 'GPU' : 'CPU' }, runningMode: 'VIDEO', numFaces: 1,
      }))
      self.postMessage({ type: 'ready' })
    } catch (error) { self.postMessage({ type: 'error', message: String(error) }) }
  } else if (data.type === 'frame') {
    const bitmap = data.bitmap as ImageBitmap
    try {
      const timestamp = data.timestamp, landmarks = hands.detectForVideo(bitmap, timestamp).landmarks
      let mask: Uint8Array | undefined, maskWidth = 0, maskHeight = 0
      // Segmentation and mouth detection alternate to avoid three heavy passes on each camera frame.
      let mouth: { x: number; y: number; width: number; open: number } | null | undefined
      if (frameNumber++ % 2 === 0) {
        person.segmentForVideo(bitmap, timestamp, result => {
          const source = result.categoryMask
          if (!source) return
          const values = source.getAsUint8Array()
          maskWidth = 256; maskHeight = Math.max(64, Math.round(256 * bitmap.height / bitmap.width))
          mask = new Uint8Array(maskWidth * maskHeight)
          for (let y = 0; y < maskHeight; y++) for (let x = 0; x < maskWidth; x++) {
            mask[y * maskWidth + x] = values[Math.min(source.height - 1, Math.floor(y * source.height / maskHeight)) * source.width + Math.min(source.width - 1, Math.floor(x * source.width / maskWidth))] === 1 ? 1 : 0
          }
        })
      } else {
        const points = face.detectForVideo(bitmap, timestamp).faceLandmarks[0]
        mouth = measureMouth(points, bitmap.width, bitmap.height)
      }
      const result = { type: 'result', landmarks, mouth, mask, maskWidth, maskHeight, timestamp }
      ;(self as unknown as { postMessage(data: unknown, transfer: Transferable[]): void }).postMessage(result, mask ? [mask.buffer] : [])
    } catch (error) { self.postMessage({ type: 'error', message: String(error) }) }
    finally { bitmap.close() }
  }
}
