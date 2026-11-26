import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { attachPlayground, playgroundInfo } from './server/playground-room.mjs'

export default defineConfig(({ command, isPreview }) => ({
  // Local servers use /; the Pages workflow supplies the repository's base path.
  base: process.env.PAGES_BASE_PATH || '/',
  server: {
    host: '0.0.0.0',
    https: command === 'serve' && !isPreview ? {
      cert: readFileSync(fileURLToPath(new URL('./.certs/dev-cert.pem', import.meta.url))),
      key: readFileSync(fileURLToPath(new URL('./.certs/dev-key.pem', import.meta.url))),
    } : undefined,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem,key}', '**/.git/**', '**/.certs/**', '**/.local-tools/**'] },
  },
  preview: { host: '0.0.0.0' },
  plugins: [{
    name: 'local-playground-multiplayer',
    configureServer(server) {
      if (server.httpServer) attachPlayground(server.httpServer)
      server.middlewares.use(playgroundInfo)
    },
    configurePreviewServer(server) {
      attachPlayground(server.httpServer)
      server.middlewares.use(playgroundInfo)
    },
  }],
}))
