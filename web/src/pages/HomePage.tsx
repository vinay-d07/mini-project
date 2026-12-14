// Pattern 4 — Dashboard / Overview. A read-only glance: where are the active
// potholes in Bengaluru right now? Actions link out (capture, report detail).
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Map as LMap } from 'leaflet'
import MapView from '../components/MapView.tsx'
import { ReportBadge, StatusTag } from '../components/Severity.tsx'
import { useReports } from '../lib/useReports.ts'
import { href, navigate } from '../lib/router.ts'
import { coords, timeAgo } from '../lib/format.ts'
import { corporationName } from '../lib/area.ts'
import { store } from '../lib/store/index.ts'
import { loadSampleReports } from '../lib/samples.ts'
import { getLocation } from '../lib/geo.ts'
import { isOpen } from '../lib/reports.ts'
import type { SeverityLevel } from '../lib/severity.ts'
import { warmUpCamera } from '../lib/warmup.ts'

const LEGEND: { key: SeverityLevel; label: string; letter: string }[] = [
  { key: 'high', label: 'High', letter: 'H' },
  { key: 'medium', label: 'Medium', letter: 'M' },
  { key: 'low', label: 'Low', letter: 'L' },
  { key: 'none', label: 'Unverified', letter: '?' },
]

export default function HomePage({ peekId }: { peekId: string | null }) {
  const { reports, error, refresh } = useReports()
  const [map, setMap] = useState<LMap | null>(null)
  const [locating, setLocating] = useState(false)
  const [locateError, setLocateError] = useState<string | null>(null)
  const [loadingSamples, setLoadingSamples] = useState(false)

  // Severity layers the user has switched off in the legend.
  const [hidden, setHidden] = useState<SeverityLevel[]>([])

  const active = useMemo(() => (reports ?? []).filter(isOpen), [reports])
  const shown = useMemo(() => active.filter((r) => !hidden.includes(r.severity)), [active, hidden])
  const counts = useMemo(() => {
    const c: Record<SeverityLevel, number> = { high: 0, medium: 0, low: 0, none: 0 }
    for (const r of active) c[r.severity]++
    return c
  }, [active])
  const peek = active.find((r) => r.id === peekId)
  const high = counts.high
  const working = active.filter((r) => r.status === 'in_progress').length
  const monthAgo = Date.now() - 30 * 86400_000
  const fixed30 = (reports ?? []).filter((r) => r.fixedAt && new Date(r.fixedAt).getTime() > monthAgo).length

  const select = useCallback((id: string) => navigate(href.peek(id), { replace: true }), [])
  const closePeek = useCallback(() => navigate(href.home(), { replace: true }), [])

  useEffect(() => {
    if (!peek) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closePeek()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [peek, closePeek])

  async function locateMe() {
    setLocating(true)
    setLocateError(null)
    try {
      const fix = await getLocation()
      map?.flyTo([fix.lat, fix.lng], 16, { duration: 0.6 })
    } catch (e) {
      setLocateError((e as Error).message)
    } finally {
      setLocating(false)
    }
  }

  async function addSamples() {
    setLoadingSamples(true)
    try {
      await loadSampleReports()
      await refresh()
    } finally {
      setLoadingSamples(false)
    }
  }

  return (
    <main className={`home ${peek ? 'peeking' : ''}`} aria-labelledby="home-title">
      <MapView reports={shown} selectedId={peekId} onSelect={select} fitToReports onMapReady={setMap} className="home-map" />

      <section className="map-card summary" aria-labelledby="home-title">
        <h1 id="home-title">Active potholes</h1>
        {reports === null && !error && <p className="muted">Loading reports…</p>}
        {error && (
          <p className="error-text" role="alert">
            {error}{' '}
            <button className="link" onClick={() => void refresh()}>
              Retry
            </button>
          </p>
        )}
        {reports !== null && (
          <>
            <dl className="kpis">
              <div>
                <dt>Active</dt>
                <dd>{active.length}</dd>
              </div>
              <div>
                <dt>High severity</dt>
                <dd className={high ? 'kpi-danger' : ''}>{high}</dd>
              </div>
              <div>
                <dt>Fixed, 30 days</dt>
                <dd>{fixed30}</dd>
              </div>
            </dl>
            <div className="map-legend" role="group" aria-label="Show severities on the map">
              {LEGEND.map((l) => {
                const on = !hidden.includes(l.key)
                return (
                  <button
                    key={l.key}
                    className={`legend-toggle sev-${l.key}`}
                    aria-pressed={on}
                    onClick={() => setHidden((h) => (on ? [...h, l.key] : h.filter((x) => x !== l.key)))}
                    title={on ? `Hide ${l.label.toLowerCase()} severity pins` : `Show ${l.label.toLowerCase()} severity pins`}
                  >
                    <i aria-hidden>{l.letter}</i>
                    {l.label}
                    <span className="legend-count">{counts[l.key]}</span>
                  </button>
                )
              })}
              {working > 0 && (
                <span className="legend-note">
                  <i className="legend-wrench" aria-hidden /> {working} being repaired
                </span>
              )}
            </div>
            {active.length === 0 ? (
              <div className="summary-empty">
                <p>No active potholes yet. Tap the camera button to report the first one.</p>
                {store.kind === 'local' && (reports?.length ?? 0) === 0 && (
                  <button className="btn small" onClick={addSamples} disabled={loadingSamples}>
                    {loadingSamples ? 'Adding…' : 'Add 4 demo reports'}
                  </button>
                )}
              </div>
            ) : (
              <a className="summary-link" href={href.reports()}>
                See all reports
                <span aria-hidden>→</span>
              </a>
            )}
          </>
        )}
      </section>

      <div className="map-tools">
        <button className="icon-btn" onClick={() => map?.zoomIn()} aria-label="Zoom in" title="Zoom in">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
        <button className="icon-btn" onClick={() => map?.zoomOut()} aria-label="Zoom out" title="Zoom out">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M5 12h14" />
          </svg>
        </button>
        <button className="icon-btn" onClick={locateMe} disabled={locating} aria-label="Show my location" title="Show my location">
          <svg viewBox="0 0 24 24" aria-hidden>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          </svg>
        </button>
      </div>
      {locateError && (
        <p className="map-toast" role="alert">
          {locateError}
        </p>
      )}

      {!peek && (
        <a
          className="shutter"
          href={href.capture()}
          aria-label="Report a pothole: open camera"
          // Start loading the camera page and detector as soon as the finger lands.
          onPointerEnter={warmUpCamera}
          onPointerDown={warmUpCamera}
          onFocus={warmUpCamera}
        >
          <span className="shutter-ring" aria-hidden>
            <span className="shutter-core" />
          </span>
          <span className="shutter-caption">Snap a pothole</span>
        </a>
      )}

      {peek && (
        <aside className="peek" aria-labelledby="peek-title">
          <button className="icon-btn peek-close" onClick={closePeek} aria-label="Close">
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
          <img className="peek-photo" src={peek.photoUrl} alt="Reported pothole" />
          <div className="peek-body">
            <div className="peek-tags">
              <ReportBadge r={peek} withScore />
              {peek.status === 'in_progress' && <StatusTag status="in_progress" />}
            </div>
            <h2 id="peek-title">{peek.address ?? coords(peek.lat, peek.lng)}</h2>
            <p className="muted">
              {peek.area ? `Ward ${peek.area.ward} ${peek.area.wardName} · ${corporationName(peek.area.corporation)}` : 'Ward not identified'}
            </p>
            <p className="muted">
              Reported {timeAgo(peek.createdAt)} · {peek.upvotes} {peek.upvotes === 1 ? 'confirmation' : 'confirmations'}
            </p>
            <a className="btn primary" href={href.report(peek.id)}>
              View details and who's responsible
            </a>
          </div>
        </aside>
      )}
    </main>
  )
}
