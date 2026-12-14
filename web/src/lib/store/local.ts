// Stores reports in this browser's IndexedDB. Used when Supabase isn't configured,
// so the app works fully offline for demos. Reports are only visible on this device.
import {
  DUPLICATE_RADIUS_M,
  SEVERITY_RANK,
  distanceM,
  type NewReport,
  type Report,
  type ReportStore,
  type SaveResult,
} from '../reports.ts'

type StoredReport = Omit<Report, 'photoUrl'> & { photo: Blob }

const DB_NAME = 'pothole-reporter'
const STORE = 'reports'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const req = fn(db.transaction(STORE, mode).objectStore(STORE))
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      }),
  )
}

// Object URLs are cached per id so the photo isn't re-created on every list().
const urlCache = new Map<string, string>()
function toReport({ photo, ...r }: StoredReport): Report {
  let url = urlCache.get(r.id)
  if (!url) {
    url = URL.createObjectURL(photo)
    urlCache.set(r.id, url)
  }
  // Reports saved before ward/road lookup existed have no area/road.
  return { ...r, area: r.area ?? null, road: r.road ?? null, photoUrl: url }
}

async function getStored(id: string): Promise<StoredReport> {
  const r = await tx<StoredReport | undefined>('readonly', (s) => s.get(id))
  if (!r) throw new Error('Report not found')
  return r
}

export const localStore: ReportStore = {
  kind: 'local',

  async list() {
    const all = await tx<StoredReport[]>('readonly', (s) => s.getAll())
    return all.map(toReport)
  },

  async create(input: NewReport): Promise<SaveResult> {
    const now = new Date().toISOString()
    const all = await tx<StoredReport[]>('readonly', (s) => s.getAll())
    const dup = all
      .filter((r) => r.status === 'active')
      .map((r) => ({ r, d: distanceM(r.lat, r.lng, input.lat, input.lng) }))
      .filter((x) => x.d <= DUPLICATE_RADIUS_M)
      .sort((a, b) => a.d - b.d)[0]?.r

    if (dup) {
      // Same pothole: count a confirmation and keep the worse rating and newer photo.
      const worse = SEVERITY_RANK[input.severity] > SEVERITY_RANK[dup.severity]
      const merged: StoredReport = {
        ...dup,
        upvotes: dup.upvotes + 1,
        updatedAt: now,
        ...(worse && {
          severity: input.severity,
          score: input.score,
          potholeCount: input.potholeCount,
          areaPct: input.areaPct,
          confidence: input.confidence,
          aiVerified: true,
          photo: input.photo,
        }),
      }
      if (worse) {
        const old = urlCache.get(dup.id)
        if (old) URL.revokeObjectURL(old)
        urlCache.delete(dup.id)
      }
      await tx('readwrite', (s) => s.put(merged))
      return { report: toReport(merged), merged: true }
    }

    const { photo, ...rest } = input
    const stored: StoredReport = {
      ...rest,
      photo,
      id: crypto.randomUUID(),
      aiVerified: input.severity !== 'none',
      status: 'active',
      upvotes: 1,
      createdAt: now,
      updatedAt: now,
      fixedAt: null,
    }
    await tx('readwrite', (s) => s.add(stored))
    return { report: toReport(stored), merged: false }
  },

  async upvote(id) {
    const r = await getStored(id)
    const next = { ...r, upvotes: r.upvotes + 1, updatedAt: new Date().toISOString() }
    await tx('readwrite', (s) => s.put(next))
    return toReport(next)
  },

  async markFixed(id) {
    const r = await getStored(id)
    const now = new Date().toISOString()
    const next: StoredReport = { ...r, status: 'fixed', fixedAt: now, updatedAt: now }
    await tx('readwrite', (s) => s.put(next))
    return toReport(next)
  },
}
