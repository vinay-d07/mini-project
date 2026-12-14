import type { ReportStore } from '../reports.ts'
import { localStore } from './local.ts'
import { createSupabaseStore } from './supabase.ts'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
// Publishable key (sb_publishable_…). Supabase is retiring the legacy anon key.
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

// A secret key bypasses all row-level security and must never ship in a web page.
const isSecret = !!key && key.startsWith('sb_secret_')
if (isSecret) {
  console.error(
    'VITE_SUPABASE_PUBLISHABLE_KEY holds a SECRET key (sb_secret_…). Using demo mode instead. ' +
      'Put the publishable key (sb_publishable_…) in .env.local, and roll the secret key in Supabase.',
  )
}

/** Supabase when configured with a publishable key, otherwise this browser's local storage. */
export const store: ReportStore = url && key && !isSecret ? createSupabaseStore(url, key) : localStore
