import type { Report } from '../lib/reports.ts'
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

export function ReportBadge({ r, withScore = false }: { r: Report; withScore?: boolean }) {
  return <SeverityBadge level={r.severity} fixed={r.status === 'fixed'} score={withScore ? r.score : undefined} />
}
