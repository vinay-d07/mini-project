import { useEffect } from 'react'
import TopBar from './components/TopBar.tsx'
import HomePage from './pages/HomePage.tsx'
import CapturePage from './pages/CapturePage.tsx'
import ReportsPage from './pages/ReportsPage.tsx'
import ReportDetailPage from './pages/ReportDetailPage.tsx'
import { useRoute } from './lib/router.ts'
import { loadModel } from './lib/detector.ts'
import './App.css'

export default function App() {
  const route = useRoute()

  // Warm up the detector in the background so the camera is ready when tapped.
  useEffect(() => {
    void loadModel().catch(() => undefined)
  }, [])

  // Scroll to top on page change (not when peeking a pin on the map).
  const pageKey = route.page === 'report' ? `report/${route.id}` : route.page
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pageKey])

  if (route.page === 'capture') return <CapturePage />

  return (
    <div className={`app ${route.page === 'home' ? 'app-map' : ''}`}>
      <TopBar route={route} />
      {route.page === 'home' && <HomePage peekId={route.id} />}
      {route.page === 'reports' && <ReportsPage />}
      {route.page === 'report' && <ReportDetailPage key={route.id} id={route.id} />}
    </div>
  )
}
