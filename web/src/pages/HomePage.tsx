// Pattern 4 — Dashboard / Overview. A read-only glance: where are the active
// potholes in Bengaluru right now? Actions link out (capture, report detail).
import { useCallback, useEffect, useState } from 'react'
import type { Map as LMap } from 'leaflet'
import MapView from '../components/MapView.tsx'
import { ReportBadge } from '../components/Severity.tsx'
import { useReports } from '../lib/useReports.ts'
import { href, navigate } from '../lib/router.ts'
import { coords, timeAgo } from '../lib/format.ts'
import { corporationName } from '../lib/area.ts'
import { store } from '../lib/store/index.ts'
import { loadSampleReports } from '../lib/samples.ts'
import { getLocation } from '../lib/geo.ts'

export default function HomePage({ peekId }: { peekId: string | null }) {
  const { reports, error, refresh } = useReports()
  const [map, setMap] = useState<LMap | null>(null)
  const [locating, setLocating] = useState(false)
  const [locateError, setLocateError] = useState<string | null>(null)
  const [loadingSamples, setLoadingSamples] = useState(false)

  const active = (reports ?? []).filter((r) => r.status === 'active')
  const peek = active.find((r) => r.id === peekId)
  const high = active.filter((r) => r.severity === 'high').length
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
      <MapView reports={active} selectedId={peekId} onSelect={select} fitToReports onMapReady={setMap} className="home-map" />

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
            <div className="map-legend" aria-label="Map legend">
              <span>
                <i style={{ background: 'var(--sev-high)' }} /> High
              </span>
              <span>
                <i style={{ background: 'var(--sev-medium)' }} /> Medium
              </span>
              <span>
                <i style={{ background: 'var(--sev-low)' }} /> Low
              </span>
              <span>
                <i style={{ background: 'var(--sev-none)' }} /> Unverified
              </span>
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
        <a className="shutter" href={href.capture()} aria-label="Report a pothole: open camera">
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
            <ReportBadge r={peek} withScore />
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
