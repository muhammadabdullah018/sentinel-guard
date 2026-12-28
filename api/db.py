"""All database access. Every query runs as sentinel_api with row-level security (SPEC section 6)."""
import csv
import io
from contextlib import contextmanager

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool, PoolTimeout

EVENT_COLUMNS = ("event_id, created_at, payload_text, payload_hash, nlp_score::float8, url_score::float8, "
                 "composite_score::float8, verdict, low_confidence, urls_truncated, language, "
                 "language_confidence::float8, indicators, nlp_model_version, url_model_version")
SETTINGS = ("malicious_threshold", "suspicious_threshold", "w_nlp", "w_url")


class StorageError(Exception):
    """The database cannot be reached or refused the operation."""


class Store:
    def __init__(self, url):
        # prepare_threshold=None: the Supabase pooler does not keep prepared statements.
        self.pool = ConnectionPool(url, min_size=1, max_size=5, timeout=4, open=False,
                                   kwargs={"row_factory": dict_row, "prepare_threshold": None, "connect_timeout": 4,
                                           "options": "-c statement_timeout=5000"})

    def open(self):
        self.pool.open(wait=False)

    def close(self):
        self.pool.close()

    @contextmanager
    def _transaction(self, org=None):
        try:
            with self.pool.connection() as connection:
                if org:
                    connection.execute("select set_config('app.org_id', %s, true)", (str(org),))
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
            rules.append("to_tsvector('simple', coalesce(payload_text, '')) @@ websearch_to_tsquery('simple', %(q)s)")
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
                             "order by created_at desc, event_id limit %(limit)s offset %(offset)s",
                             values | {"limit": limit, "offset": offset}).fetchall()
        return rows, total

    def export_rows(self, org, q=None, verdict=None, start=None, end=None):
        """Every matching event, read 500 at a time with a server-side cursor."""
        where, values = self._filters(q, verdict, start, end)
        with self._transaction(org) as c, c.cursor(name="export") as cursor:
            cursor.itersize = 500
            cursor.execute(f"select {EVENT_COLUMNS} from public.scan_events where {where} "
                           "order by created_at desc, event_id", values)
            yield from cursor

    def active_key(self, org):
        with self._transaction(org) as c:
            return c.execute("select key_encrypted, created_at from public.api_keys where status = 'active'").fetchone()

    def replace_key(self, org, key_hash, key_encrypted):
        """Revoke and create in one transaction, so there is never a moment with two keys or none."""
        with self._transaction(org) as c:
            c.execute("update public.api_keys set status = 'revoked', revoked_at = now() where status = 'active'")
            c.execute("insert into public.api_keys (org_id, key_hash, key_encrypted) values (%s, %s, %s)",
                      (org, key_hash, key_encrypted))

    def usage(self, org):
        with self._transaction(org) as c:
            month = c.execute("select count(*) as n from public.scan_events "
                              "where created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'").fetchone()["n"]
            days = c.execute("""
                select d::date::text as day, count(e.event_id) as calls
                from generate_series((now() at time zone 'utc')::date - 13, (now() at time zone 'utc')::date, interval '1 day') d
                left join public.scan_events e
                  on e.created_at >= d at time zone 'utc' and e.created_at < (d + interval '1 day') at time zone 'utc'
                group by d order by d""").fetchall()
            today = c.execute("select count(*) as total, count(*) filter (where verdict <> 'Safe') as flagged, "
                              "avg(composite_score)::float8 as mean_score from public.scan_events "
                              "where created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'").fetchone()
            # Only Malicious counts. A link sent alone is always at least Suspicious (no words, low
            # confidence), so counting Suspicious would make every link look caught.
            stream = c.execute("select count(*) filter (where t.is_malicious) as malicious, "
                               "count(*) filter (where t.is_malicious and e.verdict = 'Malicious') as caught, "
                               "count(*) filter (where not t.is_malicious) as safe, "
                               "count(*) filter (where not t.is_malicious and e.verdict = 'Malicious') as false_alarms "
                               "from public.stream_truth t join public.scan_events e using (event_id) "
                               "where t.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'").fetchone()
        return {"calls_this_month": month, "daily": days, "today": today, "stream": stream}

    def add_truth(self, org, event_id, is_malicious, source):
        with self._transaction(org) as c:
            c.execute("insert into public.stream_truth (event_id, org_id, is_malicious, source) values (%s, %s, %s, %s)",
                      (event_id, org, is_malicious, source))


CSV_COLUMNS = ["event_id", "created_at", "verdict", "composite_score", "nlp_score", "url_score", "language",
               "low_confidence", "urls_truncated", "nlp_model_version", "url_model_version", "payload_hash", "payload_text"]


def safe_cell(value):
    """Spreadsheets run cells that start with these characters as formulas (FR-16)."""
    text = "" if value is None else value.isoformat() if hasattr(value, "isoformat") else str(value)
    return "'" + text if text.lstrip(" ")[:1] in ("=", "+", "-", "@", "\t", "\r", "\n") else text


def csv_lines(rows):
    """CSV text one row at a time. The first piece starts with the mark that tells Excel it is UTF-8."""
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(CSV_COLUMNS)
    yield "\ufeff" + out.getvalue()
    for row in rows:
        out.seek(0)
        out.truncate()
        writer.writerow([safe_cell(row[c]) for c in CSV_COLUMNS])
        yield out.getvalue()


def to_csv(rows):
    return "".join(csv_lines(rows))
