-- BMS V5.1 Secure SaaS Control Plane
-- Run ONLY after supabase-schema.sql
-- Owner must be added separately through OWNER-SETUP.sql.

-- 1. Core control-plane tables
create table if not exists public.bms_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.bms_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'trial'
    check (plan in ('trial','basic','pro','enterprise')),
  status text not null default 'trial'
    check (status in ('trial','active','past_due','suspended','cancelled')),
  trial_ends_at timestamptz not null default (now() + interval '7 days'),
  current_period_end timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.bms_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  target_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 2. Lock down control-plane tables
alter table public.bms_admins enable row level security;
alter table public.bms_admins force row level security;

alter table public.bms_subscriptions enable row level security;
alter table public.bms_subscriptions force row level security;

alter table public.bms_audit_log enable row level security;
alter table public.bms_audit_log force row level security;

drop policy if exists bms_subscription_read_own
on public.bms_subscriptions;

create policy bms_subscription_read_own
on public.bms_subscriptions
for select to authenticated
using (auth.uid() = user_id);

revoke all on public.bms_admins from anon, authenticated, public;
revoke all on public.bms_subscriptions from anon, public;
revoke all on public.bms_audit_log from anon, authenticated, public;

grant select on public.bms_subscriptions to authenticated;

-- 3. Owner authorization
create or replace function public.bms_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.bms_admins a
    where a.user_id = auth.uid()
  );
$$;

revoke all on function public.bms_is_admin() from public;
grant execute on function public.bms_is_admin() to authenticated;

-- 4. Current account access
create or replace function public.bms_get_my_access()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.bms_subscriptions%rowtype;
  admin_access boolean;
  allowed_access boolean;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  admin_access := public.bms_is_admin();

  select *
  into s
  from public.bms_subscriptions
  where user_id = auth.uid();

  if not found then
    return jsonb_build_object(
      'allowed', admin_access,
      'is_admin', admin_access,
      'status', 'missing',
      'plan', null,
      'trial_ends_at', null,
      'current_period_end', null
    );
  end if;

  allowed_access :=
    admin_access
    or (s.status = 'trial' and s.trial_ends_at > now())
    or (
      s.status = 'active'
      and s.current_period_end is not null
      and s.current_period_end > now()
    );

  return jsonb_build_object(
    'allowed', allowed_access,
    'is_admin', admin_access,
    'status', s.status,
    'plan', s.plan,
    'trial_ends_at', s.trial_ends_at,
    'current_period_end', s.current_period_end
  );
end;
$$;

revoke all on function public.bms_get_my_access() from public;
grant execute on function public.bms_get_my_access() to authenticated;

-- 5. Server-side workspace entitlement check
create or replace function public.bms_can_access_workspace()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.bms_is_admin()
    or exists (
      select 1
      from public.bms_subscriptions s
      where s.user_id = auth.uid()
      and (
        (s.status = 'trial' and s.trial_ends_at > now())
        or (
          s.status = 'active'
          and s.current_period_end is not null
          and s.current_period_end > now()
        )
      )
    );
$$;

revoke all on function public.bms_can_access_workspace() from public;
grant execute on function public.bms_can_access_workspace() to authenticated;

-- 6. Enforce subscription status in workspace RLS
do $$
declare
  p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'business_workspace_data'
  loop
    execute format(
      'drop policy if exists %I on public.business_workspace_data',
      p.policyname
    );
  end loop;
end
$$;

create policy bms_workspace_select_own
on public.business_workspace_data
for select to authenticated
using (
  auth.uid() = user_id
  and public.bms_can_access_workspace()
);

create policy bms_workspace_insert_own
on public.business_workspace_data
for
insert to authenticated
with check (
  auth.uid() = user_id
  and public.bms_can_access_workspace()
);

create policy bms_workspace_update_own
on public.business_workspace_data
for update to authenticated
using (
  auth.uid() = user_id
  and public.bms_can_access_workspace()
)
with check (
  auth.uid() = user_id
  and public.bms_can_access_workspace()
);

revoke delete on public.business_workspace_data from authenticated;

-- 7. Automatic 7-day trial on account creation
create or replace function public.bms_on_user_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
insert into public.bms_subscriptions(user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists bms_create_trial_on_signup on auth.users;

create trigger bms_create_trial_on_signup
after
insert on auth.users
for each row
execute function public.bms_on_user_created();

-- Backfill accounts that existed before this migration
insert into public.bms_subscriptions(user_id)
select id
from auth.users
on conflict (user_id) do nothing;

-- 8. Owner account directory
create or replace function public.bms_admin_list_accounts()
returns table (
  user_id uuid,
  email text,
  created_at timestamptz,
  plan text,
  status text,
  trial_ends_at timestamptz,
  current_period_end timestamptz,
  workspace_updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.bms_is_admin() then
    raise exception 'Not authorized';
  end if;

  return query
  select
    u.id,
    u.email::text,
    u.created_at,
    s.plan,
    s.status,
    s.trial_ends_at,
    s.current_period_end,
    w.updated_at
  from auth.users u
  left join public.bms_subscriptions s on s.user_id = u.id
  left join public.business_workspace_data w on w.user_id = u.id
  order by u.created_at desc;
end;
$$;

revoke all on function public.bms_admin_list_accounts() from public;
grant execute on function public.bms_admin_list_accounts() to authenticated;

-- Remove the old four-argument function to avoid RPC ambiguity
drop function if exists public.bms_admin_set_subscription(
  uuid, text, text, timestamptz
);

-- 9. Owner subscription management
-- trial_end is required when status = trial.
-- period_end is required when status = active.
create or replace function public.bms_admin_set_subscription(
  target_user_id uuid,
  new_plan text,
  new_status text,
  period_end timestamptz,
  trial_end timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.bms_is_admin() then
    raise exception 'Not authorized';
  end if;

  if target_user_id is null then
    raise exception 'Target account is required';
  end if;

  if new_plan not in ('trial','basic','pro','enterprise') then
    raise exception 'Invalid plan';
  end if;

  if new_status not in (
    'trial','active','past_due','suspended','cancelled'
  ) then
    raise exception 'Invalid status';
  end if;

  if new_status = 'trial' then
    if new_plan <> 'trial' then
      raise exception 'Trial status requires the trial plan';
    end if;

    if trial_end is null or trial_end <= now() then
      raise exception 'Trial end must be in the future';
    end if;
  end if;

  if new_status = 'active' then
    if new_plan = 'trial' then
      raise exception 'Active subscription requires a paid plan';
    end if;

    if period_end is null or period_end <= now() then
      raise exception 'Subscription period end must be in the future';
    end if;
  end if;

  if new_status = 'past_due' and new_plan = 'trial' then
    raise exception 'Past-due status requires a paid plan';
  end if;

  update public.bms_subscriptions
  set
    plan = new_plan,
    status = new_status,
    trial_ends_at = case
      when new_status = 'trial' then trial_end
      else trial_ends_at
    end,
    current_period_end = case
      when new_status = 'active' then period_end
      else null
    end,
    updated_at = now()
  where user_id = target_user_id;

  if not found then
    raise exception 'Account subscription not found';
  end if;

insert into public.bms_audit_log (
    actor_user_id,
    target_user_id,
    action,
    details
  )
  values (
    auth.uid(),
    target_user_id,
    'subscription.updated',
    jsonb_build_object(
      'plan', new_plan,
      'status', new_status,
      'period_end', period_end,
      'trial_end', trial_end
    )
  );
end;
$$;

revoke all on function public.bms_admin_set_subscription(
  uuid, text, text, timestamptz, timestamptz
) from public;

grant execute on function public.bms_admin_set_subscription(
  uuid, text, text, timestamptz, timestamptz
) to authenticated;

-- 10. Documentation
comment on table public.bms_admins is
  'Owner/admin allowlist. Modify only through trusted SQL or backend administration.';

comment on table public.bms_subscriptions is
  'Server-controlled SaaS subscription and entitlement state.';

comment on table public.bms_audit_log is
  'Private audit trail for administrative subscription changes.';
