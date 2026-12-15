// Pattern 1 — List / Index: search, one Filters control, framed table, pagination.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useReports } from '../lib/useReports.ts'
import { SEVERITY_RANK, STATUS_LABEL, isOpen, type Report, type ReportStatus } from '../lib/reports.ts'
import { coords, timeAgo } from '../lib/format.ts'
import { href, navigate } from '../lib/router.ts'
import type { SeverityLevel } from '../lib/severity.ts'
import { ReportBadge, StatusTag } from '../components/Severity.tsx'
import { ArrowDown, ArrowUp, Camera, ChevronRight, Search, SlidersHorizontal, X } from 'lucide-react'

type SortKey = 'severity' | 'reported' | 'confirmations' | 'ward'
// 'open' = reported or repair in progress (still on the road).
type StatusFilter = 'open' | Exclude<ReportStatus, 'active'> | 'all'
type Filters = { status: StatusFilter; severity: SeverityLevel[]; corporation: string[] }

const PAGE_SIZE = 12
const SEVERITIES: { key: SeverityLevel; label: string }[] = [
  { key: 'high', label: 'High' },
  { key: 'medium', label: 'Medium' },
  { key: 'low', label: 'Low' },
  { key: 'none', label: 'Not AI-verified' },
]
const STATUS_OPTIONS: { key: StatusFilter; label: string }[] = [
  { key: 'open', label: 'Open' },
  { key: 'in_progress', label: STATUS_LABEL.in_progress },
  { key: 'fixed', label: 'Fixed' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All' },
]
const CORPORATIONS = ['Central', 'East', 'North', 'South', 'West']

export default function ReportsPage() {
  const { reports, error, refresh } = useReports()
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState<Filters>({ status: 'open', severity: [], corporation: [] })
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'severity', dir: -1 })
  const [page, setPage] = useState(0)
  const searchRef = useRef<HTMLInputElement>(null)
  const filtersRef = useRef<HTMLDivElement>(null)

  // "/" focuses search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) {
        e.preventDefault()
        searchRef.current?.focus()
      }
      if (e.key === 'Escape') setFiltersOpen(false)
    }
    const onClick = (e: MouseEvent) => {
      if (filtersRef.current && !filtersRef.current.contains(e.target as Node)) setFiltersOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onClick)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onClick)
    }
  }, [])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = (reports ?? []).filter((r) => {
      if (filters.status === 'open' ? !isOpen(r) : filters.status !== 'all' && r.status !== filters.status) return false
      if (filters.severity.length && !filters.severity.includes(r.severity)) return false
      if (filters.corporation.length && !(r.area && filters.corporation.includes(r.area.corporation))) return false
      if (!q) return true
      const hay = [r.address, r.area?.wardName, r.area && `ward ${r.area.ward}`, r.area?.corporation, r.area?.zone, r.road?.name]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
    const cmp: Record<SortKey, (a: Report, b: Report) => number> = {
      severity: (a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || a.score - b.score,
      reported: (a, b) => a.createdAt.localeCompare(b.createdAt),
      confirmations: (a, b) => a.upvotes - b.upvotes,
      ward: (a, b) => (a.area?.wardName ?? '').localeCompare(b.area?.wardName ?? ''),
    }
    return list.sort((a, b) => cmp[sort.key](a, b) * sort.dir)
  }, [reports, query, filters, sort])

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const shown = rows.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE)

  const setF = (f: Partial<Filters>) => {
    setFilters((x) => ({ ...x, ...f }))
    setPage(0)
  }
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const chips: { label: string; clear: () => void }[] = [
    ...(filters.status !== 'all'
      ? [{ label: `Status: ${STATUS_OPTIONS.find((o) => o.key === filters.status)!.label}`, clear: () => setF({ status: 'all' }) }]
      : []),
    ...filters.severity.map((s) => ({
      label: `Severity: ${SEVERITIES.find((x) => x.key === s)!.label}`,
      clear: () => setF({ severity: filters.severity.filter((x) => x !== s) }),
    })),
    ...filters.corporation.map((c) => ({
      label: `Corporation: ${c}`,
      clear: () => setF({ corporation: filters.corporation.filter((x) => x !== c) }),
    })),
  ]
  const filterCount = chips.length

  function sortBy(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === 'ward' ? 1 : -1 }))
  }
  const ariaSort = (key: SortKey) => (sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined)
  // A render helper, not a component, so header buttons keep focus across re-renders.
  const sortHead = (k: SortKey, children: string) => (
    <th aria-sort={ariaSort(k)}>
      <button className="th-sort" onClick={() => sortBy(k)}>
        {children}
        <span className="sort-ind" aria-hidden>
          {sort.key === k && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
        </span>
      </button>
    </th>
  )

  return (
    <main className="page" aria-labelledby="reports-title">
      <header className="page-head">
        <div>
          <h1 id="reports-title">Reports</h1>
          <p className="muted">Every pothole reported in Bengaluru, with its ward and the body responsible for the road.</p>
        </div>
        <a className="btn primary" href={href.capture()}>
          <Camera size={16} aria-hidden />
          Report a pothole
        </a>
      </header>

      <div className="toolbar">
        <label className="search">
          <Search size={16} aria-hidden />
          <span className="sr-only">Search</span>
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(0)
            }}
            placeholder="Road, area or ward"
          />
          <kbd aria-hidden>/</kbd>
        </label>

        <div className="filters" ref={filtersRef}>
          <button className="btn" aria-expanded={filtersOpen} aria-controls="filters-panel" onClick={() => setFiltersOpen((o) => !o)}>
            <SlidersHorizontal size={16} aria-hidden />
            Filters{filterCount > 0 && <span className="count">{filterCount}</span>}
          </button>
          {filtersOpen && (
            <div id="filters-panel" className="popover" role="dialog" aria-label="Filters">
              <fieldset>
                <legend>Status</legend>
                {STATUS_OPTIONS.map((s) => (
                  <label key={s.key} className="opt">
                    <input type="radio" name="status" checked={filters.status === s.key} onChange={() => setF({ status: s.key })} />
                    {s.label}
                  </label>
                ))}
              </fieldset>
              <fieldset>
                <legend>Severity</legend>
                {SEVERITIES.map((s) => (
                  <label key={s.key} className="opt">
                    <input
                      type="checkbox"
                      checked={filters.severity.includes(s.key)}
                      onChange={() => setF({ severity: toggle(filters.severity, s.key) })}
                    />
                    {s.label}
                  </label>
                ))}
              </fieldset>
              <fieldset>
                <legend>City corporation</legend>
                {CORPORATIONS.map((c) => (
                  <label key={c} className="opt">
                    <input
                      type="checkbox"
                      checked={filters.corporation.includes(c)}
                      onChange={() => setF({ corporation: toggle(filters.corporation, c) })}
                    />
                    {c}
                  </label>
                ))}
              </fieldset>
            </div>
          )}
        </div>
      </div>

      {chips.length > 0 && (
        <div className="chips" aria-label="Active filters">
          {chips.map((c) => (
            <button key={c.label} className="chip" onClick={c.clear} aria-label={`Remove filter ${c.label}`}>
              {c.label}
              <X size={14} aria-hidden />
            </button>
          ))}
          <button className="link" onClick={() => setF({ status: 'all', severity: [], corporation: [] })}>
            Clear all
          </button>
        </div>
      )}

      <div className="table-frame">
        <div className="table-scroll">
          <table className="table reports-table">
            <thead>
              <tr>
                <th>Pothole</th>
                {sortHead('ward', 'Ward')}
                {sortHead('severity', 'Severity')}
                {sortHead('confirmations', 'Confirmations')}
                {sortHead('reported', 'Reported')}
                <th className="col-chevron">
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="row-link" onClick={() => navigate(href.report(r.id))}>
                  <td className="c-pothole">
                    <div className="cell-pothole">
                      <img src={r.photoUrl} alt="" loading="lazy" decoding="async" />
                      <a href={href.report(r.id)} onClick={(e) => e.stopPropagation()}>
                        {r.address ?? coords(r.lat, r.lng)}
                      </a>
                    </div>
                  </td>
                  <td className="c-ward">
                    {r.area ? (
                      <>
                        <span className="cell-main">{r.area.wardName}</span>
                        <span className="cell-sub">
                          Ward {r.area.ward} · {r.area.corporation}
                        </span>
                      </>
                    ) : (
                      <span className="muted">Not identified</span>
                    )}
                  </td>
                  <td className="c-sev">
                    <div className="badge-stack">
                      <ReportBadge r={r} />
                      {r.status === 'in_progress' && <StatusTag status="in_progress" />}
                    </div>
                  </td>
                  <td className="num c-conf">
                    {r.upvotes}
                    <span className="m-only"> {r.upvotes === 1 ? 'confirmation' : 'confirmations'}</span>
                  </td>
                  <td className="c-time">
                    <time dateTime={r.createdAt} title={new Date(r.createdAt).toLocaleString()}>
                      {timeAgo(r.createdAt)}
                    </time>
                  </td>
                  <td className="col-chevron" aria-hidden>
                    <ChevronRight size={18} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {reports === null && !error && <div className="table-state" aria-busy="true">
              <div className="skeleton skeleton-line" />
              <div className="skeleton skeleton-line" />
              <div className="skeleton skeleton-line" />
            </div>}
          {error && (
            <p className="table-state error-text" role="alert">
              {error}{' '}
              <button className="link" onClick={() => void refresh()}>
                Retry
              </button>
            </p>
          )}
          {reports !== null && rows.length === 0 && (
            <div className="table-state">
              {reports.length === 0 ? (
                <>
                  <strong>No reports yet</strong>
                  <p>Reported potholes appear here with their ward and severity.</p>
                  <a className="btn primary" href={href.capture()}>
                    <Camera size={16} aria-hidden />
                    Report a pothole
                  </a>
                </>
              ) : (
                <>
                  <strong>No reports match</strong>
                  <p>Try a different search, or clear the filters.</p>
                  <button
                    className="btn"
                    onClick={() => {
                      setQuery('')
                      setF({ status: 'all', severity: [], corporation: [] })
                    }}
                  >
                    Clear search and filters
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <nav className="pagination" aria-label="Pagination">
          <span className="muted">
            {rows.length === 0
              ? '0 reports'
              : `${current * PAGE_SIZE + 1}–${Math.min(rows.length, (current + 1) * PAGE_SIZE)} of ${rows.length}`}
          </span>
          <div>
            <button className="btn small" disabled={current === 0} onClick={() => setPage(current - 1)}>
              Previous
            </button>
            <button className="btn small" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
              Next
            </button>
          </div>
        </nav>
      </div>
    </main>
  )
}
