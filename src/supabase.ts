import { createClient } from '@supabase/supabase-js'
import { isPublicKey } from './public-key'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

export const supabase = url && /^https?:\/\//.test(url) && key && isPublicKey(key)
  ? createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
  : null
