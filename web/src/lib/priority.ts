// Repair priority for the officials' queue: a simple, explainable 0–100 score.
//   severity      high 50 · medium 30 · low 15 · not verified 5
// + confirmations 5 points per extra person who saw it (max 25)
// + waiting time  1 point per day open (max 25)
import type { Report } from './reports.ts'
import type { SeverityLevel } from './severity.ts'

const SEVERITY_POINTS: Record<SeverityLevel, number> = { high: 50, medium: 30, low: 15, none: 5 }

export const daysOpen = (r: Report, now = Date.now()) => Math.max(0, (now - new Date(r.createdAt).getTime()) / 86400_000)

export interface Priority {
  score: number
  band: 'urgent' | 'high' | 'normal'
  why: string
}

export function priority(r: Report, now = Date.now()): Priority {
  const sev = SEVERITY_POINTS[r.severity]
  const conf = Math.min((r.upvotes - 1) * 5, 25)
  const wait = Math.min(Math.floor(daysOpen(r, now)), 25)
  const score = sev + conf + wait
  return {
    score,
    band: score >= 70 ? 'urgent' : score >= 45 ? 'high' : 'normal',
    why: `Severity ${sev} + confirmations ${conf} + days waiting ${wait}`,
  }
}

export const PRIORITY_LABEL: Record<Priority['band'], string> = { urgent: 'Urgent', high: 'High', normal: 'Normal' }

/** Median of a list of numbers (null when empty). */
export function median(xs: number[]): number | null {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}
