-- What Supabase already has and a plain PostgreSQL does not. Only for tests and tools/local_supabase.py.
create role anon; create role authenticated;
create schema auth; grant usage on schema auth to authenticated;
create function auth.jwt() returns jsonb language sql stable
  as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create publication supabase_realtime;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
