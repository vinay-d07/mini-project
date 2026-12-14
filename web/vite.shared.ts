import { loadEnv } from 'vite'

/**
 * Loads the VITE_ variables from web/.env*. Every VITE_ variable is copied into the public
 * JavaScript, so this refuses to build with a Supabase secret key (it bypasses all row-level security).
 */
export function loadSafeEnv(mode: string, dir: string) {
  const env = loadEnv(mode, dir, 'VITE_')
  const leaked = Object.entries(env).filter(([, v]) => /^sb_secret_|service_role/.test(v)).map(([k]) => k)
  if (leaked.length) {
    throw new Error(
      `${leaked.join(', ')} holds a Supabase SECRET key. Use the publishable key (sb_publishable_…) ` +
        'and roll the secret key in Supabase → Project Settings → API Keys.',
    )
  }
  return env
}
