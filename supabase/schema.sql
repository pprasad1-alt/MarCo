-- MarCo database setup. Paste this whole file into Supabase: SQL Editor -> New query -> Run.
-- Safe to run more than once.
--
-- Each company (brand) is stored as one JSON document holding its facts, audits,
-- answers, findings, actions and drafts, in exactly the shapes defined in lib/types.ts.
-- A small index table finds the right company from an audit, action or issue id.

create table if not exists public.marco_brands (
  brand_id   text primary key,
  data       jsonb not null,
  version    integer not null default 1,          -- optimistic locking: concurrent saves never overwrite each other
  updated_at timestamptz not null default now()
);

create table if not exists public.marco_index (
  key      text primary key,                     -- e.g. "audit:<id>", "action:<id>", "issue:<id>", "sample"
  brand_id text not null references public.marco_brands (brand_id) on delete cascade
);

create index if not exists marco_index_brand_id on public.marco_index (brand_id);

-- Row level security ON with no policies: the public (anon) key can read or write nothing.
-- Only MarCo's server, using the secret key, can access these tables.
alter table public.marco_brands enable row level security;
alter table public.marco_index  enable row level security;

-- Give MarCo's server role (used by the secret key) access to these two tables only.
-- Newer Supabase projects don't grant this automatically for tables made in the SQL editor.
grant select, insert, update, delete on public.marco_brands to service_role;
grant select, insert, update, delete on public.marco_index  to service_role;

-- Spending caps (Phase 1)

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
