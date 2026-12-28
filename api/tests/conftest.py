from pathlib import Path

import psycopg
import pytest

from api.db import Store

SQL = Path(__file__).parents[2] / "supabase"
ORG_A, ORG_B = "aaaaaaaa-0000-4000-8000-000000000001", "bbbbbbbb-0000-4000-8000-000000000002"

# What Supabase already has and a plain PostgreSQL does not.
SUPABASE_PARTS = """
create role anon; create role authenticated;
create schema auth; grant usage on schema auth to authenticated;
create function auth.jwt() returns jsonb language sql stable
  as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create publication supabase_realtime;
alter default privileges in schema public grant all on tables to anon, authenticated;
"""


@pytest.fixture(scope="session")
def database(tmp_path_factory):
    """A real PostgreSQL on this machine with our migrations. Not Supabase itself."""
    pgserver = pytest.importorskip("pgserver", reason="pgserver is not installed: database rules are not tested")
    server = pgserver.get_server(tmp_path_factory.mktemp("pg"), cleanup_mode="stop")
    admin = server.get_uri()
    with psycopg.connect(admin, autocommit=True) as c:
        c.execute(SUPABASE_PARTS)
        for name in ("001_schema.sql", "002_rls.sql", "003_retention.sql"):
            c.execute((SQL / name).read_text(encoding="utf-8"))
        for org, name in ((ORG_A, "A"), (ORG_B, "B")):
            c.execute("insert into organizations (org_id, name) values (%s, %s)", (org, name))
            c.execute("insert into detection_settings (org_id, malicious_threshold, suspicious_threshold) "
                      "values (%s, 0.6, 0.3)", (org,))
            c.execute("insert into api_keys (org_id, key_hash, key_encrypted) values (%s, %s, 'x')", (org, f"hash-{name}"))
    yield {"admin": admin, "api": admin.replace("postgres:@", "sentinel_api:@")}
    server.cleanup()


@pytest.fixture
def store(database):
    with psycopg.connect(database["admin"], autocommit=True) as c:
        c.execute("truncate scan_events, stream_truth")
    s = Store(database["api"])
    s.open()
    yield s
    s.close()
