import { readFile, writeFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompress, gzip, constants } from 'node:zlib'
import { promisify } from 'node:util'
const br = promisify(brotliCompress), gz = promisify(gzip)
export async function precompress(directory) {
  let original = 0, brotli = 0, gzipBytes = 0, files = 0
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      const child = await precompress(path)
      original += child.original; brotli += child.brotli; gzipBytes += child.gzip; files += child.files
    } else if (/\.(html|js|css|svg|json|wasm|tflite|task|txt)$/.test(entry.name)) {
      const bytes = await readFile(path)
      if (bytes.length < 512) continue
      const [compressedBR, compressedGZ] = await Promise.all([
        br(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 7 } }), gz(bytes, { level: 9 }),
      ])
      if (compressedBR.length + 32 < bytes.length) await writeFile(path + '.br', compressedBR)
      if (compressedGZ.length + 32 < bytes.length) await writeFile(path + '.gz', compressedGZ)
      original += bytes.length; brotli += Math.min(bytes.length, compressedBR.length); gzipBytes += Math.min(bytes.length, compressedGZ.length); files++
    }
  }
  return { files, original, brotli, gzip: gzipBytes }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  console.log('Precompressed HTTP assets:', await precompress(fileURLToPath(new URL('../dist', import.meta.url))))
}
