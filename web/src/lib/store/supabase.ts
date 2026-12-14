// Shared reports in Supabase (free tier). Enabled when VITE_SUPABASE_URL and
// VITE_SUPABASE_PUBLISHABLE_KEY (sb_publishable_…) are set in web/.env.local.
// The publishable key replaces the legacy anon key; it acts as the `anon` role, so RLS applies. Schema: supabase/migrations/001_potholes.sql
import { createClient } from '@supabase/supabase-js'
import type { NewReport, Official, Report, ReportStore, SaveResult, WorkAction, WorkUpdate } from '../reports.ts'

const NOT_REGISTERED =
  "Signed in, but this account has no official profile. Run supabase/migrations/003_admin_accounts.sql, then sign in again."
import type { SeverityLevel } from '../severity.ts'

const BUCKET = 'pothole-photos'

interface Row {
  id: string
  lat: number
  lng: number
  accuracy: number | null
  address: string | null
  area: Report['area']
  road: Report['road']
  photo_path: string
  severity: SeverityLevel
  score: number
  pothole_count: number
  area_pct: number
  confidence: number
  ai_verified: boolean
  status: Report['status']
  upvotes: number
  created_at: string
  updated_at: string
  fixed_at: string | null
}

interface UpdateRow {
  id: string
  pothole_id: string
  action: WorkAction
  note: string | null
  officer: string | null
  department: string | null
  cost_inr: number | null
  photo_path: string | null
  by_official: boolean
  created_at: string
}

const COLUMNS =
  'id,lat,lng,accuracy,address,area,road,photo_path,severity,score,pothole_count,area_pct,confidence,ai_verified,status,upvotes,created_at,updated_at,fixed_at'

export function createSupabaseStore(url: string, publishableKey: string): ReportStore {
  const db = createClient(url, publishableKey)

  const toReport = (r: Row): Report => ({
    id: r.id,
    lat: r.lat,
    lng: r.lng,
    accuracy: r.accuracy,
    address: r.address,
    area: r.area,
    road: r.road,
    photoUrl: publicUrl(r.photo_path),
    severity: r.severity,
    score: r.score,
    potholeCount: r.pothole_count,
    areaPct: r.area_pct,
    confidence: r.confidence,
    aiVerified: r.ai_verified,
    status: r.status,
    upvotes: r.upvotes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    fixedAt: r.fixed_at,
  })

  const publicUrl = (path: string) => db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl

  const toUpdate = (u: UpdateRow): WorkUpdate => ({
    id: u.id,
    reportId: u.pothole_id,
    action: u.action,
    note: u.note,
    officer: u.officer,
    department: u.department,
    costInr: u.cost_inr,
    photoUrl: u.photo_path ? publicUrl(u.photo_path) : null,
    byOfficial: u.by_official,
    createdAt: u.created_at,
  })

  async function rpc(name: string, args: Record<string, unknown>) {
    const { error } = await db.rpc(name, args)
    if (error) throw new Error(error.message)
  }

  async function currentOfficial(): Promise<Official | null> {
    const { data: auth } = await db.auth.getSession()
    const user = auth.session?.user
    if (!user) return null
    // RLS lets an official read only their own row.
    const { data } = await db.from('officials').select('name,department').eq('user_id', user.id).maybeSingle()
    return data ? { name: data.name, department: data.department, email: user.email } : null
  }

  async function getOne(id: string): Promise<Report> {
    const { data, error } = await db.from('potholes').select(COLUMNS).eq('id', id).single<Row>()
    if (error) throw error
    return toReport(data)
  }

  return {
    kind: 'supabase',

    async list() {
      const { data, error } = await db
        .from('potholes')
        .select(COLUMNS)
        .order('created_at', { ascending: false })
        .limit(1000)
        .returns<Row[]>()
      if (error) throw error
      return data.map(toReport)
    },

    async create(input: NewReport): Promise<SaveResult> {
      const path = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.jpg`
      const up = await db.storage.from(BUCKET).upload(path, input.photo, { contentType: 'image/jpeg' })
      if (up.error) throw up.error

      const { data, error } = await db
        .rpc('report_pothole', {
          p_lat: input.lat,
          p_lng: input.lng,
          p_accuracy: input.accuracy,
          p_address: input.address,
          p_area: input.area,
          p_road: input.road,
          p_photo_path: path,
          p_severity: input.severity,
          p_score: input.score,
          p_pothole_count: input.potholeCount,
          p_area_pct: input.areaPct,
          p_confidence: input.confidence,
        })
        .single<{ id: string; merged: boolean }>()
      if (error) throw error
      return { report: await getOne(data.id), merged: data.merged }
    },

    async upvote(id) {
      const { error } = await db.rpc('upvote_pothole', { p_id: id })
      if (error) throw error
      return getOne(id)
    },

    async markFixed(id) {
      await rpc('mark_pothole_fixed', { p_id: id })
      return getOne(id)
    },

    async reopen(id) {
      await rpc('reopen_pothole', { p_id: id })
      return getOne(id)
    },

    async updates(reportId) {
      const { data, error } = await db
        .from('work_updates')
        .select('*')
        .eq('pothole_id', reportId)
        .order('created_at')
        .returns<UpdateRow[]>()
      if (error) throw error
      return data.map(toUpdate)
    },

    getOfficial: currentOfficial,

    async signIn({ email, password }) {
      const { error } = await db.auth.signInWithPassword({ email: email.trim(), password })
      if (error) {
        if (error.code === 'email_not_confirmed') {
          throw new Error('Confirm your email first: open the link Supabase sent you, then sign in.')
        }
        throw new Error("That email and password don't match an account. Check them, or create an account.")
      }
      const official = await currentOfficial()
      if (!official) {
        await db.auth.signOut()
        throw new Error(NOT_REGISTERED)
      }
      return official
    },

    async signUp({ email, password, name, department }) {
      // The name and department travel as user metadata; a database trigger
      // (003_admin_accounts.sql) turns every new account into an `officials` row.
      const { data, error } = await db.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { name: name.trim(), department: department.trim() } },
      })
      if (error) {
        if (error.code === 'user_already_exists') throw new Error('An account with this email already exists. Sign in instead.')
        if (error.code === 'weak_password') throw new Error('Choose a longer password (at least 6 characters).')
        if (error.code === 'over_email_send_rate_limit') {
          throw new Error('Supabase can only send a few confirmation emails an hour. Try again later, or turn off "Confirm email" in Supabase.')
        }
        throw new Error(error.message)
      }
      if (!data.session) return { official: null, needsConfirmation: true }
      const official = await currentOfficial()
      if (!official) {
        await db.auth.signOut()
        throw new Error(NOT_REGISTERED)
      }
      return { official, needsConfirmation: false }
    },

    async signOut() {
      await db.auth.signOut()
    },

    async submitUpdate({ reportId, action, note, costInr, photo }) {
      let path: string | null = null
      if (photo) {
        path = `repairs/${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.jpg`
        const up = await db.storage.from(BUCKET).upload(path, photo, { contentType: 'image/jpeg' })
        if (up.error) throw up.error
      }
      // The function checks the caller is in `officials` and records their name.
      await rpc('submit_work_update', {
        p_id: reportId,
        p_action: action,
        p_note: note,
        p_cost: costInr,
        p_photo_path: path,
      })
      return getOne(reportId)
    },

    subscribe(onChange) {
      const channel = db
        .channel('potholes-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'potholes' }, () => onChange())
        .subscribe()
      return () => {
        void db.removeChannel(channel)
      }
    },
  }
}
