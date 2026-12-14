import { href, type Route } from '../lib/router.ts'

export default function TopBar({ route }: { route: Route }) {
  const onMap = route.page === 'home'
  const onReports = route.page === 'reports' || route.page === 'report'
  return (
    <header className="topbar">
      <a className="brand" href={href.home()} aria-label="Pothole Reporter, home">
        <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="8" fill="var(--accent)" />
          <ellipse cx="16" cy="19" rx="10" ry="5.5" fill="#0b1f5c" />
          <ellipse cx="16" cy="18.2" rx="7" ry="3.4" fill="#020617" />
          <path d="M16 5v6" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
        <span className="brand-text">
          <strong>Pothole Reporter</strong>
          <span>Bengaluru</span>
        </span>
      </a>
      <nav className="nav" aria-label="Main">
        <a href={href.home()} aria-current={onMap ? 'page' : undefined}>
          Map
        </a>
        <a href={href.reports()} aria-current={onReports ? 'page' : undefined}>
          Reports
        </a>
      </nav>
      {route.page === 'report' && (
        <a className="btn primary topbar-cta" href={href.capture()}>
          Report a pothole
        </a>
      )}
    </header>
  )
}
