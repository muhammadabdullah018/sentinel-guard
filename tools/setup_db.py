"""Prepare the sentinel-guard Supabase project. Safe to run again.

Needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and DATABASE_URL_ADMIN in .env. It creates the
missing secrets, the tables and rules, one organisation, its first API key and default settings,
and links the operator user to the organisation. It never prints a secret.

Usage: .venv/Scripts/python tools/setup_db.py operator@example.com
"""
import json
import secrets
import sys
from pathlib import Path
from urllib.parse import quote, urlsplit, urlunsplit

import psycopg
import psycopg.sql
from cryptography.fernet import Fernet
from dotenv import dotenv_values, set_key

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from api.security import encrypt_key, hash_key, new_api_key  # noqa: E402

ENV = ROOT / ".env"
MIGRATIONS = ROOT / "supabase" / "migrations"
LAST_WITHOUT_HISTORY = "20261228151820"  # earlier versions of this script ran the files up to here and kept no history


def migrate(c):
    """Run the files in supabase/migrations that this database does not have yet, oldest first.

    The history is the one the Supabase CLI and its GitHub integration keep, so none of them runs a file twice."""
    c.execute("create schema if not exists supabase_migrations")
    c.execute("create table if not exists supabase_migrations.schema_migrations "
              "(version text not null primary key, statements text[], name text)")
    done = {row[0] for row in c.execute("select version from supabase_migrations.schema_migrations")}
    unlisted = not done and c.execute("select to_regclass('public.scan_events')").fetchone()[0]
    applied = []
    for path in sorted(MIGRATIONS.glob("*.sql")):
        version, name = path.stem.split("_", 1)
        if version in done:
            continue
        sql = path.read_text(encoding="utf-8")
        with c.transaction():
            if not (unlisted and version <= LAST_WITHOUT_HISTORY):
                c.execute(sql)
                applied.append(name)
            c.execute("insert into supabase_migrations.schema_migrations (version, name, statements) values (%s, %s, %s)", (version, name, [sql]))
    return applied


def api_address(admin, password):
    """Same host, other user. The Supabase pooler wants the project reference after the user name."""
    parts = urlsplit(admin)
    _, dot, reference = (parts.username or "").partition(".")
    host = parts.hostname + (f":{parts.port}" if parts.port else "")
    return urlunsplit(parts._replace(netloc=f"sentinel_api{dot}{reference}:{quote(password, safe='')}@{host}"))


def main(email):
    if not ENV.exists():
        raise SystemExit("There is no .env file. Copy .env.example to .env and fill in the first three values.")
    env = dotenv_values(ENV)
    missing = [k for k in ("SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "DATABASE_URL_ADMIN") if not env.get(k)]
    if missing:
        raise SystemExit("Fill these in .env first: " + ", ".join(missing))
    for name, value in (("KEY_ENCRYPTION_SECRET", Fernet.generate_key().decode()), ("IP_HASH_SECRET", secrets.token_urlsafe(32))):
        if not env.get(name):
            set_key(ENV, name, value)
    env = dotenv_values(ENV)

    thresholds = json.loads((ROOT / "models" / "manifest.json").read_text(encoding="utf-8"))["thresholds"]
    new_values = {}  # written to .env only after the database has accepted everything
    try:
        psycopg.conninfo.conninfo_to_dict(env["DATABASE_URL_ADMIN"])
    except psycopg.ProgrammingError:  # its message repeats the address, password included
        raise SystemExit("DATABASE_URL_ADMIN is not a database address. It starts with postgresql://. Copy it again from Supabase.") from None
    with psycopg.connect(env["DATABASE_URL_ADMIN"], connect_timeout=10, prepare_threshold=None) as c:
        ours = c.execute("select to_regclass('public.scan_events')").fetchone()[0]
        tables = c.execute("select count(*) from pg_tables where schemaname = 'public'").fetchone()[0]
        if not ours and tables:
            # Protects any other project whose address was pasted by mistake.
            raise SystemExit("This database already has other tables. Use the new, empty sentinel-guard project.")
        applied = migrate(c)
        if applied:
            print("Tables and access rules applied: " + ", ".join(applied))
        if not env.get("DATABASE_URL_API"):
            password = secrets.token_urlsafe(32)
            # Send the hash PostgreSQL would store, so the password itself never reaches a server log.
            hashed = c.pgconn.encrypt_password(password.encode(), b"sentinel_api", b"scram-sha-256").decode()
            c.execute(psycopg.sql.SQL("alter role sentinel_api password {}").format(hashed))
            new_values["DATABASE_URL_API"] = api_address(env["DATABASE_URL_ADMIN"], password)
        org = c.execute("select org_id from public.organizations order by created_at limit 1").fetchone()
        org = org[0] if org else c.execute("insert into public.organizations (name) values ('Sentinel-Guard') returning org_id").fetchone()[0]
        new_values["ORG_ID"] = str(org)  # not a secret; the live sender needs it
        t = thresholds
        c.execute("insert into public.detection_settings (org_id, malicious_threshold, suspicious_threshold, w_nlp, w_url) "
                  "values (%s, %s, %s, %s, %s) on conflict (org_id) do nothing",
                  (org, t["malicious"], t["suspicious"], t["w_nlp"], t["w_url"]))
        if not c.execute("select 1 from public.api_keys where org_id = %s and status = 'active'", (org,)).fetchone():
            key = new_api_key()
            c.execute("insert into public.api_keys (org_id, key_hash, key_encrypted) values (%s, %s, %s)",
                      (org, hash_key(key), encrypt_key(key, env["KEY_ENCRYPTION_SECRET"])))
            print("First API key created. See it in System Config after signing in.")
        linked = c.execute("update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}') || %s::jsonb "
                           "where lower(email) = lower(%s)", (json.dumps({"org_id": str(org)}), email)).rowcount
    for name, value in new_values.items():
        set_key(ENV, name, value)
    if "DATABASE_URL_API" in new_values:
        print("API database user ready.")
    if not linked:
        print("No user has that email. Create it in Supabase (Authentication > Users), then run this again.")
    else:
        print("Operator linked. Sign out and in again if you were already signed in.")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
