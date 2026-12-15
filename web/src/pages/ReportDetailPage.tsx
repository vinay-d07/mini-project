// Pattern 2 — Detail / Record: one pothole. Status + metadata, then tabs.
import { useEffect, useState } from 'react'
import { useReports } from '../lib/useReports.ts'
import { store } from '../lib/store/index.ts'
import { coords, timeAgo } from '../lib/format.ts'
import { href } from '../lib/router.ts'
import { corporationName, findWard, loadWards } from '../lib/area.ts'
import { findAuthority } from '../lib/authority.ts'
import { ReportBadge, StatusTag } from '../components/Severity.tsx'
import RepairTimeline, { fmtDate, useUpdates } from '../components/RepairTimeline.tsx'
import { STATUS_LABEL, isOpen } from '../lib/reports.ts'
import ConfirmDialog from '../components/ConfirmDialog.tsx'
import MapView from '../components/MapView.tsx'
import { ArrowUpRight, ChevronRight } from 'lucide-react'

type Tab = 'overview' | 'responsible'

export default function ReportDetailPage({ id }: { id: string }) {
  const { reports, error, replace } = useReports()
  const [tab, setTab] = useState<Tab>('overview')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [confirmFix, setConfirmFix] = useState(false)
  const [confirmReopen, setConfirmReopen] = useState(false)
  const [flash, setFlash] = useState<string | null>(() => {
    const f = sessionStorage.getItem('flash')
    sessionStorage.removeItem('flash')
    return f
  })
  const [outline, setOutline] = useState<GeoJSON.Feature | null>(null)

  const r = reports?.find((x) => x.id === id)
  const { updates, error: historyError } = useUpdates(r)

  // Draw the ward boundary on the small map.
  const lat = r?.lat
  const lng = r?.lng
  useEffect(() => {
    if (lat === undefined || lng === undefined) return
    let cancelled = false
    loadWards()
      .then((w) => {
        if (!cancelled) setOutline((findWard(w, lat, lng) as unknown as GeoJSON.Feature) ?? null)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [lat, lng])

  if (reports === null) {
    return (
      <main className="page narrow-page">
        <p className={error ? 'error-text' : 'muted'} role={error ? 'alert' : 'status'}>
          {error ?? 'Loading report…'}
        </p>
      </main>
    )
  }
  if (!r) {
    return (
      <main className="page narrow-page">
        <nav className="crumbs" aria-label="Breadcrumb">
          <a href={href.reports()}>Reports</a>
        </nav>
        <h1>Report not found</h1>
        <p className="muted">It may have been removed, or the link is from another device in demo mode.</p>
        <a className="btn" href={href.reports()}>
          Back to all reports
        </a>
      </main>
    )
  }

  // The latest official "repaired" update with a photo gives the before/after pair.
  const afterPhoto = r.status === 'fixed' ? [...(updates ?? [])].reverse().find((u) => u.action === 'fixed' && u.photoUrl) : undefined
  const rejection = r.status === 'rejected' ? [...(updates ?? [])].reverse().find((u) => u.action === 'rejected') : undefined
  const title = r.address ?? `Pothole at ${coords(r.lat, r.lng)}`
  const authority = findAuthority(r.road, r.area)

  async function upvote() {
    setBusy(true)
    setActionError(null)
    try {
      replace(await store.upvote(id))
      setFlash('upvoted')
    } catch {
      setActionError("Your confirmation couldn't be saved. Try again.")
    } finally {
      setBusy(false)
    }
  }
  async function markFixed() {
    setBusy(true)
    setActionError(null)
    try {
      replace(await store.markFixed(id))
      setConfirmFix(false)
      setFlash('fixed')
    } catch {
      setActionError("Couldn't update the status. Try again.")
    } finally {
      setBusy(false)
    }
  }
  async function reopen() {
    setBusy(true)
    setActionError(null)
    try {
      replace(await store.reopen(id))
      setConfirmReopen(false)
      setFlash('reopened')
    } catch {
      setActionError("Couldn't reopen the report. Try again.")
    } finally {
      setBusy(false)
    }
  }

  const flashText =
    flash === 'new'
      ? 'Pothole reported. It’s now on the map.'
      : flash?.startsWith('merged:')
        ? `This pothole was already reported. Your report was added as a confirmation (${flash.split(':')[1]} in total).`
        : flash === 'upvoted'
          ? 'Thanks. Your confirmation was added.'
          : flash === 'fixed'
            ? 'Marked as fixed.'
            : flash === 'reopened'
              ? 'Reopened. The pothole is back on the map and in the officials’ queue.'
              : null

  return (
    <main className="page detail" aria-labelledby="detail-title">
      <nav className="crumbs" aria-label="Breadcrumb">
        <a href={href.reports()}>Reports</a>
        <ChevronRight size={14} aria-hidden />
        <span aria-current="page">{title}</span>
      </nav>

      <header className="page-head">
        <div className="detail-title">
          <h1 id="detail-title">{title}</h1>
          <div className="meta">
            <ReportBadge r={r} withScore />
            {r.status === 'in_progress' && <StatusTag status="in_progress" />}
            <span>{r.area ? `Ward ${r.area.ward} ${r.area.wardName}` : 'Ward not identified'}</span>
            <span>Reported {timeAgo(r.createdAt)}</span>
            <span>
              {r.upvotes} {r.upvotes === 1 ? 'confirmation' : 'confirmations'}
            </span>
          </div>
        </div>
        {r.status === 'fixed' && (
          <div className="head-actions">
            <button className="btn" onClick={() => setConfirmReopen(true)} disabled={busy}>
              Not fixed? Reopen
            </button>
          </div>
        )}
        {isOpen(r) && (
          <div className="head-actions">
            <button className="btn" onClick={() => setConfirmFix(true)} disabled={busy}>
              Mark fixed
            </button>
            <button className="btn primary" onClick={upvote} disabled={busy}>
              Still there
            </button>
          </div>
        )}
      </header>

      {flashText && (
        <p className="banner ok" role="status">
          {flashText}
          <button className="link" onClick={() => setFlash(null)}>
            Dismiss
          </button>
        </p>
      )}
      {actionError && (
        <p className="banner error" role="alert">
          {actionError}
        </p>
      )}

      {rejection && (
        <p className="banner info" role="note">
          Officials rejected this report{rejection.officer ? ` (${rejection.officer})` : ''}: {rejection.note ?? 'no reason given'}.
        </p>
      )}

      <div className="tabs" role="tablist" aria-label="Report sections">
        <button role="tab" id="tab-overview" aria-selected={tab === 'overview'} aria-controls="panel-overview" onClick={() => setTab('overview')}>
          Overview
        </button>
        <button role="tab" id="tab-resp" aria-selected={tab === 'responsible'} aria-controls="panel-resp" onClick={() => setTab('responsible')}>
          Who’s responsible
        </button>
      </div>

      {tab === 'overview' && (
        <section id="panel-overview" role="tabpanel" aria-labelledby="tab-overview" className="detail-grid">
          <div className="detail-main">
            {afterPhoto ? (
              <div className="before-after">
                <figure className="detail-photo">
                  <img src={r.photoUrl} alt={`Pothole at ${title}, before repair`} />
                  <figcaption>Before · {fmtDate(r.createdAt)}</figcaption>
                </figure>
                <figure className="detail-photo">
                  <img src={afterPhoto.photoUrl!} alt={`The same spot after repair`} />
                  <figcaption>After · {fmtDate(afterPhoto.createdAt)}</figcaption>
                </figure>
              </div>
            ) : (
              <figure className="detail-photo">
                <img src={r.photoUrl} alt={`Pothole at ${title}`} />
              </figure>
            )}
            <h2 className="section-title">Repair history</h2>
            <RepairTimeline r={r} updates={updates} error={historyError} />
          </div>
          <div className="detail-side">
            <h2 className="section-title">Assessment</h2>
            <dl className="kv">
              <div>
                <dt>Severity</dt>
                <dd>
                  <ReportBadge r={r} withScore />
                </dd>
              </div>
              <div>
                <dt>AI verified</dt>
                <dd>{r.aiVerified ? 'Yes, pothole detected in the photo' : 'No, reported without detection'}</dd>
              </div>
              {r.aiVerified && (
                <>
                  <div>
                    <dt>Potholes in photo</dt>
                    <dd>{r.potholeCount}</dd>
                  </div>
                  <div>
                    <dt>Share of photo</dt>
                    <dd>{r.areaPct.toFixed(1)}%</dd>
                  </div>
                  <div>
                    <dt>AI confidence</dt>
                    <dd>{Math.round(r.confidence * 100)}%</dd>
                  </div>
                </>
              )}
              <div>
                <dt>Status</dt>
                <dd>{r.status === 'fixed' && r.fixedAt ? `Fixed on ${fmtDate(r.fixedAt)}` : STATUS_LABEL[r.status]}</dd>
              </div>
              <div>
                <dt>First reported</dt>
                <dd>{fmtDate(r.createdAt)}</dd>
              </div>
              <div>
                <dt>Last confirmed</dt>
                <dd>{fmtDate(r.updatedAt)}</dd>
              </div>
            </dl>

            <h2 className="section-title">Location</h2>
            <div className="mini-map">
              <MapView reports={[r]} focus={{ lat: r.lat, lng: r.lng, zoom: 16 }} outline={outline} interactive={false} />
            </div>
            <p className="muted small">
              <span className="mono">{coords(r.lat, r.lng)}</span>
              {r.accuracy ? ` · GPS accurate to ${Math.round(r.accuracy)} m` : ''} ·{' '}
              <a href={`https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lng}#map=18/${r.lat}/${r.lng}`} target="_blank" rel="noreferrer">
                Open in OpenStreetMap
                <ArrowUpRight size={13} aria-hidden />
              </a>
            </p>
          </div>
        </section>
      )}

      {tab === 'responsible' && (
        <section id="panel-resp" role="tabpanel" aria-labelledby="tab-resp" className="resp">
          <div className="resp-main">
            <p className="eyebrow">Most likely responsible</p>
            <h2 className="resp-name">{authority.name}</h2>
            <p className="strong">{authority.role}</p>
            <p className="muted">{authority.basis}</p>
            {authority.contacts.length > 0 && (
              <ul className="contacts">
                {authority.contacts.map((c) => (
                  <li key={c.label}>
                    <span className="muted">{c.label}</span>
                    <a href={c.href} target={c.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer">
                      {c.value}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <h2 className="section-title">Area</h2>
          <dl className="kv">
            <div>
              <dt>Ward</dt>
              <dd>{r.area ? `${r.area.ward} · ${r.area.wardName}` : 'Outside the 369 GBA wards'}</dd>
            </div>
            <div>
              <dt>City corporation</dt>
              <dd>{r.area ? corporationName(r.area.corporation) : '—'}</dd>
            </div>
            <div>
              <dt>Zone</dt>
              <dd>{r.area?.zone ?? '—'}</dd>
            </div>
            <div>
              <dt>Assembly constituency</dt>
              <dd>{r.area?.assembly ?? '—'}</dd>
            </div>
          </dl>

          <h2 className="section-title">Road</h2>
          <dl className="kv">
            <div>
              <dt>Name</dt>
              <dd>{r.road?.name ?? 'Not found in OpenStreetMap'}</dd>
            </div>
            <div>
              <dt>Highway number</dt>
              <dd>{r.road?.ref ?? 'None (city road)'}</dd>
            </div>
            <div>
              <dt>Road class</dt>
              <dd>{r.road?.kind ?? '—'}</dd>
            </div>
          </dl>

          <h2 className="section-title">Contractor</h2>
          <p className="muted">
            Not shown yet. BBMP work orders (OpenCity) list contractors by the old 225-ward numbering, and matching a
            contract to a specific road needs the road name in the work description. The app will only name a
            contractor when that match is exact, to avoid blaming the wrong firm.
          </p>

          <p className="sources small muted">
            Sources: ward map: Greater Bengaluru Authority, 369 wards (Nov 2025), via OpenCity (CC0). Road names and
            highway numbers: © OpenStreetMap contributors. Helplines: GBA 1533, NHAI 1033.
          </p>
        </section>
      )}

      <ConfirmDialog
        open={confirmFix}
        title={`Mark the pothole on ${title} as fixed?`}
        body="It will move to the Fixed list and disappear from the map. Only do this if you’ve seen that it’s repaired."
        confirmLabel="Mark as fixed"
        busy={busy}
        onCancel={() => setConfirmFix(false)}
        onConfirm={markFixed}
      />
      <ConfirmDialog
        open={confirmReopen}
        title={`Reopen the pothole on ${title}?`}
        body="It goes back on the map and into the officials’ work queue. Do this only if you’ve seen it’s still broken or came back."
        confirmLabel="Reopen report"
        busy={busy}
        onCancel={() => setConfirmReopen(false)}
        onConfirm={reopen}
      />
    </main>
  )
}
