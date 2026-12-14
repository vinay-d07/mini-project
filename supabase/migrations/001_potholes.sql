-- Pothole Reporter: reports table, duplicate merging, photo storage.
-- Run once in Supabase: Dashboard → SQL Editor → paste → Run.
-- The app connects with the project's publishable key (sb_publishable_…), which acts as the `anon` role.

create extension if not exists postgis with schema extensions;

create table if not exists public.potholes (
  id            uuid primary key default gen_random_uuid(),
  lat           double precision not null check (lat between -90 and 90),
  lng           double precision not null check (lng between -180 and 180),
  location      extensions.geography(Point, 4326)
                  generated always as (extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography) stored,
  accuracy      real,
  address       text,
  area          jsonb,   -- {ward, wardName, corporation, zone, assembly} from the GBA ward map
  road          jsonb,   -- {name, ref, kind} from OpenStreetMap
  photo_path    text not null,
  severity      text not null check (severity in ('none', 'low', 'medium', 'high')),
  score         real not null default 0,
  pothole_count int  not null default 0,
  area_pct      real not null default 0,
  confidence    real not null default 0,
  ai_verified   boolean not null default false,
  status        text not null default 'active' check (status in ('active', 'fixed')),
  upvotes       int  not null default 1,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  fixed_at      timestamptz
);

create index if not exists potholes_location_idx on public.potholes using gist (location);
create index if not exists potholes_status_idx on public.potholes (status);

-- Anyone can read. Nobody writes to the table directly: all writes go through the
-- functions below, so clients can't change upvote counts or other fields freely.
alter table public.potholes enable row level security;
drop policy if exists "potholes are public" on public.potholes;
create policy "potholes are public" on public.potholes for select to anon, authenticated using (true);

-- New report. If an active pothole exists within 15 m, it is the same pothole:
-- count a confirmation (upvote) and keep the worse severity, instead of adding a pin.
create or replace function public.report_pothole(
  p_lat double precision, p_lng double precision, p_accuracy real, p_address text,
  p_area jsonb, p_road jsonb, p_photo_path text, p_severity text, p_score real, p_pothole_count int,
  p_area_pct real, p_confidence real
) returns table (id uuid, merged boolean)
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_point geography := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography;
  v_rank  text[] := array['none', 'low', 'medium', 'high'];
  v_id    uuid;
  v_sev   text;
begin
  select p.id, p.severity into v_id, v_sev
  from potholes p
  where p.status = 'active' and st_dwithin(p.location, v_point, 15)
  order by p.location <-> v_point
  limit 1
  for update;

  if found then
    update potholes p set
      upvotes = p.upvotes + 1,
      updated_at = now(),
      severity      = case when array_position(v_rank, p_severity) > array_position(v_rank, v_sev) then p_severity      else p.severity end,
      score         = case when array_position(v_rank, p_severity) > array_position(v_rank, v_sev) then p_score         else p.score end,
      pothole_count = case when array_position(v_rank, p_severity) > array_position(v_rank, v_sev) then p_pothole_count else p.pothole_count end,
      area_pct      = case when array_position(v_rank, p_severity) > array_position(v_rank, v_sev) then p_area_pct      else p.area_pct end,
      confidence    = case when array_position(v_rank, p_severity) > array_position(v_rank, v_sev) then p_confidence    else p.confidence end,
      photo_path    = case when array_position(v_rank, p_severity) > array_position(v_rank, v_sev) then p_photo_path    else p.photo_path end,
      ai_verified   = p.ai_verified or p_severity <> 'none'
    where p.id = v_id;
    return query select v_id, true;
    return;
  end if;

  insert into potholes (lat, lng, accuracy, address, area, road, photo_path, severity, score,
                        pothole_count, area_pct, confidence, ai_verified)
  values (p_lat, p_lng, p_accuracy, p_address, p_area, p_road, p_photo_path, p_severity, p_score,
          p_pothole_count, p_area_pct, p_confidence, p_severity <> 'none')
  returning potholes.id into v_id;
  return query select v_id, false;
end $$;

create or replace function public.upvote_pothole(p_id uuid) returns void
language sql security definer set search_path = public
as $$ update potholes set upvotes = upvotes + 1, updated_at = now() where id = p_id and status = 'active' $$;

create or replace function public.mark_pothole_fixed(p_id uuid) returns void
language sql security definer set search_path = public
as $$ update potholes set status = 'fixed', fixed_at = now(), updated_at = now() where id = p_id and status = 'active' $$;

grant execute on function public.report_pothole, public.upvote_pothole, public.mark_pothole_fixed to anon, authenticated;

-- Live dashboard updates.
do $$ begin
  alter publication supabase_realtime add table public.potholes;
exception when duplicate_object then null; end $$;

-- Photos: public bucket, JPEG only, max 2 MB, anyone may upload.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pothole-photos', 'pothole-photos', true, 2097152, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists "anyone can upload pothole photos" on storage.objects;
create policy "anyone can upload pothole photos" on storage.objects
  for insert to anon, authenticated with check (bucket_id = 'pothole-photos');
