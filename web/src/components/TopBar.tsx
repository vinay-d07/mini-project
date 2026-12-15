import { ArrowUpRight, Camera } from 'lucide-react'
import { href, type Route } from '../lib/router.ts'
import { ADMIN_URL } from '../lib/links.ts'
import BrandMark from './BrandMark.tsx'

export default function TopBar({ route }: { route: Route }) {
  const onMap = route.page === 'home'
  const onReports = route.page === 'reports' || route.page === 'report'
  return (
    <header className="topbar">
      <a className="brand" href={href.home()} aria-label="Pothole Reporter, home">
        <BrandMark />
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
        {/* The repair desk is a separate site for government officials. */}
        <a href={ADMIN_URL} target="_blank" rel="noreferrer" title="Repair desk for government officials (opens in a new tab)">
          Officials
          <ArrowUpRight size={14} aria-hidden />
        </a>
      </nav>
      {route.page === 'report' && (
        <a className="btn small topbar-cta" href={href.capture()}>
          <Camera size={16} aria-hidden />
          Report a pothole
        </a>
      )}
    </header>
  )
}
