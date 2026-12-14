import type { ReportStore } from '../reports.ts'
import { localStore } from './local.ts'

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

/**
 * The Supabase client library is large (~half of the app's JavaScript), so it is loaded
 * as a separate file, in parallel with the page, and never at all in demo mode.
 * This wrapper forwards each call once the library has arrived.
 */
function lazySupabaseStore(url: string, key: string): ReportStore {
  const real = import('./supabase.ts').then((m) => m.createSupabaseStore(url, key))
  const call =
    <K extends keyof ReportStore>(name: K) =>
    async (...args: unknown[]) => {
      const s = await real
      return (s[name] as (...a: unknown[]) => unknown)(...args)
    }
  return {
    kind: 'supabase',
    list: call('list') as ReportStore['list'],
    create: call('create') as ReportStore['create'],
    upvote: call('upvote') as ReportStore['upvote'],
    markFixed: call('markFixed') as ReportStore['markFixed'],
    reopen: call('reopen') as ReportStore['reopen'],
    updates: call('updates') as ReportStore['updates'],
    getOfficial: call('getOfficial') as ReportStore['getOfficial'],
    signIn: call('signIn') as ReportStore['signIn'],
    signUp: call('signUp') as ReportStore['signUp'],
    signOut: call('signOut') as ReportStore['signOut'],
    submitUpdate: call('submitUpdate') as ReportStore['submitUpdate'],
    subscribe(onChange) {
      let unsub: (() => void) | undefined
      let cancelled = false
      void real.then((s) => {
        if (!cancelled) unsub = s.subscribe?.(onChange)
      })
      return () => {
        cancelled = true
        unsub?.()
      }
    },
  }
}

/** Supabase when configured with a publishable key, otherwise this browser's local storage. */
export const store: ReportStore = url && key && !isSecret ? lazySupabaseStore(url, key) : localStore
