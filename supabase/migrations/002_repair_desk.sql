-- Repair desk: officials log the work done on each pothole (spec 03).
-- Run after 001_potholes.sql: Dashboard → SQL Editor → paste → Run.
--
-- Adding an official (free Supabase Auth, email + password):
--   1. Dashboard → Authentication → Users → Add user → "Create new user" (tick Auto Confirm).
--   2. SQL Editor:
--        insert into public.officials (user_id, name, department)
--        select id, 'A. Kumar, AEE', 'Road Infrastructure, Bengaluru East City Corporation'
--        from auth.users where email = 'official@example.com';
-- Only accounts listed in `officials` can submit repair updates.

-- 1. Two more statuses: in_progress (work started) and rejected (not a pothole / duplicate).
alter table public.potholes drop constraint if exists potholes_status_check;
alter table public.potholes add constraint potholes_status_check
  check (status in ('active', 'in_progress', 'fixed', 'rejected'));

-- 2. Officials.
create table if not exists public.officials (
  user_id    uuid primary key references auth.users on delete cascade,
  name       text not null,
  department text not null,
  created_at timestamptz not null default now()
);
alter table public.officials enable row level security;
drop policy if exists "officials read their own row" on public.officials;
create policy "officials read their own row" on public.officials
  for select to authenticated using (user_id = auth.uid());

-- 3. Repair history: one row per action. Public, so citizens can see what was done.
create table if not exists public.work_updates (
  id          uuid primary key default gen_random_uuid(),
  pothole_id  uuid not null references public.potholes on delete cascade,
  action      text not null check (action in ('in_progress', 'fixed', 'rejected', 'reopened', 'note')),
  note        text check (char_length(note) <= 1000),
  officer     text,              -- null = a citizen
  department  text,
  cost_inr    numeric(12, 2) check (cost_inr >= 0),
  photo_path  text,              -- "after" photo in the pothole-photos bucket
  by_official boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists work_updates_pothole_idx on public.work_updates (pothole_id, created_at);
alter table public.work_updates enable row level security;
drop policy if exists "work updates are public" on public.work_updates;
create policy "work updates are public" on public.work_updates for select to anon, authenticated using (true);

-- 4. Duplicates now merge into in-progress potholes too (same function as 001, wider status filter).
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
  v_worse boolean;
begin
  select p.id, p.severity into v_id, v_sev
  from potholes p
  where p.status in ('active', 'in_progress') and st_dwithin(p.location, v_point, 15)
  order by p.location <-> v_point
  limit 1
  for update;

  if found then
    v_worse := array_position(v_rank, p_severity) > array_position(v_rank, v_sev);
    update potholes p set
      upvotes = p.upvotes + 1,
      updated_at = now(),
      severity      = case when v_worse then p_severity      else p.severity end,
      score         = case when v_worse then p_score         else p.score end,
      pothole_count = case when v_worse then p_pothole_count else p.pothole_count end,
      area_pct      = case when v_worse then p_area_pct      else p.area_pct end,
      confidence    = case when v_worse then p_confidence    else p.confidence end,
      photo_path    = case when v_worse then p_photo_path    else p.photo_path end,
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

-- 5. Citizen actions: confirm, mark fixed, reopen. Each fix/reopen is logged.
create or replace function public.upvote_pothole(p_id uuid) returns void
language sql security definer set search_path = public
as $$ update potholes set upvotes = upvotes + 1, updated_at = now()
      where id = p_id and status in ('active', 'in_progress') $$;

create or replace function public.mark_pothole_fixed(p_id uuid) returns void
language plpgsql security definer set search_path = public
as $$
begin
  update potholes set status = 'fixed', fixed_at = now(), updated_at = now()
  where id = p_id and status in ('active', 'in_progress');
  if found then
    insert into work_updates (pothole_id, action, note) values (p_id, 'fixed', 'Marked fixed by a citizen');
  end if;
end $$;

create or replace function public.reopen_pothole(p_id uuid) returns void
language plpgsql security definer set search_path = public
as $$
begin
  update potholes set status = 'active', fixed_at = null, updated_at = now()
  where id = p_id and status = 'fixed';
  if found then
    insert into work_updates (pothole_id, action, note) values (p_id, 'reopened', 'A citizen reported the pothole is back');
  end if;
end $$;

grant execute on function public.report_pothole, public.upvote_pothole, public.mark_pothole_fixed,
  public.reopen_pothole to anon, authenticated;

-- 6. Officials' updates. Checks the caller is an official; their name comes from `officials`,
--    so it can't be faked by the client.
create or replace function public.submit_work_update(
  p_id uuid, p_action text, p_note text, p_cost numeric, p_photo_path text
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_off officials;
  v_id  uuid;
begin
  select * into v_off from officials where user_id = auth.uid();
  if not found then
    raise exception 'Only signed-in officials can submit repair updates' using errcode = '42501';
  end if;
  if p_action not in ('in_progress', 'fixed', 'rejected', 'reopened', 'note') then
    raise exception 'Unknown action %', p_action;
  end if;
  if p_action in ('rejected', 'note') and coalesce(btrim(p_note), '') = '' then
    raise exception 'A note is required for this action';
  end if;

  update potholes set
    status   = case p_action when 'in_progress' then 'in_progress' when 'fixed' then 'fixed'
                             when 'rejected' then 'rejected' when 'reopened' then 'active' else status end,
    fixed_at = case p_action when 'fixed' then now() when 'in_progress' then null when 'reopened' then null else fixed_at end,
    updated_at = now()
  where id = p_id;
  if not found then
    raise exception 'Report not found';
  end if;

  insert into work_updates (pothole_id, action, note, officer, department, cost_inr, photo_path, by_official)
  values (p_id, p_action, nullif(btrim(p_note), ''), v_off.name, v_off.department, p_cost, p_photo_path, true)
  returning id into v_id;
  return v_id;
end $$;

-- Functions are executable by PUBLIC by default: limit this one to signed-in users.
revoke execute on function public.submit_work_update from public, anon;
grant execute on function public.submit_work_update to authenticated;

-- Live updates for the history too.
do $$ begin
  alter publication supabase_realtime add table public.work_updates;
exception when duplicate_object then null; end $$;
