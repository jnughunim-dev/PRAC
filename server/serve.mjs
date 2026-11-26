import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { createStaticHandler } from './static-files.mjs'
import { attachPlayground, playgroundInfo, networkUrls } from './playground-room.mjs'
const root = fileURLToPath(new URL('../dist/', import.meta.url))
const serveStatic = createStaticHandler(root)
const server = createServer(async (request, response) => {
  if (playgroundInfo(request, response)) return
  await serveStatic(request, response)
})
const room = attachPlayground(server)
const port = Number(process.env.PORT) || 4173
server.listen(port, '0.0.0.0', () => {
  console.log(`놀이터: http://localhost:${port}/?view=playground`)
  for (const url of networkUrls(port)) console.log(`같은 Wi-Fi에서 접속: ${url}`)
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { room.close(); server.close(() => process.exit()) })
