"""The migrations as Supabase applies them, and what a stranger with the public key can reach."""
import json
import sys
from pathlib import Path

import psycopg
import pytest

sys.path.insert(0, str(Path(__file__).parents[1]))
import setup_db  # noqa: E402

FILES = [p.stem.split("_", 1) for p in sorted(setup_db.MIGRATIONS.glob("*.sql"))]
LINK = (setup_db.ROOT / "supabase" / "link_operator.sql").read_text(encoding="utf-8")
OTHER = "bbbbbbbb-0000-4000-8000-000000000002"
READABLE = {"scan_events", "stream_truth"}


def history(c):
    return [list(r) for r in c.execute("select version, name from supabase_migrations.schema_migrations order by version")]


@pytest.fixture(scope="module")
def admin(tmp_path_factory):
    """A brand-new project after tools/setup_db.py: an empty database and one user who can sign in."""
    pgserver = pytest.importorskip("pgserver", reason="pgserver is not installed: the migrations are not tested")
    folder = tmp_path_factory.mktemp("pg")
    server = pgserver.get_server(folder / "data", cleanup_mode="stop")
    settings = folder / "settings"
    settings.write_text(f"SUPABASE_URL=x\nSUPABASE_PUBLISHABLE_KEY=x\nDATABASE_URL_API=x\nDATABASE_URL_ADMIN={server.get_uri()}\n", encoding="utf-8")
    with psycopg.connect(server.get_uri(), autocommit=True) as c, pytest.MonkeyPatch.context() as patch:
        c.execute((setup_db.ROOT / "supabase" / "local_stub.sql").read_text(encoding="utf-8"))
        # Only the columns of Supabase's own table that we touch.
        c.execute("create table auth.users (email text, raw_app_meta_data jsonb)")
        c.execute("insert into auth.users values ('Person@example.com', '{\"provider\": \"email\"}'), ('other@example.com', null)")
        patch.setattr(setup_db, "ENV", settings)
        setup_db.main("person@example.com")
        yield c
    server.cleanup()


def users(c):
    return dict(c.execute("select email, raw_app_meta_data from auth.users").fetchall())


def only_organisation(c):
    (org,), = c.execute("select org_id::text from organizations").fetchall()
    return org


def test_the_live_versions_keep_their_names():
    # These three are in the history of the live project. Another name would run them a second time.
    assert FILES[:3] == [["20261228151737", "001_schema"], ["20261228151757", "002_rls"], ["20261228151820", "003_retention"]]


def test_a_new_project_has_its_history_and_operator_and_a_second_run_changes_nothing(admin):
    def state():
        return history(admin), users(admin), only_organisation(admin), admin.execute("select key_hash from api_keys").fetchall()

    before = state()
    assert before[0] == FILES and len(before[3]) == 1
    assert before[1] == {"Person@example.com": {"provider": "email", "org_id": before[2]}, "other@example.com": None}
    setup_db.main("person@example.com")
    assert state() == before


def test_tables_made_without_a_history_are_listed_and_not_made_again(admin):
    with admin.transaction(force_rollback=True):
        admin.execute("drop schema supabase_migrations cascade; drop table mail_log")  # such a project is older than Mail Guard
        assert setup_db.migrate(admin) == [name for _, name in FILES[3:]]
        assert history(admin) == FILES


def test_a_later_migration_is_picked_up_once(admin, tmp_path, monkeypatch):
    (tmp_path / "29990101000000_later.sql").write_text("create table private.later (n int)", encoding="utf-8")
    monkeypatch.setattr(setup_db, "MIGRATIONS", tmp_path)
    with admin.transaction(force_rollback=True):
        assert setup_db.migrate(admin) == ["later"] and setup_db.migrate(admin) == []
        assert admin.execute("select to_regclass('private.later')").fetchone()[0]


def test_a_failed_migration_leaves_no_trace(admin, tmp_path, monkeypatch):
    (tmp_path / "29990101000000_broken.sql").write_text("create table private.half (n int); select 1/0", encoding="utf-8")
    monkeypatch.setattr(setup_db, "MIGRATIONS", tmp_path)
    with pytest.raises(psycopg.errors.DivisionByZero):
        setup_db.migrate(admin)
    assert history(admin) == FILES and not admin.execute("select to_regclass('private.half')").fetchone()[0]


def become(c, role, claims):
    c.execute(f"set local role {role}")
    c.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps(claims),))


STRANGERS = {"public key only": ("anon", {"role": "anon"}),
             "account without organisation": ("authenticated", {"app_metadata": {}}),
             "organisation in the part a user can edit": ("authenticated", {"app_metadata": {}, "user_metadata": {"org_id": "THE ORG"}}),
             "account of another organisation": ("authenticated", {"app_metadata": {"org_id": OTHER}})}


@pytest.fixture
def one_event(admin):
    org = only_organisation(admin)
    with admin.transaction(force_rollback=True):
        admin.execute("insert into scan_events (event_id, org_id, payload_hash, nlp_score, composite_score, verdict, low_confidence, urls_truncated, "
                      "language, language_confidence, indicators, nlp_model_version, url_model_version, source_ip_hash) "
                      "values (gen_random_uuid(), %s, 'h', 0, 0, 'Safe', false, false, 'en', 1, '{}', 't', 'u', 'i')", (org,))
        with admin.transaction(force_rollback=True):
            become(admin, "authenticated", {"app_metadata": {"org_id": org}})
            assert len(admin.execute("select * from scan_events").fetchall()) == 1  # the operator does see it
        yield org


@pytest.mark.parametrize("role, claims", STRANGERS.values(), ids=STRANGERS)
def test_a_stranger_reads_and_changes_nothing(admin, one_event, role, claims):
    claims = json.loads(json.dumps(claims).replace("THE ORG", one_event))
    tables = [r[0] for r in admin.execute("select tablename from pg_tables where schemaname = 'public'")]
    assert READABLE < set(tables)
    for table in tables:
        for statement in ("select * from {}", "insert into {} default values", "update {} set org_id = null", "delete from {}", "truncate {}"):
            with admin.transaction(force_rollback=True):
                become(admin, role, claims)
                if statement.startswith("select") and role == "authenticated" and table in READABLE:
                    assert admin.execute(statement.format(table)).fetchall() == []
                else:
                    with pytest.raises(psycopg.errors.InsufficientPrivilege), admin.transaction():
                        admin.execute(statement.format(table))


def test_strangers_can_call_only_the_function_that_reads_their_own_token(admin):
    can = admin.execute("select r, p.proname from pg_proc p, unnest(array['anon', 'authenticated']) r where pronamespace in "
                        "('public'::regnamespace, 'private'::regnamespace) and has_function_privilege(r, p.oid, 'execute')").fetchall()
    assert can == [("authenticated", "operator_org")]


def test_the_migration_history_is_not_readable(admin):
    assert not admin.execute("select has_schema_privilege('anon', 'supabase_migrations', 'usage') "
                             "or has_schema_privilege('authenticated', 'supabase_migrations', 'usage')").fetchone()[0]


def test_what_a_later_migration_creates_starts_closed(admin):
    """Migrations go live on push, so a forgotten rule must not open a table to the internet."""
    with admin.transaction(force_rollback=True):
        admin.execute("create table public.later (id bigserial); create function public.later() returns int language sql security definer as 'select 1'")
        for role in ("anon", "authenticated"):
            open_to = admin.execute("""
                select 'table ' || p from unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p
                  where has_table_privilege(%(r)s, 'public.later', p)
                union all select 'sequence ' || p from unnest(array['usage', 'select', 'update']) p
                  where has_sequence_privilege(%(r)s, 'public.later_id_seq', p)
                union all select 'function' where has_function_privilege(%(r)s, 'public.later()', 'execute')""", {"r": role}).fetchall()
            assert open_to == []


def link(c, email):
    row, = c.execute(LINK.replace("operator@example.com", email)).fetchall()
    return row


@pytest.fixture
def unlinked(admin):
    with admin.transaction(force_rollback=True):
        admin.execute("update auth.users set raw_app_meta_data = raw_app_meta_data - 'org_id'")
        yield admin


def test_link_operator_links_that_user_only(unlinked):
    row = link(unlinked, " person@Example.com ")
    assert row[0] == "Person@example.com" and row[1].startswith("Linked")
    assert users(unlinked) == {"Person@example.com": {"provider": "email", "org_id": only_organisation(unlinked)}, "other@example.com": None}


def test_link_operator_says_when_there_is_no_such_user(unlinked):
    before = users(unlinked)
    assert link(unlinked, "nobody@example.com") == (
        "nobody@example.com", "NOT linked: no user has this email. Create it in Authentication > Users, then run this again.")
    assert users(unlinked) == before


@pytest.mark.parametrize("total, change", [(2, "insert into organizations (name) values ('Second')"), (0, "truncate organizations cascade")])
def test_link_operator_does_not_guess_between_organisations(unlinked, total, change):
    before = users(unlinked)
    unlinked.execute(change)
    assert link(unlinked, "person@example.com")[1].startswith(f"NOT linked: there are {total} organisations")
    assert users(unlinked) == before
