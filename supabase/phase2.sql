-- MarCo Phase 2: relational tables, row-level security, and the migration of existing data.
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run more than once.
-- Run supabase/schema.sql (the old tables + spending caps) first if you haven't.
--
-- Shape: one table per record type from the Build Plan. Each table has real columns for
-- ids, ownership, links and the fields MarCo filters on, plus `data` (jsonb) holding the
-- full record exactly as lib/types.ts defines it.
--
-- Security:
--  * Row-level security is ON for every table.
--  * Signed-in users may only READ their own rows (owner_id = auth.uid()). Nobody can
--    write through the public API: all writes go through MarCo's server (secret key).
--  * The anon (public) key has no access to any table.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.brands (
  id                text primary key,
  owner_id          uuid,                         -- the account that owns it (null: not claimed yet)
  owner_token_hash  text,                         -- anonymous snapshots: hash of the browser's private token
  visibility        text not null default 'private' check (visibility in ('private', 'public')),
  url               text not null,
  name              text not null,
  data              jsonb not null,
  version           integer not null default 1,   -- optimistic locking: concurrent saves never overwrite each other
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists brands_owner_id on public.brands (owner_id);
create index if not exists brands_owner_token_hash on public.brands (owner_token_hash);

create table if not exists public.facts (
  id         text primary key,
  brand_id   text not null references public.brands (id) on delete cascade deferrable initially deferred,
  owner_id   uuid,
  pos        integer not null default 0,
  fact_type  text not null,
  confirmed  boolean not null default false,
  data       jsonb not null
);

-- The question library (versioned). Filled from the code by supabase/prompts-seed.sql.
create table if not exists public.prompts (
  id                 text not null,
  version            integer not null,
  focus_area         text not null,
  type               text not null check (type in ('discovery', 'fact_verification')),
  question_template  text not null,
  fallback_template  text,
  primary key (id, version)
);

create table if not exists public.audits (
  id                 text primary key,
  brand_id           text not null references public.brands (id) on delete cascade deferrable initially deferred,
  owner_id           uuid,
  pos                integer not null default 0,
  type               text not null,
  focus_area         text,
  baseline_audit_id  text,
  mode               text,
  created_at         timestamptz,
  data               jsonb not null
);

create table if not exists public.audit_runs (
  id              text primary key,
  audit_id        text not null references public.audits (id) on delete cascade deferrable initially deferred,
  brand_id        text not null references public.brands (id) on delete cascade deferrable initially deferred,
  owner_id        uuid,
  pos             integer not null default 0,
  prompt_id       text not null,
  prompt_version  integer not null,
  run_number      integer not null,
  mode            text not null,
  model_id        text,
  status          text not null,
  data            jsonb not null
);

create table if not exists public.claims (
  id            text primary key,
  audit_run_id  text not null references public.audit_runs (id) on delete cascade deferrable initially deferred,
  brand_id      text not null references public.brands (id) on delete cascade deferrable initially deferred,
  owner_id      uuid,
  pos           integer not null default 0,
  label         text not null,
  potential     boolean not null,
  data          jsonb not null
);

create table if not exists public.gaps (
  id            text primary key,
  audit_run_id  text not null references public.audit_runs (id) on delete cascade deferrable initially deferred,
  brand_id      text not null references public.brands (id) on delete cascade deferrable initially deferred,
  owner_id      uuid,
  pos           integer not null default 0,
  type          text not null,
  potential     boolean not null,
  data          jsonb not null
);

create table if not exists public.issues (
  id        text primary key,
  audit_id  text not null references public.audits (id) on delete cascade deferrable initially deferred,
  brand_id  text not null references public.brands (id) on delete cascade deferrable initially deferred,
  owner_id  uuid,
  pos       integer not null default 0,
  kind      text,
  data      jsonb not null
);

create table if not exists public.actions (
  id        text primary key,
  issue_id  text not null references public.issues (id) on delete cascade deferrable initially deferred,
  brand_id  text not null references public.brands (id) on delete cascade deferrable initially deferred,
  owner_id  uuid,
  pos       integer not null default 0,
  status    text,
  outcome   text,
  data      jsonb not null
);

create table if not exists public.drafts (
  id               text primary key,
  action_id        text not null references public.actions (id) on delete cascade deferrable initially deferred,
  brand_id         text not null references public.brands (id) on delete cascade deferrable initially deferred,
  owner_id         uuid,
  pos              integer not null default 0,
  revision_number  integer,
  data             jsonb not null
);

create table if not exists public.audit_progress (
  audit_id  text primary key references public.audits (id) on delete cascade deferrable initially deferred,
  brand_id  text not null references public.brands (id) on delete cascade deferrable initially deferred,
  owner_id  uuid,
  pos       integer not null default 0,
  status    text not null,
  data      jsonb not null
);

-- Website text read for a brand (cached; audit answers are never cached).
create table if not exists public.extraction_cache (
  brand_id  text not null references public.brands (id) on delete cascade deferrable initially deferred,
  url       text not null,
  owner_id  uuid,
  data      jsonb not null,
  primary key (brand_id, url)
);

-- "Share this snapshot" links. id = SHA-256 of the secret token in the link (the token itself is never stored).
create table if not exists public.share_links (
  id          text primary key,
  brand_id    text not null references public.brands (id) on delete cascade,
  audit_id    text not null,
  owner_id    uuid not null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  revoked_at  timestamptz
);
create index if not exists share_links_owner_id on public.share_links (owner_id);

-- Free-account usage (one deep audit, one corrective draft, one re-audit).
create table if not exists public.account_usage (
  user_id      uuid primary key,
  deep_audits  integer not null default 0,
  drafts       integer not null default 0,
  reaudits     integer not null default 0,
  created_at   timestamptz not null default now()
);

-- Funnel events (Phase 4). No personal data beyond the user id.
create table if not exists public.events (
  id          bigint generated always as identity primary key,
  user_id     uuid,
  name        text not null,
  props       jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

-- Small settings, e.g. which brand holds the FlowOps sample report.
create table if not exists public.settings (
  key    text primary key,
  value  text not null
);

do $$
declare t text;
begin
  foreach t in array array['facts','audits','audit_runs','claims','gaps','issues','actions','drafts','audit_progress','extraction_cache'] loop
    execute format('create index if not exists %I on public.%I (brand_id)', t || '_brand_id', t);
    execute format('create index if not exists %I on public.%I (owner_id)', t || '_owner_id', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['brands','facts','prompts','audits','audit_runs','claims','gaps','issues','actions','drafts',
                           'audit_progress','extraction_cache','share_links','account_usage','events','settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;

  -- Signed-in users can read their own rows, and nothing else. No write policies: writes go through MarCo's server.
  foreach t in array array['brands','facts','audits','audit_runs','claims','gaps','issues','actions','drafts',
                           'audit_progress','extraction_cache','share_links'] loop
    execute format('drop policy if exists "owner can read" on public.%I', t);
    execute format('create policy "owner can read" on public.%I for select to authenticated using (owner_id = (select auth.uid()))', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

drop policy if exists "owner can read" on public.account_usage;
create policy "owner can read" on public.account_usage for select to authenticated using (user_id = (select auth.uid()));
grant select on public.account_usage to authenticated;

-- The question library is not private.
drop policy if exists "signed-in users can read" on public.prompts;
create policy "signed-in users can read" on public.prompts for select to authenticated using (true);
grant select on public.prompts to authenticated;
-- events and settings: no policies at all (server only).

-- ---------------------------------------------------------------------------
-- Load and save one brand's data in one step (used by lib/store-supabase.ts)
-- ---------------------------------------------------------------------------

create or replace function public.marco_load(p_brand_id text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'version', b.version,
    'data', jsonb_build_object(
      'brands',     jsonb_build_array(b.data),
      'facts',      coalesce((select jsonb_agg(x.data order by x.pos) from public.facts x where x.brand_id = b.id), '[]'::jsonb),
      'audits',     coalesce((select jsonb_agg(x.data order by x.pos) from public.audits x where x.brand_id = b.id), '[]'::jsonb),
      'auditRuns',  coalesce((select jsonb_agg(x.data order by x.pos) from public.audit_runs x where x.brand_id = b.id), '[]'::jsonb),
      'claims',     coalesce((select jsonb_agg(x.data order by x.pos) from public.claims x where x.brand_id = b.id), '[]'::jsonb),
      'gaps',       coalesce((select jsonb_agg(x.data order by x.pos) from public.gaps x where x.brand_id = b.id), '[]'::jsonb),
      'issues',     coalesce((select jsonb_agg(x.data order by x.pos) from public.issues x where x.brand_id = b.id), '[]'::jsonb),
      'actions',    coalesce((select jsonb_agg(x.data order by x.pos) from public.actions x where x.brand_id = b.id), '[]'::jsonb),
      'drafts',     coalesce((select jsonb_agg(x.data order by x.pos) from public.drafts x where x.brand_id = b.id), '[]'::jsonb),
      'progress',   coalesce((select jsonb_agg(x.data order by x.pos) from public.audit_progress x where x.brand_id = b.id), '[]'::jsonb),
      'extractionCache', coalesce((select jsonb_object_agg(x.url, x.data) from public.extraction_cache x where x.brand_id = b.id), '{}'::jsonb)
    )
  )
  from public.brands b
  where b.id = p_brand_id;
$$;

-- Saves a whole brand (all its records) in one transaction, only if nobody saved since
-- `p_expected_version` (0 = new brand). Returns the new version, or null if someone else saved first.
create or replace function public.marco_save(p_brand_id text, p_expected_version integer, p_data jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_brand    jsonb;
  v_current  integer;
  v_owner    uuid;
  v_version  integer;
begin
  select x into v_brand from jsonb_array_elements(coalesce(p_data->'brands', '[]'::jsonb)) x where x->>'id' = p_brand_id limit 1;
  if v_brand is null then
    raise exception 'marco_save: brand % is missing from the data', p_brand_id;
  end if;
  v_owner := nullif(v_brand->>'ownerId', '')::uuid;

  select version into v_current from public.brands where id = p_brand_id for update;
  if v_current is null then
    if p_expected_version <> 0 then return null; end if;
    insert into public.brands (id, owner_id, owner_token_hash, visibility, url, name, data, version, created_at, updated_at)
    values (p_brand_id, v_owner, v_brand->>'ownerTokenHash', coalesce(v_brand->>'visibility', 'private'),
            v_brand->>'url', v_brand->>'name', v_brand, 1,
            coalesce((v_brand->>'createdAt')::timestamptz, now()), now())
    on conflict (id) do nothing
    returning version into v_version;
    if v_version is null then return null; end if;  -- another server created it first
  else
    if v_current <> p_expected_version then return null; end if;
    update public.brands
       set owner_id = v_owner, owner_token_hash = v_brand->>'ownerTokenHash',
           visibility = coalesce(v_brand->>'visibility', 'private'),
           url = v_brand->>'url', name = v_brand->>'name', data = v_brand,
           version = version + 1, updated_at = now()
     where id = p_brand_id
     returning version into v_version;
  end if;

  -- Remove records that are no longer in the data (children first is not needed: foreign keys cascade).
  delete from public.drafts x where x.brand_id = p_brand_id and x.id not in (select e->>'id' from jsonb_array_elements(coalesce(p_data->'drafts', '[]'::jsonb)) e);
  delete from public.actions x where x.brand_id = p_brand_id and x.id not in (select e->>'id' from jsonb_array_elements(coalesce(p_data->'actions', '[]'::jsonb)) e);
  delete from public.issues x where x.brand_id = p_brand_id and x.id not in (select e->>'id' from jsonb_array_elements(coalesce(p_data->'issues', '[]'::jsonb)) e);
  delete from public.claims x where x.brand_id = p_brand_id and x.id not in (select e->>'id' from jsonb_array_elements(coalesce(p_data->'claims', '[]'::jsonb)) e);
  delete from public.gaps x where x.brand_id = p_brand_id and x.id not in (select e->>'id' from jsonb_array_elements(coalesce(p_data->'gaps', '[]'::jsonb)) e);
  delete from public.audit_progress x where x.brand_id = p_brand_id and x.audit_id not in (select e->>'auditId' from jsonb_array_elements(coalesce(p_data->'progress', '[]'::jsonb)) e);
  delete from public.audit_runs x where x.brand_id = p_brand_id and x.id not in (select e->>'id' from jsonb_array_elements(coalesce(p_data->'auditRuns', '[]'::jsonb)) e);
  delete from public.audits x where x.brand_id = p_brand_id and x.id not in (select e->>'id' from jsonb_array_elements(coalesce(p_data->'audits', '[]'::jsonb)) e);
  delete from public.facts x where x.brand_id = p_brand_id and x.id not in (select e->>'id' from jsonb_array_elements(coalesce(p_data->'facts', '[]'::jsonb)) e);
  delete from public.extraction_cache x where x.brand_id = p_brand_id and not (coalesce(p_data->'extractionCache', '{}'::jsonb) ? x.url);

  -- Insert or update everything in the data. A record can never be moved to another brand.
  insert into public.facts (id, brand_id, owner_id, pos, fact_type, confirmed, data)
  select e->>'id', p_brand_id, v_owner, o::int, e->>'factType', coalesce((e->>'confirmed')::boolean, false), e
    from jsonb_array_elements(coalesce(p_data->'facts', '[]'::jsonb)) with ordinality t(e, o)
  on conflict (id) do update set owner_id = excluded.owner_id, pos = excluded.pos, fact_type = excluded.fact_type,
    confirmed = excluded.confirmed, data = excluded.data where public.facts.brand_id = excluded.brand_id;

  insert into public.audits (id, brand_id, owner_id, pos, type, focus_area, baseline_audit_id, mode, created_at, data)
  select e->>'id', p_brand_id, v_owner, o::int, e->>'type', e->>'focusArea', e->>'baselineAuditId', e->>'mode',
         (e->>'createdAt')::timestamptz, e
    from jsonb_array_elements(coalesce(p_data->'audits', '[]'::jsonb)) with ordinality t(e, o)
  on conflict (id) do update set owner_id = excluded.owner_id, pos = excluded.pos, type = excluded.type,
    focus_area = excluded.focus_area, baseline_audit_id = excluded.baseline_audit_id, mode = excluded.mode,
    created_at = excluded.created_at, data = excluded.data where public.audits.brand_id = excluded.brand_id;

  insert into public.audit_runs (id, audit_id, brand_id, owner_id, pos, prompt_id, prompt_version, run_number, mode, model_id, status, data)
  select e->>'id', e->>'auditId', p_brand_id, v_owner, o::int, e->>'promptId', (e->>'promptVersion')::int,
         (e->>'runNumber')::int, e->>'mode', e->>'modelId', e->>'status', e
    from jsonb_array_elements(coalesce(p_data->'auditRuns', '[]'::jsonb)) with ordinality t(e, o)
  on conflict (id) do update set owner_id = excluded.owner_id, pos = excluded.pos, status = excluded.status,
    mode = excluded.mode, model_id = excluded.model_id, data = excluded.data where public.audit_runs.brand_id = excluded.brand_id;

  insert into public.claims (id, audit_run_id, brand_id, owner_id, pos, label, potential, data)
  select e->>'id', e->>'auditRunId', p_brand_id, v_owner, o::int, e->>'label', coalesce((e->>'potential')::boolean, true), e
    from jsonb_array_elements(coalesce(p_data->'claims', '[]'::jsonb)) with ordinality t(e, o)
  on conflict (id) do update set owner_id = excluded.owner_id, pos = excluded.pos, label = excluded.label,
    potential = excluded.potential, data = excluded.data where public.claims.brand_id = excluded.brand_id;

  insert into public.gaps (id, audit_run_id, brand_id, owner_id, pos, type, potential, data)
  select e->>'id', e->>'auditRunId', p_brand_id, v_owner, o::int, e->>'type', coalesce((e->>'potential')::boolean, true), e
    from jsonb_array_elements(coalesce(p_data->'gaps', '[]'::jsonb)) with ordinality t(e, o)
  on conflict (id) do update set owner_id = excluded.owner_id, pos = excluded.pos, type = excluded.type,
    potential = excluded.potential, data = excluded.data where public.gaps.brand_id = excluded.brand_id;

  insert into public.issues (id, audit_id, brand_id, owner_id, pos, kind, data)
  select e->>'id', e->>'auditId', p_brand_id, v_owner, o::int, e->>'kind', e
    from jsonb_array_elements(coalesce(p_data->'issues', '[]'::jsonb)) with ordinality t(e, o)
  on conflict (id) do update set owner_id = excluded.owner_id, pos = excluded.pos, kind = excluded.kind,
    data = excluded.data where public.issues.brand_id = excluded.brand_id;

  insert into public.actions (id, issue_id, brand_id, owner_id, pos, status, outcome, data)
  select e->>'id', e->>'issueId', p_brand_id, v_owner, o::int, e->>'status', e->>'outcome', e
    from jsonb_array_elements(coalesce(p_data->'actions', '[]'::jsonb)) with ordinality t(e, o)
  on conflict (id) do update set owner_id = excluded.owner_id, pos = excluded.pos, status = excluded.status,
    outcome = excluded.outcome, data = excluded.data where public.actions.brand_id = excluded.brand_id;

  insert into public.drafts (id, action_id, brand_id, owner_id, pos, revision_number, data)
  select e->>'id', e->>'actionId', p_brand_id, v_owner, o::int, (e->>'revisionNumber')::int, e
    from jsonb_array_elements(coalesce(p_data->'drafts', '[]'::jsonb)) with ordinality t(e, o)
  on conflict (id) do update set owner_id = excluded.owner_id, pos = excluded.pos,
    revision_number = excluded.revision_number, data = excluded.data where public.drafts.brand_id = excluded.brand_id;

  insert into public.audit_progress (audit_id, brand_id, owner_id, pos, status, data)
  select e->>'auditId', p_brand_id, v_owner, o::int, e->>'status', e
    from jsonb_array_elements(coalesce(p_data->'progress', '[]'::jsonb)) with ordinality t(e, o)
  on conflict (audit_id) do update set owner_id = excluded.owner_id, pos = excluded.pos, status = excluded.status,
    data = excluded.data where public.audit_progress.brand_id = excluded.brand_id;

  insert into public.extraction_cache (brand_id, url, owner_id, data)
  select p_brand_id, k, v_owner, v
    from jsonb_each(coalesce(p_data->'extractionCache', '{}'::jsonb)) t(k, v)
  on conflict (brand_id, url) do update set owner_id = excluded.owner_id, data = excluded.data;

  update public.share_links set owner_id = v_owner where brand_id = p_brand_id and v_owner is not null and owner_id <> v_owner;

  return v_version;
end;
$$;

-- Which brand a record belongs to (audit, action or issue id).
create or replace function public.marco_brand_of(p_kind text, p_id text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case p_kind
    when 'audit'  then (select brand_id from public.audits where id = p_id)
    when 'action' then (select brand_id from public.actions where id = p_id)
    when 'issue'  then (select brand_id from public.issues where id = p_id)
  end;
$$;

-- Adds one to a free-account allowance if below the limit. Returns the new count, or null at the limit.
create or replace function public.marco_use(p_user uuid, p_kind text, p_limit integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v integer;
begin
  if p_kind not in ('deep_audits', 'drafts', 'reaudits') then raise exception 'unknown allowance %', p_kind; end if;
  insert into public.account_usage (user_id) values (p_user) on conflict (user_id) do nothing;
  execute format('update public.account_usage set %1$I = %1$I + 1 where user_id = $1 and %1$I < $2 returning %1$I', p_kind)
    into v using p_user, p_limit;
  return v;
end;
$$;

create or replace function public.marco_unuse(p_user uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_kind not in ('deep_audits', 'drafts', 'reaudits') then raise exception 'unknown allowance %', p_kind; end if;
  execute format('update public.account_usage set %1$I = greatest(%1$I - 1, 0) where user_id = $1', p_kind) using p_user;
end;
$$;

-- "Delete my account and data": everything the account owns. (The login itself is deleted by MarCo's server.)
create or replace function public.marco_delete_user_data(p_user uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  delete from public.share_links where owner_id = p_user;
  delete from public.brands where owner_id = p_user;   -- everything else cascades from brands
  get diagnostics n = row_count;
  delete from public.account_usage where user_id = p_user;
  delete from public.events where user_id = p_user;
  return n;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['marco_load(text)', 'marco_save(text, integer, jsonb)', 'marco_brand_of(text, text)',
                           'marco_use(uuid, text, integer)', 'marco_unuse(uuid, text)', 'marco_delete_user_data(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Migration: copy existing data from the old one-document-per-brand tables.
-- Existing brands have no owner: they stay viewable by link, and are attached to
-- the first signed-in account that continues them. The sample report and saved demo
-- backups become public (read-only). The old tables are kept as a backup.
-- ---------------------------------------------------------------------------

create or replace function public.marco_migrate_v1()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r       record;
  vis     text;
  payload jsonb;
  n       integer := 0;
begin
  if to_regclass('public.marco_brands') is null then return 0; end if;
  for r in select brand_id, data from public.marco_brands loop
    continue when exists (select 1 from public.brands where id = r.brand_id);
    vis := case
      when exists (select 1 from public.marco_index i where i.brand_id = r.brand_id and (i.key = 'sample' or i.key like 'backup:%')) then 'public'
      else 'private' end;
    payload := jsonb_set(r.data, '{brands}', coalesce((
      select jsonb_agg(case when b->>'id' = r.brand_id then b || jsonb_build_object('visibility', vis) else b end)
        from jsonb_array_elements(coalesce(r.data->'brands', '[]'::jsonb)) b), '[]'::jsonb));
    perform public.marco_save(r.brand_id, 0, payload);
    n := n + 1;
  end loop;
  insert into public.settings (key, value)
    select 'sample_brand_id', brand_id from public.marco_index where key = 'sample'
    on conflict (key) do nothing;
  return n;
end;
$$;

revoke all on function public.marco_migrate_v1() from public, anon, authenticated;

select public.marco_migrate_v1() as brands_migrated;

-- Finish the copied rows' link checks now, so any later step in the same run (for example an extra
-- "enable row level security" the SQL editor may add) can change these tables.
set constraints all immediate;
