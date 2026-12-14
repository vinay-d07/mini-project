import { useEffect, useRef } from 'react'
import { CircleMarker, GeoJSON, MapContainer, TileLayer, Tooltip, useMap } from 'react-leaflet'
import type { Map as LMap } from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { Report } from '../lib/reports.ts'
import { FIXED_COLOR, SEVERITY_COLOR, SEVERITY_LABEL } from '../lib/format.ts'

const BENGALURU: [number, number] = [12.9716, 77.5946]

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
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
      />
      {outline && (
        <GeoJSON
          key={JSON.stringify(outline.properties)}
          data={outline}
          style={{ color: '#1d4ed8', weight: 2, fillColor: '#1d4ed8', fillOpacity: 0.06, dashArray: '6 4' }}
          interactive={false}
        />
      )}
      <Controller reports={reports} selected={selected} fitToReports={fitToReports} onMapReady={onMapReady} />
      {reports.map((r) => {
        const color = r.status === 'fixed' ? FIXED_COLOR : SEVERITY_COLOR[r.severity]
        const isSel = r.id === selectedId
        const label = `${r.status === 'fixed' ? 'Fixed' : SEVERITY_LABEL[r.severity]}: ${r.address ?? 'pothole'}`
        return (
          <CircleMarker
            key={r.id}
            center={[r.lat, r.lng]}
            radius={(isSel ? 11 : 8) + Math.min(r.upvotes - 1, 6)}
            pathOptions={{
              color: isSel ? '#0b1020' : '#ffffff',
              weight: isSel ? 3 : 2,
              fillColor: color,
              fillOpacity: 0.95,
            }}
            eventHandlers={onSelect ? { click: () => onSelect(r.id) } : undefined}
            interactive={!!onSelect}
          >
            {onSelect && <Tooltip direction="top" offset={[0, -8]}>{label}</Tooltip>}
          </CircleMarker>
        )
      })}
    </MapContainer>
  )
}
