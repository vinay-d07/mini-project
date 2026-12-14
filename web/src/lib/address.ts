// Free reverse geocoding with OpenStreetMap Nominatim (max 1 request/second;
// we call it once per report). zoom=17 snaps to the nearest road, so we also
// get the road's class and highway number (e.g. "NH275") when OSM has one.

export interface RoadInfo {
  name: string | null // "Mysore Road"
  ref: string | null // "NH275", "SH17"
  kind: string | null // OSM highway class: trunk, primary, residential, …
}

export interface PlaceInfo {
  address: string | null // "Mahatma Gandhi Road, Ashokanagar"
  road: RoadInfo | null
}

export async function reverseGeocode(lat: number, lng: number): Promise<PlaceInfo> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&addressdetails=1&namedetails=1&lat=${lat}&lon=${lng}`,
      { headers: { 'Accept-Language': 'en' }, signal: AbortSignal.timeout(8000) },
    )
    if (!res.ok) return { address: null, road: null }
    const j = await res.json()
    const a = j.address ?? {}
    const isRoad = j.category === 'highway'
    const roadName: string | undefined = (isRoad ? j.name : null) || a.road || a.pedestrian
    const area = a.suburb ?? a.neighbourhood ?? a.quarter ?? a.city_district
    const parts = [roadName, area].filter(Boolean)
    return {
      address: parts.length ? parts.join(', ') : (j.display_name ?? null),
      road: roadName || isRoad
        ? { name: roadName ?? null, ref: isRoad ? (j.namedetails?.ref ?? null) : null, kind: isRoad ? j.type : null }
        : null,
    }
  } catch {
    return { address: null, road: null } // offline or rate limited: coordinates are still saved
  }
}
