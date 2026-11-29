-- MarCo spending caps (Prompt 5, Phase 1). Paste into Supabase: SQL Editor -> New query -> Run.
-- Safe to run more than once. Also included at the end of supabase/schema.sql.

create table if not exists public.marco_counters (
  key        text primary key,          -- e.g. "day:snapshot:2026-11-29" or "ip:<fingerprint>:2026-11-29T14"
  count      integer not null default 0,
  expires_at timestamptz not null
);

alter table public.marco_counters enable row level security;  -- no policies: only MarCo's server can use it
grant select, insert, update, delete on public.marco_counters to service_role;

-- Adds one to a counter if it is below the limit, in a single atomic statement.
-- Returns the new count, or null when the limit was already reached.
create or replace function public.marco_hit(p_key text, p_limit integer, p_expires_at timestamptz)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  new_count integer;
begin
  delete from public.marco_counters where expires_at < now();
  insert into public.marco_counters as c (key, count, expires_at)
  values (p_key, 1, p_expires_at)
  on conflict (key) do update set count = c.count + 1 where c.count < p_limit
  returning c.count into new_count;
  if new_count is not null and new_count > p_limit then
    update public.marco_counters set count = count - 1 where key = p_key;
    return null;
  end if;
  return new_count;
end;
$$;

-- Takes one back (when a later cap blocked the run).
create or replace function public.marco_refund(p_key text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.marco_counters set count = greatest(count - 1, 0) where key = p_key;
$$;

revoke all on function public.marco_hit(text, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.marco_refund(text) from public, anon, authenticated;
grant execute on function public.marco_hit(text, integer, timestamptz) to service_role;
grant execute on function public.marco_refund(text) to service_role;
