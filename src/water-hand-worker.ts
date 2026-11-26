import { HandLandmarker } from '@mediapipe/tasks-vision'
import { visionRuntime } from './vision-runtime.ts'
let detector: HandLandmarker | null = null
self.onmessage = async (event: MessageEvent) => {
  const data = event.data
  if (data.type === 'init') {
    try {
      const runtime = await visionRuntime(data.wasmRoot)
      const options = {
        baseOptions: { modelAssetPath: data.model, delegate: 'GPU' as 'GPU' | 'CPU' },
        runningMode: 'VIDEO' as const, numHands: 2,
        minHandDetectionConfidence: .5, minHandPresenceConfidence: .5, minTrackingConfidence: .5,
      }
      try { detector = await HandLandmarker.createFromOptions(runtime(), options) }
      catch { options.baseOptions.delegate = 'CPU'; detector = await HandLandmarker.createFromOptions(runtime(), options) }
      self.postMessage({ type: 'ready' })
    } catch (error) { self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) }) }
  } else if (data.type === 'frame') {
    const bitmap = data.bitmap as ImageBitmap
    try {
      if (!detector) throw new Error('Hand tracker is not ready')
      const result = detector.detectForVideo(bitmap, data.timestamp)
      self.postMessage({ type: 'result', landmarks: result.landmarks, timestamp: data.timestamp })
    } catch (error) { self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) }) }
    finally { bitmap.close() }
  }
}
