import type { SeverityLevel } from './severity.ts'
import type { AreaInfo } from './area.ts'
import type { RoadInfo } from './address.ts'

// active = reported, waiting · in_progress = officials started work
// fixed = repaired · rejected = officials found it isn't a pothole / is a duplicate
export type ReportStatus = 'active' | 'in_progress' | 'fixed' | 'rejected'

/** Still on the road: shown on the map and in the officials' queue. */
export const isOpen = (r: { status: ReportStatus }) => r.status === 'active' || r.status === 'in_progress'

export const STATUS_LABEL: Record<ReportStatus, string> = {
  active: 'Reported',
  in_progress: 'Repair in progress',
  fixed: 'Fixed',
  rejected: 'Rejected',
}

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

/** One entry in a report's repair history. */
export type WorkAction = 'in_progress' | 'fixed' | 'rejected' | 'reopened' | 'note'

export interface WorkUpdate {
  id: string
  reportId: string
  action: WorkAction
  note: string | null
  officer: string | null // null = a citizen (e.g. "Mark fixed" on the public page)
  department: string | null
  costInr: number | null
  photoUrl: string | null // "after" photo
  byOfficial: boolean
  createdAt: string
}

export interface NewWorkUpdate {
  reportId: string
  action: WorkAction
  note: string | null
  costInr: number | null
  photo: Blob | null
}

/** A government official signed in to the repair desk. */
export interface Official {
  name: string
  department: string
  email?: string
}

export interface SignIn {
  email: string
  password: string
}
export interface SignUp extends SignIn {
  name: string // name and designation, e.g. "R. Gowda, AEE"
  department: string
}
/** official = signed in now; null + needsConfirmation = Supabase sent a confirmation email first. */
export interface SignUpResult {
  official: Official | null
  needsConfirmation: boolean
}

export interface ReportStore {
  readonly kind: 'local' | 'supabase'
  list(): Promise<Report[]>
  create(input: NewReport): Promise<SaveResult>
  upvote(id: string): Promise<Report>
  /** A citizen says it's repaired. */
  markFixed(id: string): Promise<Report>
  /** A citizen says a "fixed" pothole is back. */
  reopen(id: string): Promise<Report>
  /** Repair history of one report, oldest first. */
  updates(reportId: string): Promise<WorkUpdate[]>
  /** Live updates from other users (Supabase only). Returns an unsubscribe function. */
  subscribe?(onChange: () => void): () => void

  // Repair desk (officials)
  getOfficial(): Promise<Official | null>
  signIn(input: SignIn): Promise<Official>
  /** Create an official's account (and sign in, unless email confirmation is on). */
  signUp(input: SignUp): Promise<SignUpResult>
  signOut(): Promise<void>
  submitUpdate(input: NewWorkUpdate): Promise<Report>
}

/** Status a report moves to after an action (null = unchanged). */
export const ACTION_STATUS: Record<WorkAction, ReportStatus | null> = {
  in_progress: 'in_progress',
  fixed: 'fixed',
  rejected: 'rejected',
  reopened: 'active',
  note: null,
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
