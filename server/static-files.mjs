import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.task': 'application/octet-stream', '.tflite': 'application/octet-stream' }
export function acceptedEncodings(header = '') {
  if (!header.trim()) return [{ name: 'identity', quality: 1 }]
  const entries = new Map(header.toLowerCase().split(',').map(part => {
    const [name, ...parameters] = part.trim().split(';')
    const quality = parameters.find(p => p.trim().startsWith('q='))
    const value = quality ? Number(quality.trim().slice(2)) : 1
    return [name, Number.isFinite(value) && value >= 0 && value <= 1 ? value : 0]
  }))
  return ['br', 'gzip', 'identity'].map(name => ({ name, quality: entries.get(name) ?? (name === 'identity' ? entries.get('*') === 0 ? 0 : .001 : entries.get('*') ?? 0) }))
    .filter(entry => entry.quality > 0).sort((a, b) => b.quality - a.quality)
}
export function createStaticHandler(directory) {
  const root = resolve(directory)
  return async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') { response.writeHead(405, { Allow: 'GET, HEAD' }).end(); return }
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
      const file = resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`)
      if (!file.startsWith(root + sep)) { response.writeHead(403).end(); return }
      const info = await stat(file)
      if (!info.isFile() || /\.(br|gz)$/.test(file)) { response.writeHead(404).end(); return }
      response.setHeader('Vary', 'Accept-Encoding')
      response.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream')
      response.setHeader('Cache-Control', /^\/assets\/[^/]+-[\w-]{8,}\.[^/]+$/.test(pathname) ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate')
      const etag = `W/"${info.size.toString(16)}-${Math.trunc(info.mtimeMs).toString(16)}"`
      response.setHeader('ETag', etag); response.setHeader('Last-Modified', info.mtime.toUTCString())
      let selected = null
      for (const { name } of acceptedEncodings(request.headers['accept-encoding'])) {
        if (name === 'identity') { selected = { path: file, size: info.size }; break }
        try {
          const path = file + (name === 'br' ? '.br' : '.gz'), encoded = await stat(path)
          if (encoded.isFile() && encoded.mtimeMs >= info.mtimeMs) { selected = { path, size: encoded.size }; response.setHeader('Content-Encoding', name); break }
        } catch { /* An uncompressed build remains fully usable. */ }
      }
      if (!selected) { response.writeHead(406).end(); return }
      const validators = request.headers['if-none-match']
      if (validators ? validators.split(',').some(value => value.trim().replace(/^W\//, '') === etag.slice(2) || value.trim() === '*') : Date.parse(request.headers['if-modified-since'] ?? '') >= Math.floor(info.mtimeMs / 1000) * 1000) {
        response.writeHead(304).end(); return
      }
      response.setHeader('Content-Length', selected.size)
      if (request.method === 'HEAD') { response.writeHead(200).end(); return }
      await pipeline(createReadStream(selected.path), response)
    } catch (error) {
      if (response.headersSent) { response.destroy(); return }
      response.writeHead(error instanceof URIError ? 400 : error.code === 'ENOENT' || error.code === 'ENOTDIR' ? 404 : 500).end('Not found')
    }
  }
}
