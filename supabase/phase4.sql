-- MarCo Phase 4: pricing waitlist and faster event counts.
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run more than once.
-- Run supabase/phase2.sql and phase3.sql first.

create index if not exists events_created_at on public.events (created_at);
create index if not exists events_name_created_at on public.events (name, created_at);

-- "Join the waitlist" on /pricing. The email is kept here only (never in events).
create table if not exists public.waitlist (
  id          bigint generated always as identity primary key,
  email       text not null,
  plan        text not null check (plan in ('starter', 'growth')),
  price_seen  integer not null,            -- the monthly price this visitor was shown for that plan
  user_id     uuid,                        -- set if they were signed in
  created_at  timestamptz not null default now(),
  unique (email, plan)
);

alter table public.waitlist enable row level security;
revoke all on public.waitlist from anon, authenticated;
grant select, insert, update, delete on public.waitlist to service_role;
-- No policies: only MarCo's server reads or writes the waitlist.

-- Deleting an account also removes its waitlist entries.
create or replace function public.marco_delete_user_data(p_user uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  delete from public.finding_feedback where owner_id = p_user;
  delete from public.share_links where owner_id = p_user;
  delete from public.brands where owner_id = p_user;   -- everything else cascades from brands
  get diagnostics n = row_count;
  delete from public.account_usage where user_id = p_user;
  delete from public.events where user_id = p_user;
  delete from public.waitlist where user_id = p_user;
  return n;
end;
$$;
revoke all on function public.marco_delete_user_data(uuid) from public, anon, authenticated;
grant execute on function public.marco_delete_user_data(uuid) to service_role;
