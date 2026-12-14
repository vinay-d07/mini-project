-- Admin app accounts (spec 04): officials create their own account with email + password.
-- Run after 001 and 002: Dashboard → SQL Editor → paste → Run.
--
-- How it works: the admin app calls Supabase Auth sign-up with the person's name and
-- department as metadata. This trigger copies them into `officials`, which is what lets
-- the account submit repair updates. Only the admin app has a sign-up form; the citizen
-- app never creates accounts.
--
-- Recommended Supabase settings (Authentication → Sign In / Providers → Email):
--   * "Confirm email" OFF for the demo: the free plan's built-in mailer sends only a few
--     emails an hour. With it ON, sign-up works, but the person must click the email link first.
--   * Once all officials have accounts, turn "Allow new users to sign up" OFF so nobody
--     else can create one.

create or replace function public.handle_new_official() returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.officials (user_id, name, department)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)),
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'department'), ''), 'Not specified')
  )
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created_official on auth.users;
create trigger on_auth_user_created_official
  after insert on auth.users
  for each row execute function public.handle_new_official();

-- Accounts created before this migration (e.g. by hand in the dashboard) become officials too.
insert into public.officials (user_id, name, department)
select u.id,
       coalesce(nullif(btrim(u.raw_user_meta_data ->> 'name'), ''), split_part(u.email, '@', 1)),
       coalesce(nullif(btrim(u.raw_user_meta_data ->> 'department'), ''), 'Not specified')
from auth.users u
on conflict (user_id) do nothing;
