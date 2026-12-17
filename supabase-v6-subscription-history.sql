-- BMS V6: Subscription history upgrade
-- Additive function replacement only.
-- Does not delete or modify existing tables, policies, or workspace data.

begin;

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
declare
  v_before public.bms_subscriptions%rowtype;
begin
  if not public.bms_is_admin() then
    raise exception 'Not authorized';
  end if;

  if target_user_id is null then
    raise exception 'Target account is required';
  end if;

  if new_plan is null or new_plan not in ('trial','basic','pro','enterprise') then
    raise exception 'Invalid plan';
  end if;

  if new_status is null or new_status not in (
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

  select *
  into v_before
  from public.bms_subscriptions
  where user_id = target_user_id
  for update;

  if not found then
    raise exception 'Account subscription not found';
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
      'before', jsonb_build_object(
        'plan', v_before.plan,
        'status', v_before.status,
        'trial_ends_at', v_before.trial_ends_at,
        'current_period_end', v_before.current_period_end
      ),
      'after', jsonb_build_object(
        'plan', new_plan,
        'status', new_status,
        'trial_ends_at', case
          when new_status = 'trial' then trial_end
          else v_before.trial_ends_at
        end,
        'current_period_end', case
          when new_status = 'active' then period_end
          else null
        end
      ),
      'plan', new_plan,
      'status', new_status,
      'period_end', period_end,
      'trial_end', trial_end
    )
  );
end;
$$;

commit;
