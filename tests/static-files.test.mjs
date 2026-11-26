import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer, request } from 'node:http'
import { mkdtemp, mkdir, writeFile, rm, readFile, utimes } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { createStaticHandler } from '../server/static-files.mjs'
import { precompress } from '../scripts/precompress.mjs'

test('precompressed static delivery negotiates encoding, preserves bytes and handles caches and errors', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'pigeon-http-test-'))
  const bytes = Buffer.from('const unchanged = "Pigeon Attack";\n'.repeat(400))
  await mkdir(join(directory, 'assets'))
  await writeFile(join(directory, 'index.html'), bytes)
  await writeFile(join(directory, 'assets/model-12345678.wasm'), bytes)
  const stats = await precompress(directory)
  assert.equal(stats.files, 2); assert.ok(stats.brotli < stats.original / 2)
  const server = createServer(createStaticHandler(directory))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await rm(directory, { recursive: true, force: true }) })
  const get = (path = '/', headers = {}, method = 'GET') => new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port: server.address().port, path, headers, method }, res => {
      const chunks = []; res.on('data', chunk => chunks.push(chunk)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
    }); req.on('error', reject); req.end()
  })
  const raw = await get(); assert.equal(raw.status, 200); assert.deepEqual(raw.body, bytes)
  for (const [encoding, decode] of [['br', brotliDecompressSync], ['gzip', gunzipSync]]) {
    const result = await get('/', { 'Accept-Encoding': encoding })
    assert.equal(result.headers['content-encoding'], encoding)
    assert.deepEqual(decode(result.body), bytes)
    assert.equal(Number(result.headers['content-length']), result.body.length)
    assert.equal(result.headers.vary, 'Accept-Encoding')
    const head = await get('/', { 'Accept-Encoding': encoding }, 'HEAD')
    assert.equal(head.status, 200); assert.equal(head.body.length, 0)
    assert.equal(head.headers['content-length'], result.headers['content-length'])
  }
  assert.equal((await get('/', { 'Accept-Encoding': 'gzip;q=0.9, br;q=0.1' })).headers['content-encoding'], 'gzip')
  assert.equal((await get('/', { 'Accept-Encoding': 'br;q=0, gzip;q=0' })).headers['content-encoding'], undefined)
  assert.equal((await get('/', { 'Accept-Encoding': '*;q=0' })).status, 406)
  assert.equal((await get('/', { 'Accept-Encoding': '*;q=0', 'If-None-Match': raw.headers.etag })).status, 406)
  assert.equal((await get('/', { 'If-None-Match': raw.headers.etag })).status, 304)
  assert.equal((await get('/', { 'If-None-Match': raw.headers.etag.slice(2) })).status, 304)
  assert.equal((await get('/', { 'If-Modified-Since': raw.headers['last-modified'] })).status, 304)
  assert.equal((await get('/', { 'If-None-Match': '"different"', 'If-Modified-Since': raw.headers['last-modified'] })).status, 200)
  const wasm = await get('/assets/model-12345678.wasm', { 'Accept-Encoding': 'br' })
  assert.equal(wasm.headers['content-type'], 'application/wasm'); assert.match(wasm.headers['cache-control'], /immutable/)
  assert.match(raw.headers['cache-control'], /must-revalidate/)
  assert.equal((await get('/missing')).status, 404)
  assert.equal((await get('/%ZZ')).status, 400)
  assert.equal((await get('/..%2Fprivate')).status, 403)
  assert.equal((await get('/index.html.br')).status, 404)
  assert.equal((await get('/', {}, 'POST')).status, 405)
  const stale = new Date(Date.now() - 60000)
  await utimes(join(directory, 'index.html.br'), stale, stale)
  const fallback = await get('/', { 'Accept-Encoding': 'br' })
  assert.equal(fallback.headers['content-encoding'], undefined); assert.deepEqual(fallback.body, bytes)
  assert.deepEqual(await readFile(join(directory, 'index.html')), bytes)
})
