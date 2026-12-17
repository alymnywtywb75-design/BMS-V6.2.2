-- Run ONLY after creating your own BMS account and confirming its email.
-- Replace the email below with the exact owner account email.
do $$
declare owner_id uuid; matches integer;
begin
  select count(*) into matches
  from auth.users where lower(email) = lower('REPLACE-WITH-YOUR-OWNER-EMAIL');
  if matches <> 1 then
    raise exception 'Expected exactly one matching owner account; found %', matches;
  end if;
  select id into owner_id from auth.users where lower(email) = lower('REPLACE-WITH-YOUR-OWNER-EMAIL');
  insert into public.bms_admins(user_id) values (owner_id)
  on conflict (user_id) do nothing;
end $$;
