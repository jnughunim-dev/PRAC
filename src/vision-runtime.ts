import { FilesetResolver } from '@mediapipe/tasks-vision'

/** Restore the cached module factory before creating another task or retrying a delegate. */
export async function visionRuntime(wasmRoot: string) {
  const files = await FilesetResolver.forVisionTasks(wasmRoot, true)
  const module = await import(/* @vite-ignore */ files.wasmLoaderPath)
  return () => {
    ;(globalThis as unknown as { ModuleFactory: unknown }).ModuleFactory = module.default
    return files
  }
}
