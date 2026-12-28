-- What Mail Guard did with each mail (docs/MAIL-GUARD.md). The mail text itself is in scan_events.

create table public.mail_log (
  mail_id uuid primary key,
  org_id uuid not null references public.organizations,
  event_id uuid references public.scan_events,
  created_at timestamptz not null default now(),
  sender text not null,
  subject text not null,
  test_kind text check (test_kind in ('phishing', 'safe', 'changed')),
  verdict text check (verdict in ('Safe', 'Suspicious', 'Malicious')),  -- null: not checked, never "Safe"
  place text not null check (place in ('inbox', 'spam', 'bin', 'erased')),
  warnings jsonb not null default '[]',
  steps jsonb not null default '[]'
);
create index mail_log_newest on public.mail_log (org_id, created_at desc);

alter table public.mail_log enable row level security;
revoke all on public.mail_log from public, anon, authenticated;
grant select, insert on public.mail_log to sentinel_api;
grant update (event_id, verdict, place, warnings, steps) on public.mail_log to sentinel_api;
create policy mail_api on public.mail_log for all to sentinel_api
  using (org_id = (select private.api_org())) with check (org_id = (select private.api_org()));

-- Sender, subject and notes are personal data too, so the nightly wipe also covers them.
-- "or replace" keeps the owner and the permissions of the function. It still returns the number of wiped scans.
create or replace function private.wipe_old_payloads() returns bigint language sql security definer set search_path = ''
  as $$
    with wiped as (
      update public.scan_events set payload_text = null, indicators = '{"text": [], "url": []}'
      where payload_text is not null and created_at < now() - interval '30 days' returning 1),
    mail as (
      update public.mail_log set sender = '', subject = '',
        steps = (select coalesce(jsonb_agg(s.step || '{"note": ""}' order by s.n), '[]')
                 from jsonb_array_elements(steps) with ordinality as s(step, n))
      where created_at < now() - interval '30 days'
        and (sender <> '' or subject <> '' or jsonb_path_exists(steps, '$[*] ? (@.note <> "")')))
    select count(*) from wiped
  $$;
