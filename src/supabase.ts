import { createClient } from '@supabase/supabase-js'
import { isPublicKey } from './public-key'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

export const supabase = url && /^https?:\/\//.test(url) && key && isPublicKey(key)
  ? createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      // Storage uploads have no per-upload AbortSignal option in this SDK.
      // Bound fetches so an interrupted connection cannot leave the form busy forever.
      global: {
        fetch: (input, init) => fetch(input, {
          ...init,
          signal: init?.signal
            ? AbortSignal.any([init.signal, AbortSignal.timeout(60_000)])
            : AbortSignal.timeout(60_000),
        }),
      },
    })
  : null
