export function isPublicKey(value: string): boolean {
  if (value.startsWith('sb_publishable_')) return true
  // Older projects use a JWT anon key. Never accept a service_role key.
  try {
    return JSON.parse(atob(value.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon'
  } catch {
    return false
  }
}
