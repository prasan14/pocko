create table public.pocko_push_devices (
  endpoint text primary key check (length(endpoint) between 1 and 2048),
  user_id uuid not null references auth.users(id) on delete cascade,
  subscription jsonb not null check (
    jsonb_typeof(subscription) = 'object'
    and subscription->>'endpoint' is not null
    and subscription->>'endpoint' = endpoint
  ),
  created_at timestamptz not null default now(),
  tested_at timestamptz,
  attempted_at timestamptz,
  last_sent_on date
);

create index pocko_push_devices_owner on public.pocko_push_devices (user_id);
alter table public.pocko_push_devices enable row level security;
revoke all on public.pocko_push_devices from public, anon, authenticated;
grant select, insert, update, delete on public.pocko_push_devices to service_role;

create function public.pocko_register_push_device(p_user uuid, p_endpoint text, p_subscription jsonb)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text, 157037));

  if not exists (
    select 1 from public.pocko_push_devices
    where user_id = p_user and endpoint = p_endpoint
  ) and (
    select count(*) from public.pocko_push_devices where user_id = p_user
  ) >= 10 then
    return false;
  end if;

  insert into public.pocko_push_devices (endpoint, user_id, subscription)
  values (p_endpoint, p_user, p_subscription)
  on conflict (endpoint) do update set subscription = excluded.subscription
    where public.pocko_push_devices.user_id = p_user;

  return found;
end;
$$;

revoke all on function public.pocko_register_push_device(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.pocko_register_push_device(uuid, text, jsonb) to service_role;

create function public.pocko_claim_push_devices()
returns table (endpoint text, subscription jsonb, delivery_day date)
language plpgsql
security definer
set search_path = ''
as $$
declare
  local_now timestamp := pg_catalog.timezone('Asia/Kolkata', statement_timestamp());
  day_to_send date := local_now::date;
begin
  return query
  with eligible as (
    select device.endpoint from public.pocko_push_devices as device
    where (device.last_sent_on is null or device.last_sent_on < day_to_send)
      and (device.attempted_at is null or device.attempted_at < statement_timestamp() - interval '10 minutes')
      and pocko_private.push_due(device.user_id, day_to_send, local_now::time >= time '20:00')
    order by device.attempted_at nulls first, device.created_at
    limit 50
    for update of device skip locked
  )
  update public.pocko_push_devices as device
    set attempted_at = statement_timestamp()
    from eligible where device.endpoint = eligible.endpoint
    returning device.endpoint, device.subscription, day_to_send;
end;
$$;

revoke all on function public.pocko_claim_push_devices() from public, anon, authenticated;
grant execute on function public.pocko_claim_push_devices() to service_role;
