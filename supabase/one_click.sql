-- The open account behind the one-click button. Run once in Supabase > SQL Editor, then run tools/one_click.py.
--
-- It may look at the scans and make new ones. The website refuses it the API key and the settings (view_only).
-- It has no password until the script sets one, and cannot sign in before that.
-- To switch the button off: remove ONE_CLICK_PASSWORD on Vercel, and delete this user under Authentication > Users.

with account as (
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    confirmation_token, recovery_token, email_change_token_new, email_change, created_at, updated_at)
  select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', 'dashboard@sentinel-guard.invalid', '', now(),
    jsonb_build_object('provider', 'email', 'providers', array['email'], 'org_id', o.org_id, 'view_only', true), '{}', '', '', '', '', now(), now()
  from (select min(org_id::text) as org_id from public.organizations having count(*) = 1) o
  where not exists (select 1 from auth.users where email = 'dashboard@sentinel-guard.invalid')
  returning id, email
)
insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
select id::text, id, jsonb_build_object('sub', id, 'email', email, 'email_verified', true), 'email', now(), now() from account;

-- The scoring service's database user may set the password of this one account and of no other.
create or replace function private.set_one_click_password(new_password text) returns boolean language sql security definer set search_path = ''
  as $$
    with done as (
      update auth.users set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf', 10)), updated_at = now()
      where email = 'dashboard@sentinel-guard.invalid' and length(new_password) >= 32 returning 1)
    select exists (select 1 from done)
  $$;
revoke all on function private.set_one_click_password(text) from public, anon, authenticated;
grant execute on function private.set_one_click_password(text) to sentinel_api;
