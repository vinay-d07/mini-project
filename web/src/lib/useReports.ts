// One shared, cached copy of all reports for every page.
//  - Pages switch instantly: the list is fetched once, not per page.
//  - Supabase mode keeps a snapshot in localStorage, so the map shows pins from the
//    last visit at once while fresh data loads in the background (stale-while-revalidate).
//  - Kept fresh by live updates (Supabase), window focus and local edits.
import { useCallback, useSyncExternalStore } from 'react'
import { store } from './store/index.ts'
import type { Report } from './reports.ts'

interface State {
  reports: Report[] | null
  error: string | null
}

const SNAPSHOT_KEY = 'reports-snapshot-v2'
// Local-mode photo URLs are blob: URLs that die with the page, so only Supabase data is snapshotted.
const canSnapshot = store.kind === 'supabase'

function readSnapshot(): Report[] | null {
  if (!canSnapshot) return null
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY)
    return raw ? (JSON.parse(raw) as Report[]) : null
  } catch {
    return null
  }
}

function writeSnapshot(reports: Report[]) {
  if (!canSnapshot) return
  const save = () => {
    try {
      localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(reports))
    } catch {
      /* storage full: the snapshot is only a speed-up */
    }
  }
  if ('requestIdleCallback' in window) requestIdleCallback(save)
  else setTimeout(save, 0)
}

let state: State = { reports: readSnapshot(), error: null }
let fetchedAt = 0
let inflight: Promise<void> | null = null
const listeners = new Set<() => void>()

function set(next: Partial<State>) {
  state = { ...state, ...next }
  listeners.forEach((l) => l())
}

export function refreshReports(): Promise<void> {
  inflight ??= store
    .list()
    .then(
      (reports) => {
        fetchedAt = Date.now()
        set({ reports, error: null })
        writeSnapshot(reports)
      },
      (e) => {
        console.error(e)
        // PGRST205 = the table doesn't exist: the SQL migrations haven't been run in Supabase yet.
        const missingTables = (e as { code?: string })?.code === 'PGRST205'
        set({
          error: missingTables
            ? 'The database isn’t set up yet. Run supabase/migrations/001_potholes.sql and 002_repair_desk.sql in the Supabase SQL Editor.'
            : "Reports couldn't be loaded. Check your connection.",
        })
      },
    )
    .finally(() => {
      inflight = null
    })
  return inflight
}

// Start fetching as soon as this module loads, in parallel with React rendering.
void refreshReports()

let teardown: (() => void) | null = null
function subscribe(listener: () => void) {
  listeners.add(listener)
  if (!teardown) {
    const unsub = store.subscribe?.(() => void refreshReports())
    // Refetch on focus, but not more than every 15 s.
    const onFocus = () => Date.now() - fetchedAt > 15_000 && void refreshReports()
    const onChanged = () => void refreshReports()
    window.addEventListener('focus', onFocus)
    window.addEventListener('reports-changed', onChanged)
    teardown = () => {
      unsub?.()
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('reports-changed', onChanged)
    }
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      teardown?.()
      teardown = null
    }
  }
}

const getState = () => state

/** All reports (newest first). `reports` is null until the first load. */
export function useReports() {
  const { reports, error } = useSyncExternalStore(subscribe, getState)

  /** Swap one updated report in place (after upvote / mark fixed / repair update). */
  const replace = useCallback((r: Report) => {
    set({ reports: state.reports?.map((x) => (x.id === r.id ? r : x)) ?? null })
    if (state.reports) writeSnapshot(state.reports)
  }, [])

  return { reports, error, refresh: refreshReports, replace }
}

/** Tell every open view that reports changed (local mode has no live feed). */
export const announceReportsChanged = () => window.dispatchEvent(new Event('reports-changed'))
