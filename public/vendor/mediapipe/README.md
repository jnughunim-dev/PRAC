# MediaPipe Hand Landmarker — WaterTouch

WaterTouch serves every inference asset from this project. Camera frames are sent only to an in-browser worker; there is no camera-frame upload or remote inference service.

- SDK: `@mediapipe/tasks-vision` **1.2.3**, pinned in `package.json` / `package-lock.json`.
- ES module WASM loader and binary: copied from that package's `wasm/vision_wasm_module_internal.*` files. The worker uses `FilesetResolver.forVisionTasks(wasmRoot, true)` because it is a module worker.
- Model: Hand Landmarker float16, version **1**.
- Original model: https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
- Official documentation: https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker
- SDK and model license: Apache 2.0; included in `LICENSE`.

When updating the SDK, also replace its two matching WASM files. Keep model versions explicit and validate both hands before release.

## Snow models

- Face Landmarker float16 **v1**: https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
- Selfie Segmenter Landscape float16 **v1**: https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter_landscape/float16/1/selfie_segmenter_landscape.tflite
- The same SDK 1.2.3 and module WASM are used. Each task restores the cached module factory before construction; GPU initialization can retry with the CPU delegate.
- Segmentation categories: 0 = background, 1 = person. Official docs: https://developers.google.com/edge/mediapipe/solutions/vision/image_segmenter
- Face landmark documentation: https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker

All inference stays inside a browser worker. No captured images, masks or landmarks are uploaded to a server.
