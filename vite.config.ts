import { defineConfig, loadEnv } from 'vite'
import { isPublicKey } from './src/public-key.ts'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_SUPABASE_')
  const url = env.VITE_SUPABASE_URL?.trim()
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  if (url || key) {
    if (!url || !key || !isPublicKey(key)) {
      throw new Error('Set VITE_SUPABASE_URL and a public publishable/anon key. Never use a secret or service_role key.')
    }
    const parsed = new URL(url)
    if (!['https:', 'http:'].includes(parsed.protocol)) {
      throw new Error('VITE_SUPABASE_URL must be an HTTP(S) project URL.')
    }
  }
  // Works at both username.github.io/ and /repository-name/.
  return { base: './' }
})
