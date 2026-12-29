"""All database access. Every query runs as sentinel_api with row-level security (SPEC section 6)."""
import csv
import io
import json
from contextlib import contextmanager

import psycopg
from psycopg.conninfo import conninfo_to_dict
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool, PoolTimeout

FIELDS = ["event_id", "org_id", "created_at", "payload_hash", "payload_text", "nlp_score", "url_score", "composite_score", "verdict",
          "low_confidence", "urls_truncated", "language", "language_confidence", "indicators", "nlp_model_version",
          "url_model_version", "source_ip_hash"]
EVENT_COLUMNS = ("event_id, created_at, payload_text, payload_hash, nlp_score::float8, url_score::float8, "
                 "composite_score::float8, verdict, low_confidence, urls_truncated, language, "
                 "language_confidence::float8, indicators, nlp_model_version, url_model_version")
SETTINGS = ("malicious_threshold", "suspicious_threshold", "w_nlp", "w_url")


class StorageError(Exception):
    """The database cannot be reached or refused the operation."""


def encryption(url):
    """libpq quietly falls back to plain text, so TLS is demanded. Only a database on this machine may do without."""
    address = conninfo_to_dict(url)
    local = address.get("host") in ("127.0.0.1", "::1", "localhost") and "hostaddr" not in address
    return {} if local or address.get("sslmode") in ("verify-ca", "verify-full") else {"sslmode": "require"}


class Store:
    def __init__(self, url):
        # prepare_threshold=None: the Supabase pooler does not keep prepared statements.
        self.pool = ConnectionPool(url, min_size=1, max_size=5, timeout=4, open=False,
                                   check=ConnectionPool.check_connection,  # replaces connections the network dropped
                                   kwargs={"row_factory": dict_row, "prepare_threshold": None, "connect_timeout": 4,
                                           "keepalives": 1, "keepalives_idle": 10, "keepalives_interval": 3, "keepalives_count": 3}
                                   | encryption(url))

    def open(self):
        self.pool.open(wait=False)

    def close(self):
        self.pool.close()

    @contextmanager
    def _transaction(self, org=None):
        try:
            with self.pool.connection() as connection:
                # Set per transaction, because a pooler may ignore settings given when connecting.
                connection.execute("select set_config('statement_timeout', '5000', true), set_config('timezone', 'GMT', true), "
                                   "set_config('app.org_id', %s, true)", (str(org or ""),))
                yield connection
        except (psycopg.Error, PoolTimeout) as error:
            raise StorageError(type(error).__name__) from error

    def org_for_key(self, key_hash):
        with self._transaction() as c:
            row = c.execute("select private.resolve_api_key(%s) as org", (key_hash,)).fetchone()
        return str(row["org"]) if row["org"] else None

    def settings(self, org):
        with self._transaction(org) as c:
            row = c.execute("select malicious_threshold::float8, suspicious_threshold::float8, w_nlp::float8, "
                            "w_url::float8, updated_at from public.detection_settings").fetchone()
        if not row:
            raise StorageError("no settings")
        return row

    def save_settings(self, org, values):
        with self._transaction(org) as c:
            changed = c.execute(
                "update public.detection_settings set malicious_threshold = %(malicious_threshold)s, "
                "suspicious_threshold = %(suspicious_threshold)s, w_nlp = %(w_nlp)s, w_url = %(w_url)s, "
                "updated_at = now()", values).rowcount
        if changed != 1:
            raise StorageError("no settings")

    def add_event(self, org, event):
        columns = list(event)
        values = {k: Jsonb(v) if k == "indicators" else v for k, v in event.items()} | {"org_id": org}
        names = ", ".join(["org_id", *columns])
        marks = ", ".join(f"%({c})s" for c in ["org_id", *columns])
        with self._transaction(org) as c:
            c.execute(f"insert into public.scan_events ({names}) values ({marks})", values)

    @staticmethod
    def _filters(q, verdict, start, end):
        rules, values = ["true"], {}
        if q:
            rules.append("(to_tsvector('simple', coalesce(payload_text, '')) @@ websearch_to_tsquery('simple', %(q)s) "
                         "or lower(verdict) = lower(%(q)s))")
            values["q"] = q
        if verdict:
            rules.append("verdict = %(verdict)s")
            values["verdict"] = verdict
        if start:
            rules.append("created_at >= %(start)s")
            values["start"] = start
        if end:
            rules.append("created_at < %(end)s")
            values["end"] = end
        return " and ".join(rules), values

    def events(self, org, offset, limit, q=None, verdict=None, start=None, end=None):
        where, values = self._filters(q, verdict, start, end)
        with self._transaction(org) as c:
            total = c.execute(f"select count(*) as n from public.scan_events where {where}", values).fetchone()["n"]
            rows = c.execute(f"select {EVENT_COLUMNS} from public.scan_events where {where} "
                             "order by created_at desc, event_id desc limit %(limit)s offset %(offset)s",
                             values | {"limit": limit, "offset": offset}).fetchall()
        return rows, total

    def export_rows(self, org, q=None, verdict=None, start=None, end=None):
        """Every matching event, 200 at a time, because 200 long messages can already take 40 MB. No
        connection is held between batches, so a slow download cannot use up the pool."""
        where, values = self._filters(q, verdict, start, end)
        after = "true"
        while True:
            with self._transaction(org) as c:
                rows = c.execute(f"select {', '.join(FIELDS)} from public.scan_events where {where} and {after} "
                                 "order by created_at desc, event_id desc limit 200", values).fetchall()
            yield from rows
            if len(rows) < 200:
                return
            after = "(created_at, event_id) < (%(last_time)s, %(last_id)s)"
            values |= {"last_time": rows[-1]["created_at"], "last_id": rows[-1]["event_id"]}

    def active_key(self, org):
        with self._transaction(org) as c:
            return c.execute("select key_encrypted, created_at from public.api_keys where status = 'active'").fetchone()

    def replace_key(self, org, key_hash, key_encrypted):
        """Revoke and create in one transaction, so there is never a moment with two keys or none."""
        with self._transaction(org) as c:
            # Two replacements at the same time wait for each other here.
            c.execute("select 1 from public.detection_settings for update")
            c.execute("update public.api_keys set status = 'revoked', revoked_at = now() where status = 'active'")
            c.execute("insert into public.api_keys (org_id, key_hash, key_encrypted) values (%s, %s, %s)",
                      (org, key_hash, key_encrypted))

    def usage(self, org):
        """Days and months are those of Pakistan. Written as five hours, because the local database knows no zone names and Pakistan has no summer time."""
        with self._transaction(org) as c:
            month = c.execute("select count(*) as n from public.scan_events "
                              "where created_at >= date_trunc('month', now() at time zone interval '5 hours') at time zone interval '5 hours'").fetchone()["n"]
            days = c.execute("""
                select d::date::text as day, count(e.event_id) as calls
                from generate_series(date_trunc('day', now() at time zone interval '5 hours') - interval '13 days', now() at time zone interval '5 hours', interval '1 day') d
                left join public.scan_events e
                  on e.created_at >= d at time zone interval '5 hours' and e.created_at < (d + interval '1 day') at time zone interval '5 hours'
                group by d order by d""").fetchall()
            today = c.execute("select count(*) as total, count(*) filter (where verdict <> 'Safe') as flagged, "
                              "avg(composite_score)::float8 as mean_score from public.scan_events "
                              "where created_at >= date_trunc('day', now() at time zone interval '5 hours') at time zone interval '5 hours'").fetchone()
            # Only Malicious counts. A link sent alone is always at least Suspicious (no words, low
            # confidence), so counting Suspicious would make every link look caught.
            stream = c.execute("select count(*) filter (where t.is_malicious) as malicious, "
                               "count(*) filter (where t.is_malicious and e.verdict = 'Malicious') as caught, "
                               "count(*) filter (where not t.is_malicious) as safe, "
                               "count(*) filter (where not t.is_malicious and e.verdict = 'Malicious') as false_alarms "
                               "from public.stream_truth t join public.scan_events e using (event_id) "
                               "where t.created_at >= date_trunc('day', now() at time zone interval '5 hours') at time zone interval '5 hours'").fetchone()
            kinds = ", ".join(f"count(e.event_id) filter (where e.verdict = '{v}') as {v.lower()}" for v in ("Safe", "Suspicious", "Malicious"))
            by_day = c.execute(f"""
                select d::date::text as at, {kinds}
                from generate_series(date_trunc('day', now() at time zone interval '5 hours') - interval '13 days', now() at time zone interval '5 hours', interval '1 day') d
                left join public.scan_events e
                  on e.created_at >= d at time zone interval '5 hours' and e.created_at < (d + interval '1 day') at time zone interval '5 hours'
                group by d order by d""").fetchall()
            recent = c.execute(f"""
                select b as at, {kinds}
                from generate_series(date_bin('5 minutes', now(), 'epoch') - interval '115 minutes', date_bin('5 minutes', now(), 'epoch'), interval '5 minutes') b
                left join public.scan_events e on e.created_at >= b and e.created_at < b + interval '5 minutes'
                group by b order by b""").fetchall()
            languages = c.execute("select language, count(*) as total, count(*) filter (where verdict = 'Malicious') as malicious from public.scan_events "
                                  "where created_at >= now() - interval '14 days' group by language order by total desc, language").fetchall()
            # A database that does not have the Mail Guard table yet must still answer.
            mail = c.execute("select to_regclass('public.mail_log') is not null as there").fetchone()["there"] and c.execute(
                "select count(*) as total, " + ", ".join(f"count(*) filter (where place = '{p}') as {p}" for p in ("inbox", "spam", "bin", "erased"))
                + " from public.mail_log where created_at >= date_trunc('day', now() at time zone interval '5 hours') at time zone interval '5 hours'").fetchone()
        return {"calls_this_month": month, "daily": days, "today": today, "stream": stream,
                "by_day": by_day, "recent": recent, "languages": languages, "mail": mail or None}

    def add_truth(self, org, event_id, is_malicious, source):
        with self._transaction(org) as c:
            c.execute("insert into public.stream_truth (event_id, org_id, is_malicious, source) values (%s, %s, %s, %s)",
                      (event_id, org, is_malicious, source))

    def add_mail(self, org, mail):
        """Safe to repeat: the answer to the first try may have been lost."""
        columns = list(mail)
        values = {k: Jsonb(v) if k in ("warnings", "steps") else v for k, v in mail.items()} | {"org_id": org}
        names = ", ".join(["org_id", *columns])
        marks = ", ".join(f"%({c})s" for c in ["org_id", *columns])
        with self._transaction(org) as c:
            c.execute(f"insert into public.mail_log ({names}) values ({marks}) on conflict (mail_id) do nothing", values)

    def update_mail(self, org, mail_id, changes):
        values = {k: Jsonb(v) if k in ("warnings", "steps") else v for k, v in changes.items()} | {"mail_id": mail_id}
        with self._transaction(org) as c:
            c.execute(f"update public.mail_log set {', '.join(f'{k} = %({k})s' for k in changes)} where mail_id = %(mail_id)s", values)

    def move_mails(self, org, mail_ids, place, step):
        """One step for many mails at once, because each trip to a database far away takes time."""
        with self._transaction(org) as c:
            c.execute("update public.mail_log set place = %s, steps = steps || %s where mail_id = any(%s::uuid[])",
                      (place, Jsonb([step]), [str(m) for m in mail_ids]))

    def mails(self, org, limit=50, tests_only=False):
        """Newest first, with the scan of each mail. limit None: all of them."""
        with self._transaction(org) as c:
            return c.execute("select m.mail_id, m.event_id, m.created_at, m.sender, m.subject, m.test_kind, m.verdict, m.place, m.warnings, "
                             "m.steps, e.payload_text, e.nlp_score::float8, e.url_score::float8, e.composite_score::float8, e.language, "
                             "e.low_confidence, e.indicators from public.mail_log m left join public.scan_events e using (event_id) "
                             f"where {'m.test_kind is not null' if tests_only else 'true'} "
                             "order by m.created_at desc, m.mail_id desc limit %s", (limit,)).fetchall()


FORMULA_STARTS = tuple("=+-@\t\r\n\uff1d\uff0b\uff0d\uff20")  # the last four are the full-width forms


def safe_cell(value):
    """Spreadsheets run cells that start with these characters as formulas (FR-16)."""
    if value is None:
        return ""
    text = value.isoformat() if hasattr(value, "isoformat") else json.dumps(value, ensure_ascii=False) if isinstance(value, dict) else str(value)
    return "'" + text if text.lstrip(" ").startswith(FORMULA_STARTS) else text


def csv_lines(rows):
    """CSV text one row at a time. The first piece starts with the mark that tells Excel it is UTF-8."""
    out = io.StringIO()
    writer = csv.writer(out, quoting=csv.QUOTE_ALL)
    writer.writerow(FIELDS)
    yield "\ufeff" + out.getvalue()
    for row in rows:
        out.seek(0)
        out.truncate()
        writer.writerow([safe_cell(row.get(c)) for c in FIELDS])
        yield out.getvalue()


def to_csv(rows):
    return "".join(csv_lines(rows))
