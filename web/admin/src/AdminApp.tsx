// Admin app (separate site, port 3001 in development): the repair desk for officials.
import { useEffect, useState } from 'react'
import { store } from '../../src/lib/store/index.ts'
import { navigate } from '../../src/lib/router.ts'
import { CLIENT_URL } from '../../src/lib/links.ts'
import type { Official } from '../../src/lib/reports.ts'
import AuthPage from './AuthPage.tsx'
import Desk from './Desk.tsx'
import { adminHref, useAdminRoute } from './route.ts'
import BrandMark from '../../src/components/BrandMark.tsx'
import { ArrowUpRight, LogOut } from 'lucide-react'

export default function AdminApp() {
  const route = useAdminRoute()
  // undefined = still checking the saved session
  const [official, setOfficial] = useState<Official | null | undefined>(undefined)

  useEffect(() => {
    store.getOfficial().then(setOfficial, () => setOfficial(null))
  }, [])

  async function signOut() {
    await store.signOut()
    setOfficial(null)
    navigate(adminHref('queue'), { replace: true })
  }

  return (
    <div className="app admin-app">
      <header className="topbar">
        <a className="brand" href={adminHref('queue')} aria-label="Repair desk, home">
          <BrandMark tone="dark" />
          <span className="brand-text">
            <strong>Repair desk</strong>
            <span>Pothole Reporter for officials</span>
          </span>
        </a>
        <div className="admin-user">
          {official && (
            <span className="admin-who">
              <strong>{official.name}</strong>
              <span>
                {official.department}
                {store.kind === 'local' && ' · demo'}
              </span>
            </span>
          )}
          <a className="btn small ghost" href={CLIENT_URL} target="_blank" rel="noreferrer" title="Opens in a new tab">
            Citizen app
            <ArrowUpRight size={16} aria-hidden />
          </a>
          {official && (
            <button className="btn small sign-out" onClick={signOut} aria-label="Sign out" title="Sign out">
              <LogOut size={15} aria-hidden />
              <span className="hide-sm">Sign out</span>
            </button>
          )}
        </div>
      </header>

      {official === undefined && (
        <main className="page" aria-busy="true">
          <div className="skeleton skeleton-title" />
          <div className="skeleton skeleton-block" />
        </main>
      )}
      {official === null && <AuthPage onSignedIn={setOfficial} />}
      {official && <Desk official={official} view={route.view} openId={route.id} />}
    </div>
  )
}
