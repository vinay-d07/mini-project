import { STATUS_LABEL, type Report, type ReportStatus } from '../lib/reports.ts'
import { SEVERITY_LABEL } from '../lib/format.ts'
import type { SeverityLevel } from '../lib/severity.ts'

/** Status shown as coloured dot + words (never colour alone). */
export function SeverityBadge({ level, fixed = false, score }: { level: SeverityLevel; fixed?: boolean; score?: number }) {
  const cls = fixed ? 'fixed' : level
  const label = fixed ? 'Fixed' : level === 'none' ? SEVERITY_LABEL.none : `${SEVERITY_LABEL[level]} severity`
  return (
    <span className={`sev sev-${cls}`}>
      <span className="sev-dot" aria-hidden />
      {label}
      {score !== undefined && !fixed && level !== 'none' && <span className="sev-score">{Math.round(score * 100)}/100</span>}
    </span>
  )
}

/** Severity while the pothole is on the road; Fixed / Rejected once it's closed. */
export function ReportBadge({ r, withScore = false }: { r: Report; withScore?: boolean }) {
  if (r.status === 'rejected') {
    return (
      <span className="sev sev-none">
        <span className="sev-dot" aria-hidden />
        Rejected
      </span>
    )
  }
  return <SeverityBadge level={r.severity} fixed={r.status === 'fixed'} score={withScore ? r.score : undefined} />
}

/** Small workflow tag: "Reported", "Repair in progress", "Fixed", "Rejected". */
export function StatusTag({ status }: { status: ReportStatus }) {
  return <span className={`tag tag-${status}`}>{STATUS_LABEL[status]}</span>
}
