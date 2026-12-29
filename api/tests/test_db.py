"""Database rules, on a real local PostgreSQL. Supabase Auth and Realtime are not covered here."""
import itertools
import uuid
from datetime import datetime, timedelta, timezone

import psycopg
import pytest

from api.db import StorageError, encryption, safe_cell, to_csv
from api.tests.conftest import ORG_A, ORG_B


def event(**changes):
    return {"event_id": str(uuid.uuid4()), "payload_hash": "h", "payload_text": "hello world", "nlp_score": 0.2,
            "url_score": None, "composite_score": 0.2, "verdict": "Safe", "low_confidence": False, "urls_truncated": False,
            "language": "en", "language_confidence": 0.99, "indicators": {"text": ["hello"], "url": []},
            "nlp_model_version": "text-t", "url_model_version": "url-t", "source_ip_hash": "ip"} | changes


def test_key_resolves_to_its_own_organisation_only(store):
    assert store.org_for_key("hash-A") == ORG_A and store.org_for_key("hash-B") == ORG_B
    assert store.org_for_key("nothing") is None


def test_organisation_a_cannot_read_rows_of_b(store):
    store.add_event(ORG_A, event())
    store.add_event(ORG_B, event(payload_text="secret of b"))
    rows, total = store.events(ORG_A, 0, 25)
    assert total == 1 and rows[0]["payload_text"] == "hello world"


def test_organisation_a_cannot_insert_a_row_for_b(store, database):
    with psycopg.connect(database["api"]) as c, pytest.raises(psycopg.errors.InsufficientPrivilege):
        c.execute("select set_config('app.org_id', %s, true)", (ORG_A,))
        c.execute("insert into scan_events (event_id, org_id, payload_hash, nlp_score, composite_score, verdict, low_confidence, "
                  "urls_truncated, language, language_confidence, indicators, nlp_model_version, url_model_version, source_ip_hash) "
                  "values (gen_random_uuid(), %s, 'h', 0, 0, 'Safe', false, false, 'en', 1, '{}', 't', 'u', 'i')", (ORG_B,))


def test_without_an_organisation_nothing_is_visible(store, database):
    store.add_event(ORG_A, event())
    with psycopg.connect(database["api"]) as c:
        for table in ("scan_events", "api_keys", "detection_settings", "stream_truth", "mail_log"):
            assert c.execute(f"select count(*) from {table}").fetchone()[0] == 0


@pytest.mark.parametrize("statement", ["update scan_events set verdict = 'Safe'", "delete from scan_events",
                                       "select * from organizations", "update api_keys set key_hash = 'x'",
                                       "update mail_log set subject = 'x'", "update mail_log set org_id = null", "delete from mail_log"])
def test_the_api_role_cannot_change_history(store, database, statement):
    with psycopg.connect(database["api"]) as c, pytest.raises(psycopg.errors.InsufficientPrivilege):
        c.execute("select set_config('app.org_id', %s, true)", (ORG_A,))
        c.execute(statement)


def as_operator(database, org, statement):
    with psycopg.connect(database["admin"]) as c:
        c.execute("set local role authenticated")
        c.execute("select set_config('request.jwt.claims', %s, true)", (f'{{"app_metadata": {{"org_id": "{org}"}}}}',))
        return c.execute(statement).fetchall()


def test_operator_sees_own_events_and_no_keys(store, database):
    store.add_event(ORG_A, event())
    store.add_event(ORG_B, event())
    assert len(as_operator(database, ORG_A, "select * from scan_events")) == 1
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        as_operator(database, ORG_A, "select * from api_keys")


def test_anonymous_role_gets_nothing(database):
    with psycopg.connect(database["admin"]) as c:
        c.execute("set local role anon")
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            c.execute("select * from scan_events")


def test_paging_and_search_work_in_urdu(store):
    for i in range(30):
        store.add_event(ORG_A, event(payload_text=f"message number{i}"))
    store.add_event(ORG_A, event(payload_text="آپ کا اکاؤنٹ بند ہو گیا", verdict="Malicious", composite_score=0.9))
    rows, total = store.events(ORG_A, 25, 25)
    assert total == 31 and len(rows) == 6
    assert store.events(ORG_A, 0, 25, q="اکاؤنٹ")[1] == 1
    assert store.events(ORG_A, 0, 25, verdict="Malicious")[1] == 1
    assert store.events(ORG_A, 0, 25, q="malicious")[1] == 1
    assert store.events(ORG_A, 0, 25, q="' or 1=1 --")[1] == 0


def test_replacing_a_key_stops_the_old_one_at_once(store):
    store.replace_key(ORG_B, "hash-B2", "enc")
    assert store.org_for_key("hash-B") is None and store.org_for_key("hash-B2") == ORG_B
    store.replace_key(ORG_B, "hash-B3", "enc")
    assert store.active_key(ORG_B)["key_encrypted"] == "enc"


def test_settings_are_saved_and_bad_ones_refused(store):
    good = {"malicious_threshold": 0.7, "suspicious_threshold": 0.4, "w_nlp": 0.7, "w_url": 0.3}
    store.save_settings(ORG_A, good)
    assert {k: store.settings(ORG_A)[k] for k in good} == good
    with pytest.raises(StorageError):
        store.save_settings(ORG_A, good | {"suspicious_threshold": 0.9})
    assert store.settings(ORG_A)["suspicious_threshold"] == 0.4


def test_a_low_confidence_event_can_never_be_stored_as_safe(store):
    with pytest.raises(StorageError):
        store.add_event(ORG_A, event(low_confidence=True))


def test_usage_counts_today(store):
    caught, missed, clean = event(verdict="Malicious", composite_score=0.8), event(), event()
    for e, bad in ((caught, True), (missed, True), (clean, False)):
        store.add_event(ORG_A, e)
        store.add_truth(ORG_A, e["event_id"], bad, "openphish" if bad else "stream")
    usage = store.usage(ORG_A)
    assert usage["calls_this_month"] == 3 and len(usage["daily"]) == 14 and usage["daily"][-1]["calls"] == 3
    assert usage["today"] == {"total": 3, "flagged": 1, "mean_score": 0.4}
    assert usage["stream"] == {"malicious": 2, "caught": 1, "safe": 1, "false_alarms": 0}


def test_a_day_begins_at_midnight_in_pakistan(store, database):
    midnight = datetime.now(timezone(timedelta(hours=5))).replace(hour=0, minute=0, second=0, microsecond=0)
    for made in (midnight, midnight - timedelta(seconds=1)):
        store.add_event(ORG_A, event(created_at=made))
    usage = store.usage(ORG_A)
    assert usage["today"]["total"] == 1
    assert [d["calls"] for d in usage["daily"][-2:]] == [1, 1] and usage["daily"][-1]["day"] == midnight.date().isoformat()
    assert [d["safe"] + d["suspicious"] + d["malicious"] for d in usage["by_day"][-2:]] == [1, 1]


def test_old_text_is_wiped_and_scores_stay(store, database):
    store.add_event(ORG_A, event())
    store.add_event(ORG_A, event(payload_text="new"))
    with psycopg.connect(database["admin"], autocommit=True) as c:
        c.execute("update scan_events set created_at = now() - interval '31 days' where payload_text = 'hello world'")
        assert c.execute("select private.wipe_old_payloads()").fetchone()[0] == 1
    rows, _ = store.events(ORG_A, 0, 25)
    assert [r["payload_text"] for r in rows] == ["new", None] and rows[1]["nlp_score"] == 0.2


def test_new_events_are_published_for_the_live_feed(database):
    with psycopg.connect(database["admin"]) as c:
        tables = {r[0] for r in c.execute("select tablename from pg_publication_tables where pubname = 'supabase_realtime'")}
    assert tables == {"scan_events", "stream_truth"}


def test_unreachable_database_is_a_storage_error():
    from api.db import Store
    s = Store("postgresql://nobody@127.0.0.1:1/none")
    s.pool.timeout = 0.3
    s.open()
    with pytest.raises(StorageError):
        s.org_for_key("x")
    s.close()


@pytest.mark.parametrize("value", ["=1+1", "+1", "-1", "@x", "\t=1", "  =1+1", "\uff1d1", "\uff0b1", "\uff0d1", "\uff20x"])
def test_formula_cells_stay_text(value):
    assert safe_cell(value) == "'" + value
    assert safe_cell("hello") == "hello"


def test_csv_quotes_line_breaks(store):
    store.add_event(ORG_A, event(payload_text='=cmd|"x"\nsecond, line'))
    import csv, io
    rows = list(csv.reader(io.StringIO(to_csv(store.export_rows(ORG_A)).lstrip("\ufeff"))))
    assert dict(zip(rows[0], rows[1]))["payload_text"] == '\'=cmd|"x"\nsecond, line'


def test_export_reads_every_matching_row_in_batches(store):
    for i in range(1200):
        store.add_event(ORG_A, event(payload_text=f"row {i}"))
    store.add_event(ORG_B, event())
    rows = store.export_rows(ORG_A)
    assert iter(rows) is rows  # a generator, so the rows are never all in memory
    assert len(list(rows)) == 1200
    assert len(list(store.export_rows(ORG_A, verdict="Malicious"))) == 0


def test_live_accuracy_counts_only_malicious_verdicts(store):
    # A link sent alone has no words, so it is always low confidence and at least Suspicious.
    # Counting Suspicious as caught would make every such link look detected.
    unsure = event(verdict="Suspicious", composite_score=0.1, low_confidence=True)
    doubtful = event(verdict="Suspicious", composite_score=0.25)
    for e, bad in ((unsure, True), (doubtful, False)):
        store.add_event(ORG_A, e)
        store.add_truth(ORG_A, e["event_id"], bad, "openphish" if bad else "stream")
    assert store.usage(ORG_A)["stream"] == {"malicious": 1, "caught": 0, "safe": 1, "false_alarms": 0}


def test_csv_has_one_column_per_saved_field_and_quotes_everything(store, database):
    with psycopg.connect(database["admin"]) as c:
        saved = {r[0] for r in c.execute("select column_name from information_schema.columns where table_schema = 'public' "
                                         "and table_name = 'scan_events'")}
    store.add_event(ORG_A, event())
    lines = to_csv(store.export_rows(ORG_A)).lstrip("\ufeff").splitlines()
    assert {h.strip('"') for h in lines[0].split(",")} == saved
    assert all(cell.startswith('"') and cell.endswith('"') for cell in lines[0].split(","))


def test_an_unfinished_export_holds_no_connection(store):
    for i in range(3):
        store.add_event(ORG_A, event(payload_text=f"m{i}"))
    open_exports = [store.export_rows(ORG_A) for _ in range(8)]  # more than the pool has
    [next(e) for e in open_exports]
    assert store.org_for_key("hash-A") == ORG_A


def test_two_key_replacements_at_once_leave_one_active_key(store, database):
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda i: store.replace_key(ORG_B, f"hash-race-{uuid.uuid4()}", "enc"), range(8)))
    with psycopg.connect(database["admin"]) as c:
        assert c.execute("select count(*) from api_keys where org_id = %s and status = 'active'", (ORG_B,)).fetchone()[0] == 1


def test_times_come_back_in_utc(store, database):
    with psycopg.connect(database["admin"], autocommit=True) as c:
        c.execute("alter role sentinel_api set timezone = '<+05>-5'")
    fresh = type(store)(database["api"])
    fresh.open()
    fresh.add_event(ORG_A, event())
    assert fresh.events(ORG_A, 0, 1)[0][0]["created_at"].utcoffset().total_seconds() == 0
    fresh.close()
    with psycopg.connect(database["admin"], autocommit=True) as c:
        c.execute("alter role sentinel_api reset timezone")


@pytest.mark.parametrize("url", [
    "postgresql://a:b@db.example.test:5432/postgres", "postgresql://a:b@db.example.test/postgres?sslmode=disable",
    "postgresql://a:b@db.example.test/postgres?sslmode=prefer", "postgresql://a:b@localhost,db.example.test/postgres",
    "postgresql://a:b@localhost/postgres?hostaddr=203.0.113.7", "postgresql:///postgres"])
def test_a_remote_database_must_use_tls(url):
    assert encryption(url) == {"sslmode": "require"}


def test_a_local_or_already_stricter_address_is_left_alone():
    for url in ("postgresql://a:@127.0.0.1:5432/postgres", "postgresql://a:@localhost/postgres", "postgresql://a:@[::1]/postgres",
                "postgresql://a:b@db.example.test/postgres?sslmode=verify-full&sslrootcert=ca.crt"):
        assert encryption(url) == {}


def test_a_server_without_tls_is_refused_when_it_is_not_local(database, monkeypatch):
    """The local PostgreSQL has no TLS, so it plays the remote server that refuses it."""
    if "127.0.0.1" not in database["api"]:
        pytest.skip("this PostgreSQL uses a file socket, where TLS does not apply")
    from api import db
    monkeypatch.setattr(db, "encryption", lambda url: {"sslmode": "require"})
    s = db.Store(database["api"])
    s.pool.timeout = 1
    s.open()
    with pytest.raises(StorageError):
        s.org_for_key("hash-A")
    s.close()


# ---- Mail Guard

seconds = itertools.count()


def mail(**changes):
    """Each one a second younger, because the clock of Windows can give two mails the same time."""
    return {"mail_id": str(uuid.uuid4()), "created_at": datetime.now(timezone.utc) + timedelta(seconds=next(seconds)), "sender": "a@b.test", "subject": "hello", "test_kind": None,
            "event_id": None, "verdict": None, "place": "inbox", "warnings": [], "steps": [{"at": "t", "step": "arrived", "note": "New mail."}]} | changes


def test_mail_log_shows_the_scan_of_the_same_organisation_only(store):
    scanned, other = event(nlp_score=0.7, composite_score=0.7, verdict="Malicious"), event(payload_text="secret of b")
    store.add_event(ORG_A, scanned)
    store.add_event(ORG_B, other)
    first, second = mail(), mail(event_id=other["event_id"])
    store.add_mail(ORG_A, first)
    store.add_mail(ORG_A, first)  # sent again after a lost answer
    store.add_mail(ORG_A, second)
    store.add_mail(ORG_B, mail(subject="secret of b"))
    store.update_mail(ORG_A, first["mail_id"], {"event_id": scanned["event_id"], "verdict": "Malicious", "place": "spam",
                                                "warnings": ["link_mismatch"], "steps": []})
    newest, oldest = store.mails(ORG_A)
    assert str(oldest["mail_id"]) == first["mail_id"] and oldest["place"] == "spam" and oldest["warnings"] == ["link_mismatch"]
    assert oldest["payload_text"] == "hello world" and oldest["nlp_score"] == 0.7 and oldest["url_score"] is None
    assert oldest["composite_score"] == 0.7 and oldest["indicators"]["text"] == ["hello"] and oldest["low_confidence"] is False
    assert newest["payload_text"] is None  # the scan of another organisation stays invisible
    store.update_mail(ORG_B, first["mail_id"], {"place": "erased"})
    assert store.mails(ORG_A)[1]["place"] == "spam"
    assert len(store.mails(ORG_A, 1)) == 1


def test_mail_cannot_be_logged_for_another_organisation(store, database):
    with psycopg.connect(database["api"]) as c, pytest.raises(psycopg.errors.InsufficientPrivilege):
        c.execute("select set_config('app.org_id', %s, true)", (ORG_A,))
        c.execute("insert into mail_log (mail_id, org_id, sender, subject, place) values (gen_random_uuid(), %s, '', '', 'inbox')", (ORG_B,))


def test_test_mails_are_found_and_moved_together(store):
    tests, real = [mail(test_kind="safe"), mail(test_kind="changed")], mail()
    for m in (*tests, real):
        store.add_mail(ORG_A, m)
    assert {str(m["mail_id"]) for m in store.mails(ORG_A, None, tests_only=True)} == {m["mail_id"] for m in tests}
    store.move_mails(ORG_A, [m["mail_id"] for m in tests], "erased", {"at": "t", "step": "erased", "note": "n"})
    rows = {str(m["mail_id"]): m for m in store.mails(ORG_A)}
    assert rows[real["mail_id"]]["place"] == "inbox"
    assert all(rows[m["mail_id"]]["place"] == "erased" and [s["step"] for s in rows[m["mail_id"]]["steps"]] == ["arrived", "erased"] for m in tests)


def test_old_senders_subjects_and_notes_are_wiped(store, database):
    old, new = mail(), mail()
    for m in (old, new):
        store.add_mail(ORG_A, m)
    with psycopg.connect(database["admin"], autocommit=True) as c:
        c.execute("update mail_log set created_at = now() - interval '31 days' where mail_id = %s", (old["mail_id"],))
        assert c.execute("select private.wipe_old_payloads()").fetchone()[0] == 0  # it counts scans, as before
    kept, wiped = store.mails(ORG_A)
    assert (wiped["sender"], wiped["subject"]) == ("", "") and wiped["steps"] == [{"at": "t", "step": "arrived", "note": ""}]
    assert kept["subject"] == "hello" and kept["steps"][0]["note"] == "New mail."
    with psycopg.connect(database["api"]) as c, pytest.raises(psycopg.errors.InsufficientPrivilege):
        c.execute("select private.wipe_old_payloads()")


def test_the_overview_counts_by_verdict_time_language_and_place(store, database):
    for verdict in ("Safe", "Malicious", "Malicious", "Suspicious"):
        store.add_event(ORG_A, event(verdict=verdict))
    store.add_event(ORG_B, event(verdict="Malicious"))
    with psycopg.connect(database["admin"], autocommit=True) as c:
        for place in ("bin", "bin", "spam"):
            c.execute("insert into mail_log (mail_id, org_id, sender, subject, place) values (gen_random_uuid(), %s, 's', 't', %s)", (ORG_A, place))
    usage = store.usage(ORG_A)
    last = {"safe": 1, "suspicious": 1, "malicious": 2}
    assert len(usage["by_day"]) == 14 and {k: usage["by_day"][-1][k] for k in last} == last
    assert len(usage["recent"]) == 24 and {k: sum(s[k] for s in usage["recent"]) for k in last} == last
    assert usage["languages"] == [{"language": "en", "total": 4, "malicious": 2}]
    assert usage["mail"] == {"total": 3, "inbox": 0, "spam": 1, "bin": 2, "erased": 0}


def test_the_counts_work_in_a_database_without_the_mail_log(store, database):
    with psycopg.connect(database["admin"], autocommit=True) as c:
        c.execute("alter table mail_log rename to mail_log_away")
        try:
            assert store.usage(ORG_A)["mail"] is None
        finally:
            c.execute("alter table mail_log_away rename to mail_log")
