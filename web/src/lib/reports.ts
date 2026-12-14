import type { SeverityLevel } from './severity.ts'
import type { AreaInfo } from './area.ts'
import type { RoadInfo } from './address.ts'

export type ReportStatus = 'active' | 'fixed'

export interface Report {
  id: string
  lat: number
  lng: number
  accuracy: number | null // GPS accuracy in metres
  address: string | null // e.g. "5th Main Road, Indiranagar"
  area: AreaInfo | null // ward / corporation, null outside Greater Bengaluru
  road: RoadInfo | null // road name, class and highway number from OpenStreetMap
  photoUrl: string
  severity: SeverityLevel // 'none' = reported without AI detection
  score: number // 0..1
  potholeCount: number
  areaPct: number
  confidence: number
  aiVerified: boolean
  status: ReportStatus
  upvotes: number // "still there" confirmations, including the first report
  createdAt: string // ISO
  updatedAt: string // last report/upvote/fix
  fixedAt: string | null
}

export interface NewReport {
  lat: number
  lng: number
  accuracy: number | null
  address: string | null
  area: AreaInfo | null
  road: RoadInfo | null
  photo: Blob
  severity: SeverityLevel
  score: number
  potholeCount: number
  areaPct: number
  confidence: number
}

export interface SaveResult {
  report: Report
  /** true if an active pothole already existed within DUPLICATE_RADIUS_M; it was upvoted instead. */
  merged: boolean
}

export interface ReportStore {
  readonly kind: 'local' | 'supabase'
  list(): Promise<Report[]>
  create(input: NewReport): Promise<SaveResult>
  upvote(id: string): Promise<Report>
  markFixed(id: string): Promise<Report>
  /** Live updates from other users (Supabase only). Returns an unsubscribe function. */
  subscribe?(onChange: () => void): () => void
}

/** Two reports closer than this are treated as the same pothole. */
export const DUPLICATE_RADIUS_M = 15

/** Great-circle distance in metres. */
export function distanceM(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(bLat - aLat)
  const dLng = toRad(bLng - aLng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** Higher severity first; used to keep the worse rating when a duplicate is merged. */
export const SEVERITY_RANK: Record<SeverityLevel, number> = { none: 0, low: 1, medium: 2, high: 3 }
