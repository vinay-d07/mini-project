export interface GeoFix {
  lat: number
  lng: number
  accuracy: number // metres
}

/** One high-accuracy GPS reading. Needs HTTPS (or localhost) and the user's permission. */
export function getLocation(timeoutMs = 15000): Promise<GeoFix> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('This browser cannot read GPS location.'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) =>
        reject(
          new Error(
            e.code === e.PERMISSION_DENIED
              ? 'Location permission is off. Allow location for this site to tag the pothole.'
              : 'Could not get a GPS fix. Move to open sky and try again.',
          ),
        ),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 },
    )
  })
}
