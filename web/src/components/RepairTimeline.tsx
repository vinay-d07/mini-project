// Public repair history of one pothole: reported → work started → repaired (with after photo).
import { useEffect, useState } from 'react'
import { store } from '../lib/store/index.ts'
import type { Report, WorkAction, WorkUpdate } from '../lib/reports.ts'

export const ACTION_LABEL: Record<WorkAction, string> = {
  in_progress: 'Repair work started',
  fixed: 'Repaired',
  rejected: 'Report rejected',
  reopened: 'Reopened',
  note: 'Note added',
}

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
export const formatInr = (n: number) => inr.format(n)

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })

/** Repair history for a report, refetched whenever the report changes. */
export function useUpdates(r: Report | undefined) {
  const [updates, setUpdates] = useState<WorkUpdate[] | null>(null)
  const [error, setError] = useState(false)
  const id = r?.id
  const version = r?.updatedAt
  useEffect(() => {
    if (!id) return
    let cancelled = false
    store.updates(id).then(
      (u) => {
        if (!cancelled) {
          setUpdates(u)
          setError(false)
        }
      },
      () => !cancelled && setError(true),
    )
    return () => {
      cancelled = true
    }
  }, [id, version])
  return { updates, error }
}

export default function RepairTimeline({ r, updates, error }: { r: Report; updates: WorkUpdate[] | null; error: boolean }) {
  return (
    <ol className="timeline">
      <li className="tl-item tl-reported">
        <span className="tl-dot" aria-hidden />
        <div className="tl-body">
          <p className="tl-title">Reported by a citizen</p>
          <p className="tl-meta">
            <time dateTime={r.createdAt}>{fmtDate(r.createdAt)}</time>
            {r.upvotes > 1 && ` · confirmed by ${r.upvotes - 1} more ${r.upvotes === 2 ? 'person' : 'people'}`}
          </p>
        </div>
      </li>
      {updates === null && !error && (
        <li className="tl-item tl-loading">
          <span className="tl-dot" aria-hidden />
          <div className="tl-body">
            <div className="skeleton skeleton-line" />
          </div>
        </li>
      )}
      {error && (
        <li className="tl-item">
          <span className="tl-dot" aria-hidden />
          <p className="tl-body error-text">The repair history couldn't be loaded.</p>
        </li>
      )}
      {updates?.map((u) => (
        <li key={u.id} className={`tl-item tl-${u.action}`}>
          <span className="tl-dot" aria-hidden />
          <div className="tl-body">
            <p className="tl-title">
              {ACTION_LABEL[u.action]}
              {u.byOfficial && <span className="tag tag-official">Official</span>}
            </p>
            <p className="tl-meta">
              <time dateTime={u.createdAt}>{fmtDate(u.createdAt)}</time>
              {u.officer && ` · ${u.officer}`}
              {u.department && `, ${u.department}`}
            </p>
            {u.note && <p className="tl-note">{u.note}</p>}
            {u.costInr !== null && <p className="tl-meta">Cost: {formatInr(u.costInr)}</p>}
            {u.photoUrl && (
              <a className="tl-photo" href={u.photoUrl} target="_blank" rel="noreferrer">
                <img src={u.photoUrl} alt={`Photo after: ${ACTION_LABEL[u.action].toLowerCase()}`} loading="lazy" />
              </a>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}
