// Stores reports in this browser's IndexedDB. Used when Supabase isn't configured,
// so the app works fully offline for demos. Reports are only visible on this device.
import {
  ACTION_STATUS,
  DUPLICATE_RADIUS_M,
  SEVERITY_RANK,
  distanceM,
  isOpen,
  type NewReport,
  type Official,
  type Report,
  type ReportStore,
  type SaveResult,
  type WorkAction,
  type WorkUpdate,
} from '../reports.ts'

type StoredReport = Omit<Report, 'photoUrl'> & { photo: Blob }
type StoredUpdate = Omit<WorkUpdate, 'photoUrl'> & { photo: Blob | null }

const DB_NAME = 'pothole-reporter'
const REPORTS = 'reports'
const UPDATES = 'updates'
const OFFICIAL_KEY = 'demo-official'
const ACCOUNTS_KEY = 'demo-accounts'

// Demo accounts live in this browser only. Passwords are stored as SHA-256 hashes, which is
// fine for a demo. Real deployments use Supabase Auth.
type Account = Official & { passwordHash: string }
const accounts = (): Record<string, Account> => JSON.parse(localStorage.getItem(ACCOUNTS_KEY) ?? '{}')
async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
const normEmail = (e: string) => e.trim().toLowerCase()

let dbPromise: Promise<IDBDatabase> | null = null
function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    // v2 added the repair history store.
    const req = indexedDB.open(DB_NAME, 2)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(REPORTS)) db.createObjectStore(REPORTS, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(UPDATES)) {
        db.createObjectStore(UPDATES, { keyPath: 'id' }).createIndex('reportId', 'reportId')
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const req = fn(db.transaction(store, mode).objectStore(store))
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      }),
  )
}

// Object URLs are cached per id so the photo isn't re-created on every list().
const urlCache = new Map<string, string>()
function blobUrl(id: string, blob: Blob) {
  let url = urlCache.get(id)
  if (!url) {
    url = URL.createObjectURL(blob)
    urlCache.set(id, url)
  }
  return url
}
function forgetUrl(id: string) {
  const old = urlCache.get(id)
  if (old) URL.revokeObjectURL(old)
  urlCache.delete(id)
}

function toReport({ photo, ...r }: StoredReport): Report {
  // Reports saved before ward/road lookup existed have no area/road.
  return { ...r, area: r.area ?? null, road: r.road ?? null, photoUrl: blobUrl(r.id, photo) }
}

function toUpdate({ photo, ...u }: StoredUpdate): WorkUpdate {
  return { ...u, photoUrl: photo ? blobUrl(u.id, photo) : null }
}

async function getStored(id: string): Promise<StoredReport> {
  const r = await tx<StoredReport | undefined>(REPORTS, 'readonly', (s) => s.get(id))
  if (!r) throw new Error('Report not found')
  return r
}

async function log(reportId: string, action: WorkAction, fields: Partial<StoredUpdate> = {}) {
  const u: StoredUpdate = {
    id: crypto.randomUUID(),
    reportId,
    action,
    note: null,
    officer: null,
    department: null,
    costInr: null,
    photo: null,
    byOfficial: false,
    createdAt: new Date().toISOString(),
    ...fields,
  }
  await tx(UPDATES, 'readwrite', (s) => s.add(u))
}

/** Change status, keep fixedAt in step, save. */
async function setStatus(r: StoredReport, action: WorkAction): Promise<StoredReport> {
  const status = ACTION_STATUS[action]
  const now = new Date().toISOString()
  const next: StoredReport = {
    ...r,
    updatedAt: now,
    ...(status && { status, fixedAt: status === 'fixed' ? now : status === 'rejected' ? r.fixedAt : null }),
  }
  await tx(REPORTS, 'readwrite', (s) => s.put(next))
  return next
}

export const localStore: ReportStore = {
  kind: 'local',

  async list() {
    const all = await tx<StoredReport[]>(REPORTS, 'readonly', (s) => s.getAll())
    return all.map(toReport).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  },

  async create(input: NewReport): Promise<SaveResult> {
    const now = new Date().toISOString()
    const all = await tx<StoredReport[]>(REPORTS, 'readonly', (s) => s.getAll())
    const dup = all
      .filter(isOpen)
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
      if (worse) forgetUrl(dup.id)
      await tx(REPORTS, 'readwrite', (s) => s.put(merged))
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
    await tx(REPORTS, 'readwrite', (s) => s.add(stored))
    return { report: toReport(stored), merged: false }
  },

  async upvote(id) {
    const r = await getStored(id)
    const next = { ...r, upvotes: r.upvotes + 1, updatedAt: new Date().toISOString() }
    await tx(REPORTS, 'readwrite', (s) => s.put(next))
    return toReport(next)
  },

  async markFixed(id) {
    const r = await getStored(id)
    if (!isOpen(r)) return toReport(r)
    await log(id, 'fixed', { note: 'Marked fixed by a citizen' })
    return toReport(await setStatus(r, 'fixed'))
  },

  async reopen(id) {
    const r = await getStored(id)
    if (r.status !== 'fixed') return toReport(r)
    await log(id, 'reopened', { note: 'A citizen reported the pothole is back' })
    return toReport(await setStatus(r, 'reopened'))
  },

  async updates(reportId) {
    const all = await tx<StoredUpdate[]>(UPDATES, 'readonly', (s) => s.index('reportId').getAll(reportId))
    return all.map(toUpdate).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  },

  async getOfficial() {
    const raw = localStorage.getItem(OFFICIAL_KEY)
    return raw ? (JSON.parse(raw) as Official) : null
  },

  async signIn({ email, password }) {
    const acc = accounts()[normEmail(email)]
    if (!acc || acc.passwordHash !== (await sha256(password))) {
      throw new Error("That email and password don't match an account. Check them, or create an account.")
    }
    const official: Official = { name: acc.name, department: acc.department, email: acc.email }
    localStorage.setItem(OFFICIAL_KEY, JSON.stringify(official))
    return official
  },

  async signUp({ email, password, name, department }) {
    const all = accounts()
    const key = normEmail(email)
    if (all[key]) throw new Error('An account with this email already exists. Sign in instead.')
    const official: Official = { name: name.trim(), department: department.trim(), email: key }
    all[key] = { ...official, passwordHash: await sha256(password) }
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(all))
    localStorage.setItem(OFFICIAL_KEY, JSON.stringify(official))
    return { official, needsConfirmation: false }
  },

  async signOut() {
    localStorage.removeItem(OFFICIAL_KEY)
  },

  async submitUpdate({ reportId, action, note, costInr, photo }) {
    const official = await localStore.getOfficial()
    if (!official) throw new Error('Sign in as an official first.')
    const r = await getStored(reportId)
    await log(reportId, action, {
      note,
      costInr,
      photo,
      officer: official.name,
      department: official.department,
      byOfficial: true,
    })
    return toReport(await setStatus(r, action))
  },
}
