// Repair desk: KPIs, work queue, map, ward hotspots, and the update panel.
// Pattern 4 — Dashboard (KPIs) + Pattern 1 — List (work queue) + slide-over for one update.
// Services:
//   1. Work queue ranked by an explainable priority score (severity, confirmations, days waiting)
//   2. Log work on a pothole: start repair, mark repaired (with "after" photo and cost),
//      reject (not a pothole / duplicate, with a reason), reopen, or add a note
//   3. Map of the queue with severity pins; tap a pin to update it
//   4. Ward hotspots: where potholes pile up and how fast each ward fixes them
//   5. CSV export of the queue (for a work order / weekly review)
//   6. Every update is public in the citizen app (repair timeline, before/after photo)
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { store } from '../../src/lib/store/index.ts'
import { useReports, announceReportsChanged } from '../../src/lib/useReports.ts'
import { navigate } from '../../src/lib/router.ts'
import { coords, timeAgo } from '../../src/lib/format.ts'
import { corporationName } from '../../src/lib/area.ts'
import { daysOpen, median, priority, PRIORITY_LABEL } from '../../src/lib/priority.ts'
import { compressPhoto } from '../../src/lib/photo.ts'
import { downloadCsv } from '../../src/lib/csv.ts'
import { loadSampleReports } from '../../src/lib/samples.ts'
import { clientReportUrl } from '../../src/lib/links.ts'
import {
  ACTION_STATUS,
  STATUS_LABEL,
  isOpen,
  type Official,
  type Report,
  type ReportStatus,
  type WorkAction,
} from '../../src/lib/reports.ts'
import { ReportBadge, StatusTag } from '../../src/components/Severity.tsx'
import RepairTimeline, { useUpdates } from '../../src/components/RepairTimeline.tsx'
import ConfirmDialog from '../../src/components/ConfirmDialog.tsx'
import MapView from '../../src/components/MapView.tsx'
import { adminHref, type View } from './route.ts'
import { ArrowUpRight, Download, Navigation, Search, X } from 'lucide-react'

const CORPORATIONS = ['Central', 'East', 'North', 'South', 'West']

// ---------------------------------------------------------------------------
// Desk: KPIs, queue, hotspots
// ---------------------------------------------------------------------------
type StatusFilter = 'open' | Exclude<ReportStatus, 'active'>
const STATUS_TABS: { key: StatusFilter; label: string }[] = [
  { key: 'open', label: 'Open' },
  { key: 'in_progress', label: 'In progress' },
  { key: 'fixed', label: 'Fixed' },
  { key: 'rejected', label: 'Rejected' },
]
const PAGE = 40

export default function Desk({ official, view, openId }: { official: Official; view: View; openId: string | null }) {
  const { reports, error, refresh, replace } = useReports()
  const [seeding, setSeeding] = useState(false)
  const setView = (v: View) => navigate(adminHref(v), { replace: true })
  const [status, setStatus] = useState<StatusFilter>('open')
  const [corp, setCorp] = useState('')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [toast, setToast] = useState<string | null>(null)

  // Fixed for this visit, so "days waiting" and the memoised lists stay stable between renders.
  const [now] = useState(() => Date.now())
  const all = useMemo(() => reports ?? [], [reports])
  const inCorp = useMemo(() => all.filter((r) => !corp || r.area?.corporation === corp), [all, corp])

  // ---- KPIs (for the selected corporation) ----
  const kpi = useMemo(() => {
    const open = inCorp.filter(isOpen)
    const monthAgo = now - 30 * 86400_000
    const fixed = inCorp.filter((r) => r.status === 'fixed' && r.fixedAt)
    const fixDays = fixed.map((r) => (new Date(r.fixedAt!).getTime() - new Date(r.createdAt).getTime()) / 86400_000)
    return {
      open: open.length,
      urgent: open.filter((r) => priority(r, now).band === 'urgent').length,
      working: open.filter((r) => r.status === 'in_progress').length,
      fixed30: fixed.filter((r) => new Date(r.fixedAt!).getTime() > monthAgo).length,
      medianFix: median(fixDays),
    }
  }, [inCorp, now])

  // ---- Queue ----
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = inCorp.filter((r) => {
      if (status === 'open' ? !isOpen(r) : r.status !== status) return false
      if (!q) return true
      return [r.address, r.area?.wardName, r.area && `ward ${r.area.ward}`, r.road?.name]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    })
    if (status === 'open' || status === 'in_progress') return list.sort((a, b) => priority(b, now).score - priority(a, now).score)
    return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }, [inCorp, status, query, now])

  const open = all.find((r) => r.id === openId)

  function exportCsv() {
    const label = STATUS_TABS.find((t) => t.key === status)!.label.toLowerCase().replace(' ', '-')
    downloadCsv(
      `potholes-${label}${corp ? `-${corp.toLowerCase()}` : ''}-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Priority', 'Score', 'Address', 'Ward no', 'Ward', 'Corporation', 'Severity', 'Confirmations', 'Days open', 'Status', 'Reported', 'Latitude', 'Longitude', 'Link'],
      rows.map((r) => {
        const p = priority(r, now)
        return [
          PRIORITY_LABEL[p.band],
          p.score,
          r.address ?? '',
          r.area?.ward ?? '',
          r.area?.wardName ?? '',
          r.area?.corporation ?? '',
          r.severity,
          r.upvotes,
          Math.floor(daysOpen(r, now)),
          STATUS_LABEL[r.status],
          r.createdAt.slice(0, 10),
          r.lat.toFixed(6),
          r.lng.toFixed(6),
          clientReportUrl(r.id),
        ]
      }),
    )
  }

  // Pins for the map tab: the same status / corporation / search filter as the queue.
  const mapReports = useMemo(() => rows, [rows])

  async function addSamples() {
    setSeeding(true)
    try {
      await loadSampleReports()
      announceReportsChanged()
    } finally {
      setSeeding(false)
    }
  }

  return (
    <main className="page desk" aria-labelledby="desk-title">
      <header className="page-head">
        <div>
          <h1 id="desk-title">Pothole work queue</h1>
          <p className="muted">Rank, assign and log repairs. Every update appears on the report in the citizen app.</p>
        </div>
        <div className="head-actions">
          <label className="select">
            <span className="sr-only">City corporation</span>
            <select value={corp} onChange={(e) => setCorp(e.target.value)}>
              <option value="">All corporations</option>
              {CORPORATIONS.map((c) => (
                <option key={c} value={c}>
                  {corporationName(c)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      {toast && (
        <p className="banner ok" role="status">
          {toast}
          <button className="link" onClick={() => setToast(null)}>
            Dismiss
          </button>
        </p>
      )}

      <dl className="stat-row">
        <Stat label="Open potholes" value={reports ? kpi.open : null} />
        <Stat label="Urgent" value={reports ? kpi.urgent : null} tone={kpi.urgent ? 'danger' : undefined} hint="Priority score 70 or more" />
        <Stat label="Repair in progress" value={reports ? kpi.working : null} />
        <Stat label="Fixed, last 30 days" value={reports ? kpi.fixed30 : null} tone={kpi.fixed30 ? 'ok' : undefined} />
        <Stat
          label="Median days to fix"
          value={reports ? (kpi.medianFix === null ? '—' : kpi.medianFix < 1 ? '<1' : Math.round(kpi.medianFix)) : null}
        />
      </dl>

      <div className="tabs" role="tablist" aria-label="Desk sections">
        <button role="tab" id="tab-queue" aria-selected={view === 'queue'} aria-controls="panel-queue" onClick={() => setView('queue')}>
          Work queue
        </button>
        <button role="tab" id="tab-map" aria-selected={view === 'map'} aria-controls="panel-queue" onClick={() => setView('map')}>
          Map
        </button>
        <button role="tab" id="tab-hot" aria-selected={view === 'hotspots'} aria-controls="panel-hot" onClick={() => setView('hotspots')}>
          Ward hotspots
        </button>
      </div>

      {error && (
        <p className="banner error" role="alert">
          {error}{' '}
          <button className="link" onClick={() => void refresh()}>
            Retry
          </button>
        </p>
      )}

      {(view === 'queue' || view === 'map') && (
        <section id="panel-queue" role="tabpanel" aria-labelledby={view === 'map' ? 'tab-map' : 'tab-queue'} className="desk-panel">
          <div className="toolbar desk-toolbar">
            <div className="segmented" role="radiogroup" aria-label="Status">
              {STATUS_TABS.map((t) => {
                const n = inCorp.filter((r) => (t.key === 'open' ? isOpen(r) : r.status === t.key)).length
                return (
                  <button
                    key={t.key}
                    role="radio"
                    aria-checked={status === t.key}
                    onClick={() => {
                      setStatus(t.key)
                      setLimit(PAGE)
                    }}
                  >
                    {t.label}
                    <span className="seg-count">{n}</span>
                  </button>
                )
              })}
            </div>
            <label className="search">
              <Search size={16} aria-hidden />
              <span className="sr-only">Search</span>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Road, area or ward" />
            </label>
            <button className="btn" onClick={exportCsv} disabled={rows.length === 0} title="Download this list as a spreadsheet">
              <Download size={16} aria-hidden />
              Export CSV
            </button>
          </div>

          {view === 'map' ? (
            <div className="desk-map">
              <MapView
                reports={mapReports}
                selectedId={openId}
                onSelect={(id) => navigate(adminHref('map', id), { replace: true })}
                fitToReports
              />
              {reports !== null && mapReports.length === 0 && <p className="desk-map-empty">No potholes match these filters.</p>}
            </div>
          ) : (
            <>
          <div className="table-frame">
            <div className="table-scroll">
              <table className="table queue-table">
                <thead>
                  <tr>
                    <th>Priority</th>
                    <th>Pothole</th>
                    <th>Severity</th>
                    <th className="num">Confirmed</th>
                    <th>{status === 'open' || status === 'in_progress' ? 'Waiting' : 'Updated'}</th>
                    <th>Status</th>
                    <th>
                      <span className="sr-only">Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, limit).map((r) => {
                    const p = priority(r, now)
                    return (
                      <tr key={r.id} className={`row-link ${r.id === openId ? 'row-selected' : ''}`} onClick={() => navigate(adminHref(view, r.id))}>
                        <td className="c-prio">
                          {isOpen(r) ? (
                            <span className={`prio prio-${p.band}`} title={p.why}>
                              {PRIORITY_LABEL[p.band]}
                              <span className="prio-score">{p.score}</span>
                            </span>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td className="c-pothole">
                          <div className="cell-pothole">
                            <img src={r.photoUrl} alt="" loading="lazy" decoding="async" />
                            <div>
                              <span className="cell-main">{r.address ?? coords(r.lat, r.lng)}</span>
                              <span className="cell-sub">
                                {r.area ? `Ward ${r.area.ward} ${r.area.wardName} · ${r.area.corporation}` : 'Ward not identified'}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="c-sev">
                          <ReportBadge r={{ ...r, status: 'active' }} />
                        </td>
                        <td className="num c-conf">
                          {r.upvotes}
                          <span className="m-only"> confirmed</span>
                        </td>
                        <td className="c-time">
                          {status === 'open' || status === 'in_progress' ? (
                            <span title={new Date(r.createdAt).toLocaleString()}>{waitLabel(daysOpen(r, now))}</span>
                          ) : (
                            <time dateTime={r.updatedAt}>{timeAgo(r.updatedAt)}</time>
                          )}
                        </td>
                        <td className="c-status">
                          <StatusTag status={r.status} />
                        </td>
                        <td className="c-action">
                          <a
                            className="btn small"
                            href={adminHref(view, r.id)}
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`Update ${r.address ?? 'pothole'}`}
                          >
                            Update
                          </a>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {reports === null && !error && (
                <div className="table-state" aria-busy="true">
                  <div className="skeleton skeleton-line" />
                  <div className="skeleton skeleton-line" />
                  <div className="skeleton skeleton-line" />
                </div>
              )}
              {reports !== null && rows.length === 0 && (
                <div className="table-state">
                  <strong>{query ? 'No potholes match' : status === 'open' ? 'Nothing waiting' : `No ${STATUS_TABS.find((t) => t.key === status)!.label.toLowerCase()} reports`}</strong>
                  <p>
                    {query
                      ? 'Try a different road or ward name.'
                      : status === 'open'
                        ? 'Every reported pothole in this area has been dealt with.'
                        : 'Reports appear here once officials update them.'}
                  </p>
                  {query && (
                    <button className="btn" onClick={() => setQuery('')}>
                      Clear search
                    </button>
                  )}
                  {!query && store.kind === 'local' && all.length === 0 && (
                    <button className="btn" onClick={addSamples} disabled={seeding}>
                      {seeding ? 'Adding…' : 'Add 4 demo reports'}
                    </button>
                  )}
                </div>
              )}
            </div>
            {rows.length > 0 && (
              <nav className="pagination" aria-label="More results">
                <span className="muted">
                  Showing {Math.min(limit, rows.length)} of {rows.length}
                </span>
                {rows.length > limit && (
                  <button className="btn small" onClick={() => setLimit((l) => l + PAGE)}>
                    Show {Math.min(PAGE, rows.length - limit)} more
                  </button>
                )}
              </nav>
            )}
          </div>
            </>
          )}
          <p className="muted small">
            Priority = severity (high 50, medium 30, low 15, unverified 5) + 5 per extra confirmation (max 25) + 1 per day
            waiting (max 25). Urgent ≥ 70, High ≥ 45.
          </p>
        </section>
      )}

      {view === 'hotspots' && (
        <section id="panel-hot" role="tabpanel" aria-labelledby="tab-hot" className="desk-panel">
          <Hotspots reports={inCorp} now={now} />
        </section>
      )}

      {open && (
        <UpdatePanel
          key={open.id}
          r={open}
          official={official}
          onClose={() => navigate(adminHref(view), { replace: true })}
          onSaved={(updated, message) => {
            replace(updated)
            announceReportsChanged()
            setToast(message)
            navigate(adminHref(view), { replace: true })
          }}
        />
      )}
    </main>
  )
}

const waitLabel = (d: number) => (d < 1 ? 'Today' : d < 2 ? '1 day' : `${Math.floor(d)} days`)

function Stat({ label, value, tone, hint }: { label: string; value: number | string | null; tone?: 'danger' | 'ok'; hint?: string }) {
  return (
    <div className="stat" title={hint}>
      <dt>{label}</dt>
      <dd className={tone ? `stat-${tone}` : ''}>{value ?? <span className="skeleton skeleton-num" />}</dd>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Ward hotspots
// ---------------------------------------------------------------------------
function Hotspots({ reports, now }: { reports: Report[]; now: number }) {
  const wards = useMemo(() => {
    const monthAgo = now - 30 * 86400_000
    const byWard = new Map<string, Report[]>()
    for (const r of reports) {
      if (!r.area) continue
      const key = `${r.area.corporation}|${r.area.ward}`
      byWard.set(key, [...(byWard.get(key) ?? []), r])
    }
    return [...byWard.values()]
      .map((rs) => {
        const open = rs.filter(isOpen)
        const fixed = rs.filter((r) => r.status === 'fixed' && r.fixedAt)
        return {
          area: rs[0].area!,
          open: open.length,
          high: open.filter((r) => r.severity === 'high').length,
          working: open.filter((r) => r.status === 'in_progress').length,
          fixed30: fixed.filter((r) => new Date(r.fixedAt!).getTime() > monthAgo).length,
          medianFix: median(fixed.map((r) => (new Date(r.fixedAt!).getTime() - new Date(r.createdAt).getTime()) / 86400_000)),
        }
      })
      .sort((a, b) => b.open - a.open || b.high - a.high)
  }, [reports, now])

  const max = Math.max(1, ...wards.map((w) => w.open))

  if (wards.length === 0) {
    return (
      <div className="table-frame">
        <div className="table-state">
          <strong>No ward data yet</strong>
          <p>Wards appear here once potholes inside Greater Bengaluru are reported.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="table-frame">
      <div className="table-scroll">
        <table className="table hotspot-table">
          <thead>
            <tr>
              <th>Ward</th>
              <th>Open potholes</th>
              <th className="num">High severity</th>
              <th className="num">In progress</th>
              <th className="num">Fixed, 30 days</th>
              <th className="num">Median days to fix</th>
            </tr>
          </thead>
          <tbody>
            {wards.map((w) => (
              <tr key={`${w.area.corporation}|${w.area.ward}`}>
                <td>
                  <span className="cell-main">{w.area.wardName}</span>
                  <span className="cell-sub">
                    Ward {w.area.ward} · {w.area.corporation} · {w.area.zone}
                  </span>
                </td>
                <td>
                  <div className="bar-cell">
                    <span className="bar" style={{ width: `${(w.open / max) * 100}%` }} aria-hidden />
                    <span className="num">{w.open}</span>
                  </div>
                </td>
                <td className={`num ${w.high ? 'text-danger' : ''}`}>{w.high}</td>
                <td className="num">{w.working}</td>
                <td className="num">{w.fixed30}</td>
                <td className="num">{w.medianFix === null ? '—' : w.medianFix < 1 ? '<1' : Math.round(w.medianFix)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Update panel (slide-over): log what was done on one pothole
// ---------------------------------------------------------------------------
const ACTIONS: Record<WorkAction, { label: string; help: string; verb: string }> = {
  in_progress: { label: 'Start repair work', help: 'A crew is assigned or on site. The pin shows a spanner badge.', verb: 'Start repair work' },
  fixed: { label: 'Repaired', help: 'The pothole is filled. Add an after photo as proof.', verb: 'Mark as repaired' },
  rejected: { label: 'Reject report', help: 'Not a pothole, a duplicate, or not our road. Removed from the map.', verb: 'Reject report' },
  reopened: { label: 'Reopen', help: 'The repair failed or the report was rejected by mistake.', verb: 'Reopen report' },
  note: { label: 'Add a note only', help: 'e.g. "Scheduled for this Saturday". Status stays the same.', verb: 'Add note' },
}

function actionsFor(status: ReportStatus): WorkAction[] {
  if (status === 'active') return ['in_progress', 'fixed', 'rejected', 'note']
  if (status === 'in_progress') return ['fixed', 'rejected', 'note']
  return ['reopened', 'note']
}

function UpdatePanel({
  r,
  official,
  onClose,
  onSaved,
}: {
  r: Report
  official: Official
  onClose: () => void
  onSaved: (r: Report, message: string) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const options = actionsFor(r.status)
  const [action, setAction] = useState<WorkAction>(r.status === 'in_progress' ? 'fixed' : options[0])
  const [note, setNote] = useState('')
  const [cost, setCost] = useState('')
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [touched, setTouched] = useState({ note: false, cost: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmReject, setConfirmReject] = useState(false)
  const { updates, error: historyError } = useUpdates(r)

  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    return () => d?.close()
  }, [])

  useEffect(() => {
    if (!photo) return
    const url = URL.createObjectURL(photo)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])

  const noteRequired = action === 'rejected' || action === 'note'
  const showCost = action === 'in_progress' || action === 'fixed'
  const showPhoto = action === 'in_progress' || action === 'fixed'
  const costNum = cost.trim() === '' ? null : Number(cost.replace(/[,₹\s]/g, ''))

  const noteError = noteRequired && !note.trim() ? (action === 'rejected' ? 'Give a reason, so the reporter knows why.' : 'Write the note.') : null
  const costError = costNum !== null && (!Number.isFinite(costNum) || costNum < 0) ? 'Enter an amount in rupees, like 12500.' : null
  const title = r.address ?? coords(r.lat, r.lng)

  async function save() {
    setBusy(true)
    setError(null)
    try {
      const updated = await store.submitUpdate({
        reportId: r.id,
        action,
        note: note.trim() || null,
        costInr: showCost ? costNum : null,
        photo: showPhoto && photo ? await compressPhoto(photo) : null,
      })
      onSaved(updated, `${ACTIONS[action].verb}: done for ${title}.`)
    } catch (e) {
      setError(`The update wasn't saved. ${(e as Error).message || 'Check your connection and try again.'}`)
      setConfirmReject(false)
      setBusy(false)
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    setTouched({ note: true, cost: true })
    if (noteError || costError) return
    if (action === 'rejected') setConfirmReject(true)
    else void save()
  }

  const next = ACTION_STATUS[action]

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby="sheet-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onClose()
      }}
    >
      <header className="sheet-head">
        <div>
          <p className="eyebrow">Update report</p>
          <h2 id="sheet-title">{title}</h2>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close" disabled={busy}>
          <X size={18} aria-hidden />
        </button>
      </header>

      <div className="sheet-body">
        <div className="sheet-report">
          <img src={r.photoUrl} alt={`Reported pothole at ${title}`} />
          <div className="sheet-facts">
            <div className="peek-tags">
              <ReportBadge r={{ ...r, status: 'active' }} withScore />
              <StatusTag status={r.status} />
            </div>
            <p className="muted small">
              {r.area ? `Ward ${r.area.ward} ${r.area.wardName} · ${corporationName(r.area.corporation)}` : 'Ward not identified'}
            </p>
            <p className="muted small">
              Reported {timeAgo(r.createdAt)} · {r.upvotes} {r.upvotes === 1 ? 'confirmation' : 'confirmations'}
            </p>
            <p className="sheet-links small">
              <a href={clientReportUrl(r.id)} target="_blank" rel="noreferrer">
                Public page
                <ArrowUpRight size={13} aria-hidden />
              </a>
              <a href={`https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lng}`} target="_blank" rel="noreferrer">
                <Navigation size={13} aria-hidden />
                Directions for the crew
              </a>
            </p>
          </div>
        </div>

        {error && (
          <p className="banner error" role="alert">
            {error}
          </p>
        )}

        <form id="update-form" className="update-form" onSubmit={submit} noValidate>
          <fieldset className="action-choice">
            <legend>What was done?</legend>
            {options.map((a) => (
              <label key={a} className={`choice ${action === a ? 'checked' : ''}`}>
                <input type="radio" name="action" value={a} checked={action === a} onChange={() => setAction(a)} />
                <span>
                  <strong>{ACTIONS[a].label}</strong>
                  <span className="muted small">{ACTIONS[a].help}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <div className={`field ${touched.note && noteError ? 'has-error' : ''}`}>
            <label htmlFor="upd-note">
              {action === 'rejected' ? 'Reason' : action === 'note' ? 'Note' : 'Work notes'}
              {!noteRequired && <span className="muted"> (optional)</span>}
            </label>
            <textarea
              id="upd-note"
              rows={3}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, note: true }))}
              placeholder={
                action === 'rejected'
                  ? 'e.g. Duplicate of the report 20 m away'
                  : action === 'fixed'
                    ? 'e.g. Hot-mix patch, about 2 m², crew of 3'
                    : undefined
              }
              aria-invalid={touched.note && !!noteError}
              aria-describedby={touched.note && noteError ? 'upd-note-err' : undefined}
            />
            {touched.note && noteError && (
              <p className="field-error" id="upd-note-err">
                {noteError}
              </p>
            )}
          </div>

          {showCost && (
            <div className={`field ${touched.cost && costError ? 'has-error' : ''}`}>
              <label htmlFor="upd-cost">
                Cost in ₹ <span className="muted">(optional)</span>
              </label>
              <input
                id="upd-cost"
                inputMode="decimal"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, cost: true }))}
                placeholder="e.g. 12500"
                aria-invalid={touched.cost && !!costError}
                aria-describedby={touched.cost && costError ? 'upd-cost-err' : undefined}
              />
              {touched.cost && costError && (
                <p className="field-error" id="upd-cost-err">
                  {costError}
                </p>
              )}
            </div>
          )}

          {showPhoto && (
            <div className="field">
              <span className="field-label">
                {action === 'fixed' ? 'After photo' : 'Site photo'} <span className="muted">(recommended)</span>
              </span>
              <div className="photo-pick">
                {preview ? (
                  <img src={preview} alt="Selected photo" />
                ) : (
                  <div className="photo-empty" aria-hidden>
                    No photo
                  </div>
                )}
                <div className="photo-pick-actions">
                  <label className="btn small">
                    {photo ? 'Change photo' : 'Take or choose photo'}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="sr-only"
                      onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  {photo && (
                    <button type="button" className="link" onClick={() => setPhoto(null)}>
                      Remove photo
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          <p className="muted small">
            Saved as <strong>{official.name}</strong>, {official.department}.
            {next && next !== r.status && ` Status changes to “${STATUS_LABEL[next]}”.`} Shown publicly on the report.
          </p>
        </form>

        <h3 className="section-title">History</h3>
        <RepairTimeline r={r} updates={updates} error={historyError} />
      </div>

      <footer className="sheet-foot">
        <button className="btn" type="button" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button className={`btn ${action === 'rejected' ? 'danger' : 'primary'}`} type="submit" form="update-form" disabled={busy}>
          {busy ? 'Saving…' : ACTIONS[action].verb}
        </button>
      </footer>

      <ConfirmDialog
        open={confirmReject}
        title={`Reject the report at ${title}?`}
        body="It will be removed from the public map and marked as rejected, with your reason. You can reopen it later."
        confirmLabel="Reject report"
        tone="danger"
        busy={busy}
        onCancel={() => setConfirmReject(false)}
        onConfirm={() => void save()}
      />
    </dialog>
  )
}
