-- MarCo Phase 3: feedback on findings ("Is this finding right? Yes / No").
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run more than once.
-- Run supabase/phase2.sql first.

create table if not exists public.finding_feedback (
  id                     text primary key,
  owner_id               uuid not null,
  brand_id               text not null references public.brands (id) on delete cascade,
  audit_id               text not null,
  finding_id             text not null,                 -- a claim, gap or deep-audit issue id
  finding_type           text not null check (finding_type in ('finding', 'issue')),
  label                  text not null,                 -- the label MarCo gave (accurate, inaccurate, ...)
  potential              boolean not null,
  verdict                text not null check (verdict in ('yes', 'no')),
  reason                 text check (reason in ('wrong_fact', 'wrong_label', 'not_relevant', 'other')),
  note                   text,
  model_id               text,
  prompt_id              text,
  prompt_version         integer,
  analysis_prompt_version text,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (owner_id, finding_id)
);
create index if not exists finding_feedback_audit on public.finding_feedback (audit_id);

alter table public.finding_feedback enable row level security;
revoke all on public.finding_feedback from anon, authenticated;
grant select, insert, update, delete on public.finding_feedback to service_role;
drop policy if exists "owner can read" on public.finding_feedback;
create policy "owner can read" on public.finding_feedback for select to authenticated using (owner_id = (select auth.uid()));
grant select on public.finding_feedback to authenticated;

-- Deleting an account also deletes its feedback.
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
  return n;
end;
$$;
revoke all on function public.marco_delete_user_data(uuid) from public, anon, authenticated;
grant execute on function public.marco_delete_user_data(uuid) to service_role;
