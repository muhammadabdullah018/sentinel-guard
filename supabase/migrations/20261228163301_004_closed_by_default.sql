-- Supabase opens every new table, sequence and function in "public" to anyone who has the public key.
-- Take that back, so a later migration that forgets its access rules exposes nothing.
-- From now on each migration must grant what it needs, as 002_rls does. Existing grants do not change.

alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
-- PostgreSQL itself lets everyone run a new function. This can only be taken back for all schemas together.
alter default privileges for role postgres revoke execute on functions from public;
