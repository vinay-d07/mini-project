// Admin app (separate site, port 3001 in development): the repair desk for officials.
import { useEffect, useState } from 'react'
import { store } from '../../src/lib/store/index.ts'
import { navigate } from '../../src/lib/router.ts'
import { CLIENT_URL } from '../../src/lib/links.ts'
import type { Official } from '../../src/lib/reports.ts'
import AuthPage from './AuthPage.tsx'
import Desk from './Desk.tsx'
import { adminHref, useAdminRoute } from './route.ts'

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
          <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden>
            <rect width="32" height="32" rx="8" fill="var(--text-h)" />
            <ellipse cx="16" cy="19" rx="10" ry="5.5" fill="#0b1f5c" />
            <ellipse cx="16" cy="18.2" rx="7" ry="3.4" fill="#020617" />
            <path d="M16 5v6" stroke="var(--l1)" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
          <span className="brand-text">
            <strong>Repair desk</strong>
            <span>Pothole Reporter · Officials</span>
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
          <a className="btn small" href={CLIENT_URL} target="_blank" rel="noreferrer">
            Citizen app<span aria-hidden> ↗</span>
          </a>
          {official && (
            <button className="btn small" onClick={signOut}>
              Sign out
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
