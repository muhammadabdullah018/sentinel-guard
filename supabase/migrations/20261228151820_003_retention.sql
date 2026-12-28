-- Message text is wiped after 30 days. The reasons quote it, so they are wiped too.
-- The hash, scores and verdict stay (TBD-01).

create function private.wipe_old_payloads() returns bigint language sql security definer set search_path = ''
  as $$
    with wiped as (
      update public.scan_events set payload_text = null, indicators = '{"text": [], "url": []}'
      where payload_text is not null and created_at < now() - interval '30 days' returning 1)
    select count(*) from wiped
  $$;
revoke all on function private.wipe_old_payloads() from public;

do $$ begin
  if exists (select from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('wipe-old-payloads', '17 3 * * *', 'select private.wipe_old_payloads()');
  else
    raise notice 'pg_cron is not available: old payloads will not be wiped automatically';
  end if;
end $$;
