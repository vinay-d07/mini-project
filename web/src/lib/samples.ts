// Demo data for local mode only: 4 real pothole photos (Roboflow pothole dataset,
// CC BY 4.0) placed at Bengaluru locations. Detection values are what our model
// produced for each photo. Addresses are marked "(sample)" so they're never
// mistaken for real reports.
import { store } from './store/index.ts'
import { lookupArea } from './area.ts'
import type { SeverityLevel } from './severity.ts'

const SAMPLES: {
  file: string
  lat: number
  lng: number
  address: string
  severity: SeverityLevel
  score: number
  potholeCount: number
  areaPct: number
  confidence: number
}[] = [
  { file: '1.jpg', lat: 12.97195, lng: 77.64115, address: '100 Feet Road, Indiranagar (sample)', severity: 'low', score: 0.26, potholeCount: 1, areaPct: 3.6, confidence: 0.8 },
  { file: '2.jpg', lat: 12.93522, lng: 77.62449, address: '80 Feet Road, Koramangala (sample)', severity: 'low', score: 0.27, potholeCount: 1, areaPct: 3.6, confidence: 0.91 },
  { file: '3.jpg', lat: 12.96982, lng: 77.74998, address: 'Whitefield Main Road, Whitefield (sample)', severity: 'medium', score: 0.38, potholeCount: 1, areaPct: 10.4, confidence: 0.51 },
  { file: '4.jpg', lat: 13.03578, lng: 77.59702, address: 'Bellary Road, Hebbal (sample)', severity: 'medium', score: 0.33, potholeCount: 2, areaPct: 6.7, confidence: 0.44 },
]

export async function loadSampleReports() {
  for (const s of SAMPLES) {
    const photo = await (await fetch(`/samples/${s.file}`)).blob()
    const { file: _file, ...rest } = s
    void _file
    const area = await lookupArea(rest.lat, rest.lng)
    await store.create({ ...rest, accuracy: 10, area, road: null, photo })
  }
}
