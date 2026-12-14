import { useEffect, useState } from 'react'

// Admin app hash routes:
//   #/queue            work queue          #/queue/<id>     … with the update panel open
//   #/map              map of the queue    #/map/<id>
//   #/hotspots         ward hotspots
export type View = 'queue' | 'map' | 'hotspots'
export interface AdminRoute {
  view: View
  id: string | null
}

export function parseAdminRoute(hash: string): AdminRoute {
  const m = hash.replace(/^#\/?/, '').match(/^(queue|map|hotspots)(?:\/([\w-]+))?/)
  return m ? { view: m[1] as View, id: m[2] ?? null } : { view: 'queue', id: null }
}

export const adminHref = (view: View, id?: string) => `#/${view}${id ? `/${id}` : ''}`

export function useAdminRoute(): AdminRoute {
  const [route, setRoute] = useState(() => parseAdminRoute(location.hash))
  useEffect(() => {
    const on = () => setRoute(parseAdminRoute(location.hash))
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}
