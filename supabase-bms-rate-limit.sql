-- BMS distributed rate limiting. Apply once in Supabase SQL Editor.
-- The Edge Function calls this RPC with the caller's JWT; auth.uid() is authoritative.
create table if not exists public.bms_rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('create', 'unlock')),
  window_start timestamptz not null,
  request_count integer not null check (request_count >= 0),
  expires_at timestamptz not null,
  primary key (user_id, action)
);

alter table public.bms_rate_limits enable row level security;
alter table public.bms_rate_limits force row level security;
revoke all on public.bms_rate_limits from public, anon, authenticated;

create or replace function public.bms_consume_rate_limit(
  p_user_id uuid,
  p_action text,
  p_window_seconds integer,
  p_limit integer
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_window timestamptz;
  v_count integer;
  v_expected_limit integer;
begin
  if auth.uid() is null or p_user_id is null
     or auth.uid() is distinct from p_user_id then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  if p_action is null or p_action not in ('create', 'unlock') then
    raise exception 'invalid rate limit action' using errcode = '22023';
  end if;

  v_expected_limit := case
    when p_action = 'create' then 10
    when p_action = 'unlock' then 30
  end;

  if p_window_seconds is distinct from 60
     or p_limit is distinct from v_expected_limit then
    raise exception 'invalid rate limit policy' using errcode = '22023';
  end if;

  v_window := to_timestamp(
    floor(extract(epoch from v_now) / 60) * 60
  );

  insert into public.bms_rate_limits(user_id, action, window_start, request_count, expires_at)
  values (p_user_id, p_action, v_window, 1, v_window + interval '120 seconds')
  on conflict (user_id, action) do update
    set window_start = excluded.window_start,
        request_count = case when public.bms_rate_limits.window_start = excluded.window_start
                             then public.bms_rate_limits.request_count + 1 else 1 end,
        expires_at = excluded.expires_at
  returning request_count into v_count;

  -- Opportunistic bounded cleanup; expired rows do not participate in the upsert window.
  delete from public.bms_rate_limits where expires_at < v_now;
  return v_count <= p_limit;
end;
$$;

revoke all on function public.bms_consume_rate_limit(uuid, text, integer, integer) from public, anon;
grant execute on function public.bms_consume_rate_limit(uuid, text, integer, integer) to authenticated;
comment on function public.bms_consume_rate_limit(uuid, text, integer, integer) is
  'Atomic per-user, per-action fixed-window rate limiter for BMS vault operations; caller identity is checked using auth.uid().';
