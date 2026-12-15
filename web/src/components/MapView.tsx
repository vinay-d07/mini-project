import { memo, useEffect, useRef } from 'react'
import { GeoJSON, MapContainer, Marker, TileLayer, Tooltip, useMap } from 'react-leaflet'
import L, { type Map as LMap } from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Report } from '../lib/reports.ts'
import { FIXED_COLOR, SEVERITY_COLOR, SEVERITY_LABEL } from '../lib/format.ts'
import type { SeverityLevel } from '../lib/severity.ts'

const BENGALURU: [number, number] = [12.9716, 77.5946]

// ---- Pins -------------------------------------------------------------------
// A teardrop pin in the severity colour with a letter (H / M / L / ?), so the
// severity is readable without colour. A blue spanner badge = repair in progress.
// Icons are cached: hundreds of pins share a handful of icon objects.
const GLYPH: Record<SeverityLevel, string> = { high: 'H', medium: 'M', low: 'L', none: '?' }
const iconCache = new Map<string, L.DivIcon>()

function pinIcon(r: Report, selected: boolean): L.DivIcon {
  const fixed = r.status === 'fixed'
  const working = r.status === 'in_progress'
  const key = `${fixed ? 'fixed' : r.severity}|${working}|${selected}`
  let icon = iconCache.get(key)
  if (!icon) {
    const color = fixed ? FIXED_COLOR : SEVERITY_COLOR[r.severity]
    const glyph = fixed ? '✓' : GLYPH[r.severity]
    const badge = working
      ? `<circle cx="23" cy="6" r="5.5" fill="#2563eb" stroke="#fff" stroke-width="1.5"/>
         <path d="M21 8.2l3.2-3.2M23.4 4.4a1.5 1.5 0 1 0 1.4 1.4" stroke="#fff" stroke-width="1.3" fill="none" stroke-linecap="round"/>`
      : ''
    icon = L.divIcon({
      className: `pin${selected ? ' pin-selected' : ''}${r.severity === 'high' && !fixed ? ' pin-high' : ''}`,
      html: `<svg viewBox="0 0 30 38" width="30" height="38" aria-hidden="true">
        <path d="M15 37C15 37 3 24.6 3 15.2A12 12 0 0 1 27 15.2C27 24.6 15 37 15 37Z" fill="${color}" stroke="#fff" stroke-width="2"/>
        <text x="15" y="19.6" text-anchor="middle" font-size="12" font-weight="700" fill="#fff" font-family="'Inter Variable',system-ui,sans-serif">${glyph}</text>
        ${badge}
      </svg>`,
      iconSize: [30, 38],
      iconAnchor: [15, 37],
      tooltipAnchor: [0, -34],
    })
    iconCache.set(key, icon)
  }
  return icon
}

const Pin = memo(function Pin({
  r,
  selected,
  onSelect,
}: {
  r: Report
  selected: boolean
  onSelect?: (id: string) => void
}) {
  const label = `${r.status === 'fixed' ? 'Fixed' : SEVERITY_LABEL[r.severity]}${
    r.status === 'in_progress' ? ', repair in progress' : ''
  }: ${r.address ?? 'pothole'}`
  return (
    <Marker
      position={[r.lat, r.lng]}
      icon={pinIcon(r, selected)}
      // Worse potholes draw on top of milder ones nearby; the selected pin above all.
      zIndexOffset={selected ? 1000 : r.severity === 'high' ? 300 : r.severity === 'medium' ? 200 : 100}
      eventHandlers={onSelect ? { click: () => onSelect(r.id) } : undefined}
      interactive={!!onSelect}
      keyboard={!!onSelect}
      title={onSelect ? label : undefined}
      alt={label}
    >
      {onSelect && (
        <Tooltip direction="top" opacity={1}>
          {label}
        </Tooltip>
      )}
    </Marker>
  )
})

// ---- Map --------------------------------------------------------------------
interface Props {
  reports: Report[]
  selectedId?: string | null
  onSelect?: (id: string) => void
  /** Zoom to fit all reports on first load (home). */
  fitToReports?: boolean
  /** Fixed view for a single report (detail page). */
  focus?: { lat: number; lng: number; zoom: number }
  /** Ward outline to draw (detail page). */
  outline?: GeoJSON.Feature | null
  interactive?: boolean
  onMapReady?: (map: LMap) => void
  className?: string
}

function Controller({ reports, selected, fitToReports, onMapReady }: {
  reports: Report[]
  selected: Report | undefined
  fitToReports?: boolean
  onMapReady?: (map: LMap) => void
}) {
  const map = useMap()
  const fitted = useRef(false)

  useEffect(() => {
    onMapReady?.(map)
  }, [map, onMapReady])

  useEffect(() => {
    if (!fitToReports || fitted.current || reports.length === 0 || selected) return
    fitted.current = true
    if (reports.length === 1) map.setView([reports[0].lat, reports[0].lng], 15)
    else map.fitBounds(reports.map((r) => [r.lat, r.lng] as [number, number]), { padding: [60, 60], maxZoom: 15 })
  }, [map, reports, selected, fitToReports])

  const selectedId = selected?.id
  useEffect(() => {
    if (!selected) return
    fitted.current = true
    const zoom = Math.max(map.getZoom(), 16)
    // On phones the preview is a bottom sheet: aim the map lower so the pin sits above it.
    const offsetY = window.matchMedia('(max-width: 767.98px)').matches ? map.getSize().y * 0.25 : 0
    const target = map.unproject(map.project([selected.lat, selected.lng], zoom).add([0, offsetY]), zoom)
    map.flyTo(target, zoom, { duration: 0.5 })
  }, [map, selectedId]) // eslint-disable-line react-hooks/exhaustive-deps

  return null
}

export default function MapView({
  reports,
  selectedId = null,
  onSelect,
  fitToReports = false,
  focus,
  outline,
  interactive = true,
  onMapReady,
  className = '',
}: Props) {
  const selected = reports.find((r) => r.id === selectedId)
  return (
    <MapContainer
      center={focus ? [focus.lat, focus.lng] : BENGALURU}
      zoom={focus?.zoom ?? 12}
      className={`map ${className}`}
      zoomControl={false}
      scrollWheelZoom={interactive}
      dragging={interactive}
      doubleClickZoom={interactive}
      touchZoom={interactive}
      keyboard={interactive}
      attributionControl
    >
      <TileLayer
        // Free OpenStreetMap tiles, toned down to near-grey in App.css so the coloured pins stand out.
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
        // Fewer tile requests while panning/zooming on phones.
        updateWhenZooming={false}
        keepBuffer={3}
      />
      {outline && (
        <GeoJSON
          key={JSON.stringify(outline.properties)}
          data={outline}
          style={{ color: '#2563eb', weight: 2, fillColor: '#2563eb', fillOpacity: 0.06, dashArray: '6 4' }}
          interactive={false}
        />
      )}
      <Controller reports={reports} selected={selected} fitToReports={fitToReports} onMapReady={onMapReady} />
      {reports.map((r) => (
        <Pin key={r.id} r={r} selected={r.id === selectedId} onSelect={onSelect} />
      ))}
    </MapContainer>
  )
}
