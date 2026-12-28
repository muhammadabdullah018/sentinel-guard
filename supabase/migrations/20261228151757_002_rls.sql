-- Who may read and write what (FR-42, BR-10).

create role sentinel_api login nobypassrls;  -- tools/setup_db.py sets its password
create schema private;
grant usage on schema private to sentinel_api;
grant usage on schema public to sentinel_api;

alter table public.organizations enable row level security;
alter table public.api_keys enable row level security;
alter table public.detection_settings enable row level security;
alter table public.scan_events enable row level security;
alter table public.stream_truth enable row level security;

-- Supabase gives new public tables to these roles by default. Take that back, then grant the little that is needed.
revoke all on public.organizations, public.api_keys, public.detection_settings, public.scan_events, public.stream_truth
  from public, anon, authenticated;
grant select on public.scan_events, public.stream_truth to authenticated;
grant select, insert on public.scan_events, public.stream_truth to sentinel_api;  -- events are never edited
grant select, insert on public.api_keys to sentinel_api;
grant update (status, revoked_at) on public.api_keys to sentinel_api;
grant select on public.detection_settings to sentinel_api;
grant update (malicious_threshold, suspicious_threshold, w_nlp, w_url, updated_at) on public.detection_settings to sentinel_api;

-- The API sets app.org_id in every transaction, after it has checked the caller.
create function private.api_org() returns uuid language sql stable set search_path = ''
  as $$ select nullif(current_setting('app.org_id', true), '')::uuid $$;
-- The dashboard reads as the signed-in operator. app_metadata cannot be changed by the user.
create function private.operator_org() returns uuid language sql stable set search_path = ''
  as $$ select (auth.jwt() -> 'app_metadata' ->> 'org_id')::uuid $$;
revoke all on function private.api_org(), private.operator_org() from public;
grant execute on function private.api_org() to sentinel_api;
grant usage on schema private to authenticated;
grant execute on function private.operator_org() to authenticated;

create policy api_keys_api on public.api_keys for all to sentinel_api
  using (org_id = (select private.api_org())) with check (org_id = (select private.api_org()));
create policy settings_api on public.detection_settings for all to sentinel_api
  using (org_id = (select private.api_org())) with check (org_id = (select private.api_org()));
create policy events_api on public.scan_events for all to sentinel_api
  using (org_id = (select private.api_org())) with check (org_id = (select private.api_org()));
create policy truth_api on public.stream_truth for all to sentinel_api
  using (org_id = (select private.api_org())) with check (org_id = (select private.api_org()));
create policy events_operator on public.scan_events for select to authenticated
  using (org_id = (select private.operator_org()));
create policy truth_operator on public.stream_truth for select to authenticated
  using (org_id = (select private.operator_org()));

-- Before the key is checked the organisation is unknown, so row rules cannot apply yet.
-- This function reveals one thing only: which organisation an active key belongs to.
create function private.resolve_api_key(p_hash text) returns uuid
  language sql stable security definer set search_path = ''
  as $$ select org_id from public.api_keys where key_hash = p_hash and status = 'active' $$;
revoke all on function private.resolve_api_key(text) from public;
grant execute on function private.resolve_api_key(text) to sentinel_api;

-- Send every new event to the live dashboard (FR-40).
do $$ begin
  if exists (select from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.scan_events;
    alter publication supabase_realtime add table public.stream_truth;
  end if;
end $$;
