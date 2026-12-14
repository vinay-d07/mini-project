import { Suspense, lazy, useEffect } from 'react'
import TopBar from './components/TopBar.tsx'
import HomePage from './pages/HomePage.tsx'
import { useRoute } from './lib/router.ts'
import { loadCapturePage, warmUpWhenIdle } from './lib/warmup.ts'
import './App.css'

// Only the map (home) is in the first download. Other pages load when opened,
// so the first screen appears fast, especially on phones.
const CapturePage = lazy(loadCapturePage)
const ReportsPage = lazy(() => import('./pages/ReportsPage.tsx'))
const ReportDetailPage = lazy(() => import('./pages/ReportDetailPage.tsx'))

function PageLoading() {
  return (
    <main className="page" aria-busy="true">
      <div className="skeleton skeleton-title" />
      <div className="skeleton skeleton-line" />
      <div className="skeleton skeleton-block" />
    </main>
  )
}

export default function App() {
  const route = useRoute()

  // Prefetch the camera page and detector in the background once the map has loaded.
  useEffect(() => {
    warmUpWhenIdle()
  }, [])

  // Scroll to top on page change (not when peeking a pin on the map or opening a desk panel).
  const pageKey = route.page === 'report' ? `report/${route.id}` : route.page
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pageKey])

  if (route.page === 'capture') {
    return (
      <Suspense fallback={<div className="camera-loading">Opening camera…</div>}>
        <CapturePage />
      </Suspense>
    )
  }

  return (
    <div className={`app ${route.page === 'home' ? 'app-map' : ''}`}>
      <TopBar route={route} />
      {route.page === 'home' && <HomePage peekId={route.id} />}
      <Suspense fallback={<PageLoading />}>
        {route.page === 'reports' && <ReportsPage />}
        {route.page === 'report' && <ReportDetailPage key={route.id} id={route.id} />}
      </Suspense>
    </div>
  )
}
