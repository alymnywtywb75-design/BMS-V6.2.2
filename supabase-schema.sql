-- Business Management Suite Cloud — workspace isolation and optimistic concurrency
-- Run the complete script in Supabase Dashboard > SQL Editor.

create table if not exists public.business_workspace_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  workspace jsonb not null default '{"customers":[],"orders":[],"services":[],"invoices":[],"expenses":[],"settings":{}}'::jsonb,
  updated_at timestamptz not null default clock_timestamp(),
  constraint business_workspace_data_workspace_is_object check (jsonb_typeof(workspace) = 'object')
);

-- Bring an existing V2/V3 table up to the expected schema without dropping user data.
alter table public.business_workspace_data
  add column if not exists workspace jsonb not null default '{}'::jsonb;
alter table public.business_workspace_data
  add column if not exists updated_at timestamptz not null default clock_timestamp();

alter table public.business_workspace_data enable row level security;
alter table public.business_workspace_data force row level security;

-- Remove every pre-existing policy on this table. Leaving an old permissive policy
-- in place can unintentionally widen access because PostgreSQL ORs permissive policies.
do $$
declare
  policy_record record;
begin
  for policy_record in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'business_workspace_data'
  loop
    execute format('drop policy if exists %I on public.business_workspace_data', policy_record.policyname);
  end loop;
end
$$;

create policy bms_workspace_select_own
on public.business_workspace_data
for select
to authenticated
using (auth.uid() = user_id);

create policy bms_workspace_insert_own
on public.business_workspace_data
for insert
to authenticated
with check (auth.uid() = user_id);

create policy bms_workspace_update_own
on public.business_workspace_data
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- No DELETE policy is granted to client users. Account/workspace deletion should
-- be handled through an explicitly authorized administrative workflow.
revoke all on table public.business_workspace_data from anon, public;
grant select, insert, update on table public.business_workspace_data to authenticated;

create or replace function public.set_business_workspace_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = clock_timestamp();
  return new;
end;
$$;

 drop trigger if exists business_workspace_updated_at on public.business_workspace_data;
create trigger business_workspace_updated_at
before update on public.business_workspace_data
for each row
execute function public.set_business_workspace_updated_at();

comment on table public.business_workspace_data is
  'One JSON workspace per authenticated user. RLS requires auth.uid() = user_id.';
comment on column public.business_workspace_data.updated_at is
  'Server-generated optimistic concurrency token; do not write from the client.';
