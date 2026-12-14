// Pattern 3 — Form (wizard): step 1 camera, step 2 review & submit.
import { useEffect, useRef, useState } from 'react'
import {
  analyseCanvas,
  analysePhoto,
  captureFrame,
  detectLive,
  drawOverlay,
  loadModel,
  type AnalysedPhoto,
} from '../lib/detector.ts'
import { getLocation, type GeoFix } from '../lib/geo.ts'
import { reverseGeocode, type PlaceInfo } from '../lib/address.ts'
import { corporationName, lookupArea, type AreaInfo } from '../lib/area.ts'
import { findAuthority } from '../lib/authority.ts'
import { store } from '../lib/store/index.ts'
import { href, navigate } from '../lib/router.ts'
import { announceReportsChanged } from '../lib/useReports.ts'
import { SeverityBadge } from '../components/Severity.tsx'
import ConfirmDialog from '../components/ConfirmDialog.tsx'

type Cam = { state: 'starting' } | { state: 'live' } | { state: 'unavailable'; reason: string }
type Geo = { state: 'locating' } | { state: 'ok'; fix: GeoFix } | { state: 'error'; message: string }
type Place = { state: 'idle' | 'loading' } | { state: 'ok'; place: PlaceInfo; area: AreaInfo | null }

export default function CapturePage() {
  const [step, setStep] = useState<'camera' | 'review'>('camera')
  const [cam, setCam] = useState<Cam>({ state: 'starting' })
  const [modelReady, setModelReady] = useState(false)
  const [liveCount, setLiveCount] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [analysis, setAnalysis] = useState<AnalysedPhoto | null>(null)
  const [geo, setGeo] = useState<Geo>({ state: 'locating' })
  const [place, setPlace] = useState<Place>({ state: 'idle' })
  const [saving, setSaving] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  const videoRef = useRef<HTMLVideoElement>(null)
  const liveRef = useRef<HTMLCanvasElement>(null)
  const photoRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const nativeCamRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    loadModel().then(
      () => setModelReady(true),
      () => setError('The pothole detector could not load. Check your connection and reload.'),
    )
  }, [])

  // GPS starts as soon as the camera opens, so a fix is usually ready by review time.
  function locate() {
    setGeo({ state: 'locating' })
    getLocation().then(
      (fix) => setGeo({ state: 'ok', fix }),
      (e: Error) => setGeo({ state: 'error', message: e.message }),
    )
  }
  useEffect(locate, [])

  // Camera stream (rear camera) while on step 1.
  useEffect(() => {
    if (step !== 'camera') return
    let cancelled = false
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCam({ state: 'unavailable', reason: 'This browser cannot open the camera here.' })
        return
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        })
        if (cancelled) return stream.getTracks().forEach((t) => t.stop())
        streamRef.current = stream
        const v = videoRef.current!
        v.srcObject = stream
        await v.play()
        setCam({ state: 'live' })
      } catch (e) {
        const name = (e as DOMException).name
        setCam({
          state: 'unavailable',
          reason:
            name === 'NotAllowedError'
              ? 'Camera permission is off. Allow camera access for this site, or use your phone’s camera app.'
              : 'No camera found. Use your phone’s camera app or choose a photo.',
        })
      }
    }
    void start()
    return () => {
      cancelled = true
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
  }, [step])

  // Live detection: outline potholes in the viewfinder a few times per second.
  useEffect(() => {
    if (step !== 'camera' || cam.state !== 'live' || !modelReady) return
    let stop = false
    ;(async () => {
      while (!stop) {
        const v = videoRef.current
        const c = liveRef.current
        if (v && c && v.readyState >= 2 && v.videoWidth) {
          try {
            const { result, width, height } = await detectLive(v)
            if (stop) break
            c.width = width
            c.height = height
            const ctx = c.getContext('2d')!
            ctx.clearRect(0, 0, width, height)
            ctx.lineWidth = Math.max(2, width / 160)
            ctx.strokeStyle = '#facc15'
            for (const d of result.detections) {
              const [x1, y1, x2, y2] = d.box
              ctx.beginPath()
              ctx.roundRect(x1, y1, x2 - x1, y2 - y1, 10)
              ctx.stroke()
            }
            setLiveCount(result.detections.length)
          } catch {
            /* a dropped frame is fine */
          }
        }
        await new Promise((r) => setTimeout(r, 150))
      }
    })()
    return () => {
      stop = true
    }
  }, [step, cam.state, modelReady])

  // Address + ward lookup once we have both a photo and a GPS fix.
  const fix = geo.state === 'ok' ? geo.fix : null
  useEffect(() => {
    if (step !== 'review' || !fix) return
    let cancelled = false
    setPlace({ state: 'loading' })
    Promise.all([reverseGeocode(fix.lat, fix.lng), lookupArea(fix.lat, fix.lng)]).then(([p, area]) => {
      if (!cancelled) setPlace({ state: 'ok', place: p, area })
    })
    return () => {
      cancelled = true
    }
  }, [step, fix])

  useEffect(() => {
    if (step === 'review' && analysis && photoRef.current) drawOverlay(photoRef.current, analysis)
  }, [step, analysis])

  async function review(work: Promise<AnalysedPhoto>) {
    setBusy(true)
    setError(null)
    try {
      setAnalysis(await work)
      setStep('review')
    } catch (e) {
      console.error(e)
      setError('Could not analyse this photo. Try again.')
    } finally {
      setBusy(false)
    }
  }

  function shoot() {
    const v = videoRef.current
    if (!v || !v.videoWidth) return
    const frame = captureFrame(v)
    void review(analyseCanvas(frame))
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (f) void review(analysePhoto(f))
  }

  function retake() {
    setAnalysis(null)
    setPlace({ state: 'idle' })
    setLiveCount(0)
    setCam({ state: 'starting' })
    setStep('camera')
  }

  async function submit() {
    if (!analysis || !fix) return
    setSaving(true)
    setError(null)
    try {
      const photo = await new Promise<Blob>((res, rej) =>
        analysis.canvas.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), 'image/jpeg', 0.82),
      )
      const info = place.state === 'ok' ? place : { place: await reverseGeocode(fix.lat, fix.lng), area: await lookupArea(fix.lat, fix.lng) }
      const s = analysis.severity
      const { report, merged } = await store.create({
        lat: fix.lat,
        lng: fix.lng,
        accuracy: fix.accuracy,
        address: info.place.address,
        road: info.place.road,
        area: info.area,
        photo,
        severity: s.level,
        score: s.score,
        potholeCount: s.potholeCount,
        areaPct: s.totalAreaPct,
        confidence: s.confidence,
      })
      sessionStorage.setItem('flash', merged ? `merged:${report.upvotes}` : 'new')
      announceReportsChanged()
      navigate(href.report(report.id), { replace: true })
    } catch (e) {
      console.error(e)
      setError("The report couldn't be sent. Check your connection and tap Submit again.")
      setSaving(false)
    }
  }

  const fileInputs = (
    <>
      <input ref={galleryRef} type="file" accept="image/*" hidden onChange={onFile} />
      <input ref={nativeCamRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
    </>
  )

  /* ---------- Step 1: camera ---------- */
  if (step === 'camera') {
    return (
      <main className="camera" aria-label="Take a photo of the pothole">
        {fileInputs}
        <video ref={videoRef} className="camera-video" playsInline muted aria-hidden />
        <canvas ref={liveRef} className="camera-live" aria-hidden />

        <div className="camera-top">
          <a className="cam-btn" href={href.home()} aria-label="Close camera">
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </a>
          <p className="cam-hint" role="status">
            {busy
              ? 'Checking the photo…'
              : !modelReady
                ? 'Loading detector…'
                : cam.state === 'live'
                  ? liveCount > 0
                    ? `Pothole in view${liveCount > 1 ? ` (${liveCount})` : ''}. Tap to capture`
                    : 'Point at the pothole from standing height'
                  : cam.state === 'starting'
                    ? 'Opening camera…'
                    : 'Camera unavailable'}
          </p>
          <span className={`cam-gps ${geo.state}`} title="GPS">
            {geo.state === 'ok' ? `GPS ±${Math.round(geo.fix.accuracy)} m` : geo.state === 'locating' ? 'GPS…' : 'No GPS'}
          </span>
        </div>

        {cam.state === 'unavailable' && (
          <div className="camera-fallback">
            <h1>Use your camera app instead</h1>
            <p>{cam.reason}</p>
            <button className="btn primary" onClick={() => nativeCamRef.current?.click()} disabled={busy || !modelReady}>
              Open camera app
            </button>
            <button className="btn on-dark" onClick={() => galleryRef.current?.click()} disabled={busy || !modelReady}>
              Choose a photo
            </button>
          </div>
        )}

        {error && (
          <p className="cam-error" role="alert">
            {error}
          </p>
        )}

        <div className="camera-bottom">
          <button className="cam-btn" onClick={() => galleryRef.current?.click()} disabled={busy || !modelReady} aria-label="Choose a photo from gallery">
            <svg viewBox="0 0 24 24" aria-hidden>
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="M3 16l5-5 4 4 3-3 6 6" />
              <circle cx="16" cy="9" r="1.5" />
            </svg>
          </button>
          <button
            className={`shutter-btn ${liveCount > 0 ? 'found' : ''}`}
            onClick={shoot}
            disabled={busy || !modelReady || cam.state !== 'live'}
            aria-label="Take photo"
          >
            <span className="shutter-core" />
          </button>
          <span className="cam-spacer" aria-hidden />
        </div>
      </main>
    )
  }

  /* ---------- Step 2: review ---------- */
  const sev = analysis!.severity
  const area = place.state === 'ok' ? place.area : null
  const authority = place.state === 'ok' ? findAuthority(place.place.road, place.area) : null

  return (
    <main className="form-page" aria-labelledby="review-title">
      <div className="form-head">
        <button className="icon-btn" onClick={() => setConfirmDiscard(true)} aria-label="Discard and close">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <div>
          <p className="eyebrow">Step 2 of 2</p>
          <h1 id="review-title">Review your report</h1>
        </div>
      </div>

      <div className="form-body">
        <canvas ref={photoRef} className="review-photo" aria-label="Your photo with detected potholes outlined" />

        <section className="field-group" aria-labelledby="sev-h">
          <h2 id="sev-h">Severity</h2>
          <SeverityBadge level={sev.level} score={sev.score} />
          {sev.level !== 'none' ? (
            <dl className="facts">
              <div>
                <dt>Potholes in photo</dt>
                <dd>{sev.potholeCount}</dd>
              </div>
              <div>
                <dt>Share of photo</dt>
                <dd>{sev.totalAreaPct.toFixed(1)}%</dd>
              </div>
              <div>
                <dt>AI confidence</dt>
                <dd>{Math.round(sev.confidence * 100)}%</dd>
              </div>
            </dl>
          ) : (
            <p className="help">
              The detector didn’t find a pothole. Shallow ones in shadow are sometimes missed. Retake from another angle, or
              submit anyway and it will be marked “not AI-verified”.
            </p>
          )}
        </section>

        <section className="field-group" aria-labelledby="loc-h">
          <h2 id="loc-h">Location</h2>
          {geo.state === 'locating' && <p>Getting your GPS location…</p>}
          {geo.state === 'error' && (
            <p className="error-text">
              {geo.message}{' '}
              <button className="link" onClick={locate}>
                Try again
              </button>
            </p>
          )}
          {geo.state === 'ok' && (
            <>
              <p className="strong">
                {place.state === 'ok' ? (place.place.address ?? 'Address not found') : 'Looking up the address…'}
              </p>
              <p className="muted">
                {geo.fix.lat.toFixed(5)}, {geo.fix.lng.toFixed(5)} · accurate to {Math.round(geo.fix.accuracy)} m
              </p>
              {place.state === 'ok' && (
                <p className="muted">
                  {area ? `Ward ${area.ward} ${area.wardName} · ${corporationName(area.corporation)}` : 'Outside Greater Bengaluru wards'}
                </p>
              )}
            </>
          )}
        </section>

        {authority && (
          <section className="field-group" aria-labelledby="resp-h">
            <h2 id="resp-h">Responsible for this road</h2>
            <p className="strong">{authority.name}</p>
            <p className="muted">{authority.role}</p>
          </section>
        )}

        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="form-actions">
        <button className="btn" onClick={retake} disabled={saving}>
          Retake
        </button>
        <button className="btn primary" onClick={submit} disabled={saving || !fix}>
          {saving ? 'Submitting…' : sev.level === 'none' ? 'Submit anyway' : 'Submit report'}
        </button>
      </div>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard this pothole photo?"
        body="The photo and its analysis will be lost. Nothing has been reported yet."
        confirmLabel="Discard photo"
        tone="danger"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => navigate(href.home())}
      />
    </main>
  )
}
