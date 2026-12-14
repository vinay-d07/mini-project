import type { SeverityLevel } from './severity.ts'

export const SEVERITY_LABEL: Record<SeverityLevel, string> = {
  none: 'Not AI-verified',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
}

export const SEVERITY_COLOR: Record<SeverityLevel, string> = {
  high: '#dc2626',
  medium: '#f97316',
  low: '#eab308',
  none: '#71717a',
}
export const FIXED_COLOR = '#16a34a'

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 86400],
  ['month', 30 * 86400],
  ['week', 7 * 86400],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
]

/** "3 days ago", "just now". */
export function timeAgo(iso: string): string {
  const secs = (Date.now() - new Date(iso).getTime()) / 1000
  for (const [unit, s] of UNITS) {
    if (secs >= s) return rtf.format(-Math.floor(secs / s), unit)
  }
  return 'just now'
}

export function coords(lat: number, lng: number) {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`
}
