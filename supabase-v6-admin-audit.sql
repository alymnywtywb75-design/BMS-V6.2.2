-- BMS V6 — additive owner audit feed
-- Apply only after the successful BMS V5.1 final migration.
-- This migration does not replace existing tables, policies, or workspace data.

begin;

create or replace function public.bms_admin_list_audit(result_limit integer default 100)
returns table (
  id uuid,
  actor_user_id uuid,
  actor_email text,
  target_user_id uuid,
  target_email text,
  action text,
  details jsonb,
  created_at timestamptz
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
    l.id,
    l.actor_user_id,
    actor.email::text,
    l.target_user_id,
    target.email::text,
    l.action,
    l.details,
    l.created_at
  from public.bms_audit_log as l
  left join auth.users as actor on actor.id = l.actor_user_id
  left join auth.users as target on target.id = l.target_user_id
  order by l.created_at desc
  limit greatest(1, least(coalesce(result_limit, 100), 500));
end;
$$;

revoke all on function public.bms_admin_list_audit(integer) from public, anon;
grant execute on function public.bms_admin_list_audit(integer) to authenticated;

comment on function public.bms_admin_list_audit(integer) is
  'Owner-only read access to recent administrative audit events; bounded to 500 rows.';

commit;
