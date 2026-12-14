import { useEffect, useState } from 'react'

// Hash routes work on any free static host (no server rewrites needed).
//   #/                 home: map of active potholes
//   #/capture          camera → review → submit
//   #/reports          list of all reports
//   #/reports/<id>     one report
// The officials' repair desk is a separate app (admin/, port 3001).
export type Route =
  | { page: 'home'; id: string | null } // id = report peeked on the map
  | { page: 'capture' }
  | { page: 'reports' }
  | { page: 'report'; id: string }

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/'
  let m: RegExpMatchArray | null
  if ((m = path.match(/^\/reports\/([\w-]+)/))) return { page: 'report', id: m[1] }
  if (path.startsWith('/reports')) return { page: 'reports' }
  if (path.startsWith('/capture')) return { page: 'capture' }
  if ((m = path.match(/^\/map\/([\w-]+)/))) return { page: 'home', id: m[1] }
  return { page: 'home', id: null }
}

export const href = {
  home: () => '#/',
  peek: (id: string) => `#/map/${id}`,
  capture: () => '#/capture',
  reports: () => '#/reports',
  report: (id: string) => `#/reports/${id}`,
}

export function navigate(hash: string, { replace = false } = {}) {
  if (replace) {
    history.replaceState(null, '', hash)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  } else {
    location.hash = hash
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(location.hash))
  useEffect(() => {
    const on = () => setRoute(parseRoute(location.hash))
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}
