import { readFile, writeFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync, inflateSync, constants } from 'node:zlib'

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value
  for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ crc >>> 1 : crc >>> 1
  return crc >>> 0
})
function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ crc >>> 8
  return (crc ^ 0xffffffff) >>> 0
}
export function optimizePNG(bytes) {
  if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw new Error('Invalid PNG')
  const chunks = [], compressed = []
  for (let offset = 8; offset < bytes.length;) {
    const length = bytes.readUInt32BE(offset), end = offset + 12 + length
    if (end > bytes.length) throw new Error('Truncated PNG')
    const type = bytes.toString('ascii', offset + 4, offset + 8), chunk = bytes.subarray(offset, end)
    if (type === 'acTL') return bytes // Preserve animated PNGs without rewriting frame data.
    chunks.push({ type, chunk })
    if (type === 'IDAT') compressed.push(bytes.subarray(offset + 8, end - 4))
    offset = end
  }
  const original = Buffer.concat(compressed), raw = inflateSync(original)
  const variants = [original, deflateSync(raw, { level: 9 }), deflateSync(raw, { level: 9, strategy: constants.Z_FILTERED })]
  const best = variants.reduce((a, b) => a.length <= b.length ? a : b)
  if (!inflateSync(best).equals(raw)) throw new Error('PNG lossless verification failed')
  const idat = Buffer.alloc(best.length + 12)
  idat.writeUInt32BE(best.length, 0); idat.write('IDAT', 4); best.copy(idat, 8)
  idat.writeUInt32BE(crc32(idat.subarray(4, -4)), idat.length - 4)
  let written = false
  const result = Buffer.concat([bytes.subarray(0, 8), ...chunks.flatMap(({ type, chunk }) => {
    if (type !== 'IDAT') return [chunk]
    if (written) return []
    written = true; return [idat]
  })])
  return result.length < bytes.length ? result : bytes
}
export async function optimizeDirectory(directory) {
  let before = 0, after = 0, changed = 0
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      const result = await optimizeDirectory(path); before += result.before; after += result.after; changed += result.changed
    } else if (entry.name.endsWith('.png')) {
      const original = await readFile(path), optimized = optimizePNG(original)
      before += original.length; after += optimized.length
      if (optimized !== original) { await writeFile(path, optimized); changed++ }
    }
  }
  return { before, after, changed }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  console.log('Lossless PNG:', await optimizeDirectory(fileURLToPath(new URL('../src/assets', import.meta.url))))
}
