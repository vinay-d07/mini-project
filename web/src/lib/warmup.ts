// Fast first load: the camera page, onnxruntime (15 MB WebAssembly) and the model (13 MB)
// are NOT part of the first download. They load:
//   - when the user reaches for the camera button (hover / touch / focus), or
//   - in the background once the map is idle, but only on a fast connection without Data Saver.
// After the first time, the service worker serves them from the phone's cache.

let jsStarted = false
let modelStarted = false

export const loadCapturePage = () => import('../pages/CapturePage.tsx')

function prefetchJs() {
  if (jsStarted) return
  jsStarted = true
  void loadCapturePage().catch(() => {
    jsStarted = false
  })
}

/** Load everything the camera needs. Safe to call many times. */
export function warmUpCamera() {
  prefetchJs()
  if (modelStarted) return
  modelStarted = true
  void import('./detector.ts')
    .then((m) => m.loadModel())
    .catch(() => {
      modelStarted = false
    })
}

interface NetworkInfo {
  saveData?: boolean
  effectiveType?: string
}

/** Called once the app has rendered: prefetch quietly when it won't hurt. */
export function warmUpWhenIdle() {
  const net = (navigator as Navigator & { connection?: NetworkInfo }).connection
  const fast = !net || (!net.saveData && net.effectiveType === '4g')
  const idle = (fn: () => void) =>
    'requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 5000 }) : setTimeout(fn, 2000)
  // Let the map tiles and pins load first.
  setTimeout(() => idle(fast ? warmUpCamera : prefetchJs), 2500)
}
