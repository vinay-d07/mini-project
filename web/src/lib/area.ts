// Which ward / corporation is a point in? Uses the Greater Bengaluru Authority
// ward map (369 wards, 5 city corporations, notified Nov 2025).
// Source: OpenCity via bharatlas.com, CC0. Simplified to ~420 KB (see data/README.md).

export interface AreaInfo {
  ward: string // ward number within its corporation, e.g. "25"
  wardName: string // e.g. "Vinayaka Layout"
  corporation: string // e.g. "West"  ->  "Bengaluru West City Corporation"
  zone: string // e.g. "Rajarajeshwarinagar"
  assembly: string // e.g. "154 - Rajarajeshwarinagar"
}

type Ring = [number, number][]
interface WardFeature {
  properties: { ward: string; name: string; corp: string; zone: string; assembly: string }
  geometry: { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] }
}
export interface WardCollection {
  type: 'FeatureCollection'
  features: WardFeature[]
}

let wardsPromise: Promise<WardCollection> | null = null
export function loadWards(): Promise<WardCollection> {
  wardsPromise ??= fetch('/data/gba-wards.geojson').then((r) => {
    if (!r.ok) throw new Error('ward map failed to load')
    return r.json()
  })
  return wardsPromise
}

function inRing(lng: number, lat: number, ring: Ring): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function inPolygon(lng: number, lat: number, poly: Ring[]): boolean {
  return inRing(lng, lat, poly[0]) && !poly.slice(1).some((hole) => inRing(lng, lat, hole))
}

export function findWard(wards: WardCollection, lat: number, lng: number): WardFeature | null {
  for (const f of wards.features) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
    if (polys.some((p) => inPolygon(lng, lat, p))) return f
  }
  return null
}

/** null when the point is outside Greater Bengaluru (or the map couldn't load). */
export async function lookupArea(lat: number, lng: number): Promise<AreaInfo | null> {
  try {
    const f = findWard(await loadWards(), lat, lng)
    if (!f) return null
    const p = f.properties
    return { ward: p.ward, wardName: p.name, corporation: p.corp, zone: p.zone, assembly: p.assembly }
  } catch {
    return null
  }
}

export const corporationName = (corp: string) => `Bengaluru ${corp} City Corporation`
