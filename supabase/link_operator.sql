-- Gives one person access to the dashboard. Paste this into Supabase > SQL Editor.
--
-- 1. Create the person first: Authentication > Users > Add user.
-- 2. Replace operator@example.com below with their email. Change nothing else.
-- 3. Press Run and read the "result" column. Safe to run again.
-- 4. If the person was already signed in, they must sign out and in again.

with input as (
  select trim('operator@example.com') as email
), organisation as (
  select count(*) as total, min(org_id::text) as org_id from public.organizations
), linked as (
  -- app_metadata can only be changed here. A user cannot edit it, which is why the access rules trust it.
  update auth.users u
  set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}') || jsonb_build_object('org_id', o.org_id)
  from input i, organisation o
  where lower(u.email) = lower(i.email) and o.total = 1
  returning u.email
)
select coalesce(l.email, i.email) as email,
  case
    when l.email is not null then 'Linked. If this person is signed in, they must sign out and in again.'
    when o.total <> 1 then 'NOT linked: there are ' || o.total || ' organisations and this script needs exactly one. Nothing was changed.'
    else 'NOT linked: no user has this email. Create it in Authentication > Users, then run this again.'
  end as result
from input i cross join organisation o left join linked l on true;
