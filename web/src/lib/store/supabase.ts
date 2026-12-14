// Shared reports in Supabase (free tier). Enabled when VITE_SUPABASE_URL and
// VITE_SUPABASE_PUBLISHABLE_KEY (sb_publishable_…) are set in web/.env.local.
// The publishable key replaces the legacy anon key; it acts as the `anon` role, so RLS applies. Schema: supabase/migrations/001_potholes.sql
import { createClient } from '@supabase/supabase-js'
import type { NewReport, Report, ReportStore, SaveResult } from '../reports.ts'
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
  status: 'active' | 'fixed'
  upvotes: number
  created_at: string
  updated_at: string
  fixed_at: string | null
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
    photoUrl: db.storage.from(BUCKET).getPublicUrl(r.photo_path).data.publicUrl,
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
      const { error } = await db.rpc('mark_pothole_fixed', { p_id: id })
      if (error) throw error
      return getOne(id)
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
