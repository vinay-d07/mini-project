import { useCallback, useEffect, useState } from 'react'
import { store } from './store/index.ts'
import type { Report } from './reports.ts'

/** All reports, kept fresh: live updates (Supabase), on window focus, and after local edits. */
export function useReports() {
  const [reports, setReports] = useState<Report[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      setReports(await store.list())
      setError(null)
    } catch (e) {
      console.error(e)
      setError("Reports couldn't be loaded. Check your connection.")
    }
  }, [])

  useEffect(() => {
    // Initial load; setState happens after the await, not synchronously.
    store.list().then(
      (r) => setReports(r),
      (e) => {
        console.error(e)
        setError("Reports couldn't be loaded. Check your connection.")
      },
    )
    const unsub = store.subscribe?.(() => void refresh())
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)
    window.addEventListener('reports-changed', onFocus)
    return () => {
      unsub?.()
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('reports-changed', onFocus)
    }
  }, [refresh])

  /** Swap one updated report in place (after upvote / mark fixed). */
  const replace = useCallback((r: Report) => {
    setReports((rs) => rs?.map((x) => (x.id === r.id ? r : x)) ?? null)
  }, [])

  return { reports, error, refresh, replace }
}

/** Tell every open view that reports changed (local mode has no live feed). */
export const announceReportsChanged = () => window.dispatchEvent(new Event('reports-changed'))
