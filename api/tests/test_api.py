"""API rules with a small stand-in for the models and the database. Real models: test_real_models.py."""
import asyncio
import json
import logging
import socket
import threading
import time
import uuid
import weakref
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace

import pytest
from cryptography.fernet import Fernet
from fastapi import Request
from fastapi.testclient import TestClient

import api.app as module
from api import scoring, security
from api.db import StorageError
from api.scoring import AnalysisUnavailable, Scorer, composite_score, decide

KEY, ORG = "sg_test_key", str(uuid.uuid4())
H = {"X-API-Key": KEY}


class FakeStore:
    def __init__(self):
        self.stored, self.broken = [], False
        self.limits = {"malicious_threshold": 0.6, "suspicious_threshold": 0.3, "w_nlp": 0.5, "w_url": 0.5, "updated_at": None}
        self.key = (security.hash_key(KEY), None)

    def _check(self):
        if self.broken:
            raise StorageError("down")

    def org_for_key(self, h):
        self._check()
        return ORG if h == self.key[0] else None

    def settings(self, org):
        return self.limits

    def save_settings(self, org, v):
        self.limits |= v

    def add_event(self, org, event):
        self._check()
        self.stored.append(event)

    def export_rows(self, org, *filters):
        return (r for r in self.stored)

    def events(self, org, offset, limit, *filters):
        return self.stored[offset: offset + limit], len(self.stored)

    def replace_key(self, org, h, encrypted):
        self.key = (h, encrypted)

    def active_key(self, org):
        return {"key_encrypted": self.key[1], "created_at": None} if self.key[1] else None

    def close(self):
        pass


class StubText:
    value, low = 0.2, False

    def score(self, message):
        return {"score": self.value, "reasons": ["verify your"], "low_confidence": self.low}


class StubUrl:
    def score(self, urls):
        return {"score": 0.9 if urls else None, "reasons": ["length"] if urls else []}


class StubLanguage:
    def score(self, message):
        return {"language": "en", "confidence": 0.99, "low_confidence": False}


@pytest.fixture
def scorer():
    s = Scorer.__new__(Scorer)
    s.text, s.url, s.language, s.abandoned = StubText(), StubUrl(), StubLanguage(), []
    s.versions = {"nlp_model_version": "text-t", "url_model_version": "url-t"}
    s.manifest = {"thresholds": {"malicious": 0.6, "suspicious": 0.3, "w_nlp": 0.5, "w_url": 0.5}}
    s.report = {"version": "t"}
    return s


@pytest.fixture
def client(scorer):
    state = module.app.state
    state.config = module.Config({"IP_HASH_SECRET": "s", "KEY_ENCRYPTION_SECRET": Fernet.generate_key().decode(),
                                  "SUPABASE_URL": "http://auth.test", "SUPABASE_PUBLISHABLE_KEY": "p", "DATABASE_URL_API": "the fake store"})
    state.scorer, state.store = scorer, FakeStore()
    state.key_limit, state.failure_limit, state.operators = security.SlidingWindow(60), security.SlidingWindow(20), {}
    state.sign_in_locks = weakref.WeakValueDictionary()
    with TestClient(module.app, raise_server_exceptions=False) as c:
        yield c
    state.config = state.scorer = state.store = None


def code(r):
    body = r.json()
    assert set(body) == {"error_code", "message"}
    return r.status_code, body["error_code"]


# ---- rules: SRS Appendix E, columns R1 to R6

@pytest.mark.parametrize("composite, low, truncated, verdict", [
    (0.61, False, False, "Malicious"), (0.61, True, True, "Malicious"),   # R2
    (0.30, False, False, "Suspicious"), (0.59, False, False, "Suspicious"),  # R3
    (0.10, True, False, "Suspicious"), (0.10, False, True, "Suspicious"),  # R4
    (0.29, False, False, "Safe"),                                          # R5
    (0.60, False, False, "Suspicious"),                                    # equal to the threshold is not Malicious
])
def test_decision_table(composite, low, truncated, verdict):
    assert decide(composite, 0.6, 0.3, low, truncated) == verdict


def test_composite_examples_from_the_srs():
    assert composite_score(0.8, 0.2, 0.5, 0.5) == 0.5
    assert composite_score(0.8, 0.2, 0.7, 0.3) == 0.62
    assert composite_score(0.9, None, 0.5, 0.5) == 0.9  # R6


def test_failed_branch_gives_no_verdict(client, scorer):  # R1
    def broken(message):
        raise RuntimeError("C:/secret/path")
    scorer.text.score = broken
    r = client.post("/scan", json={"message": "hi"}, headers=H)
    assert code(r) == (503, "analysis_unavailable") and "secret" not in r.text
    assert client.app.state.store.stored == []


# ---- scan

def test_scan_returns_the_documented_body_and_stores_it(client):
    r = client.post("/scan", json={"message": "Verify your account", "urls": ["http://a.test/x"]}, headers=H)
    body = r.json()
    assert r.status_code == 200 and set(body) == {
        "event_id", "verdict", "nlp_score", "url_score", "composite_score", "low_confidence", "urls_truncated", "language",
        "language_confidence", "indicators", "nlp_model_version", "url_model_version", "processing_time_ms"}
    assert body["composite_score"] == 0.55 and body["verdict"] == "Suspicious"
    stored = client.app.state.store.stored
    assert len(stored) == 1 and stored[0]["event_id"] == body["event_id"]
    assert stored[0]["source_ip_hash"] != "testclient" and len(stored[0]["source_ip_hash"]) == 64


def test_no_url_means_null_score(client):
    body = client.post("/scan", json={"message": "Team lunch moved to 1 pm on Friday.", "urls": []}, headers=H).json()
    assert body["url_score"] is None and body["composite_score"] == body["nlp_score"] and body["indicators"]["url"] == []


def test_links_inside_the_text_are_counted_and_capped(client):
    many = " ".join(f"http://site{i}.test/a" for i in range(30))
    body = client.post("/scan", json={"message": many}, headers=H).json()
    assert body["urls_truncated"] is True and body["verdict"] != "Safe"


def test_odd_link_inside_the_text_does_not_block_the_scan(client):
    assert client.post("/scan", json={"message": "see http:// and http://www.a.test)/ now"}, headers=H).status_code == 200


@pytest.mark.parametrize("body, expected", [
    ({"message": ""}, "message_length"), ({"message": "\u200b\u200b"}, "message_length"),
    ({"message": "a" * 50_001}, "message_length"), ({"message": "\ufdfa" * 40_000}, "message_length"),
    ({}, "invalid_message"), ({"message": 5}, "invalid_message"), ({"message": None}, "invalid_message"),
    ({"message": "a", "urls": "http://a.test"}, "invalid_urls"), ({"message": "a", "urls": [1]}, "invalid_urls"),
    ({"message": "a", "urls": ["http://a.test"] * 21}, "too_many_urls"),
    ({"message": "a", "urls": ["http://a.test/" + "a" * 2035]}, "url_too_long"),
])
def test_bad_fields_get_422(client, body, expected):
    assert code(client.post("/scan", json=body, headers=H)) == (422, expected)


def test_malformed_url_names_the_entry_but_not_its_text(client):
    r = client.post("/scan", json={"message": "a", "urls": ["https://example.com", "ht!tp:/bad"]}, headers=H)
    assert code(r) == (422, "malformed_url") and "entry 2" in r.text and "ht!tp" not in r.text


def test_longest_allowed_message_is_accepted(client):
    assert client.post("/scan", json={"message": "a " * 25_000}, headers=H).status_code == 200


def test_text_postgres_cannot_store_is_cleaned(client):
    r = client.post("/scan", content=b'{"message": "a\\u0000b \\ud800 c"}', headers=H | {"Content-Type": "application/json"})
    assert r.status_code == 200 and client.app.state.store.stored[0]["payload_text"] == "ab \ufffd c"


def test_files_text_and_compressed_bodies_get_415(client):
    assert code(client.post("/scan", files={"file": ("invoice.pdf.exe", b"MZ")}, headers=H)) == (415, "unsupported_media_type")
    assert code(client.post("/scan", content="hi", headers=H | {"Content-Type": "text/plain"}))[0] == 415
    packed = H | {"Content-Type": "application/json", "Content-Encoding": "gzip"}
    assert code(client.post("/scan", content=b"\x1f\x8b", headers=packed))[0] == 415
    assert client.app.state.store.stored == []


def test_body_limit_by_header_and_while_reading(client):
    big = json.dumps({"message": "a" * 300_000})
    kind = H | {"Content-Type": "application/json"}
    assert code(client.post("/scan", content=big, headers=kind)) == (413, "body_too_large")
    chunks = (b"a" * 10_000 for _ in range(40))
    assert code(client.post("/scan", content=chunks, headers=kind)) == (413, "body_too_large")
    ok = json.dumps({"message": "hello", "note": "a" * 200_000})
    assert client.post("/scan", content=ok, headers=kind).status_code == 200


@pytest.mark.parametrize("raw", [b"{", b"\xff\xfe", b"[" * 100_000, b"NaN,"])
def test_malformed_json_gets_400(client, raw):
    assert code(client.post("/scan", content=raw, headers=H | {"Content-Type": "application/json"})) == (400, "malformed_json")


def test_checks_run_in_the_documented_order(client):
    # Too large beats wrong type beats wrong key beats bad JSON.
    assert client.post("/scan", content=b"a" * 300_000).status_code == 413
    assert client.post("/scan", content=b"{", headers={"Content-Type": "text/plain"}).status_code == 415
    assert client.post("/scan", content=b"{", headers={"Content-Type": "application/json"}).status_code == 401
    assert client.post("/scan", content=b"{", headers=H | {"Content-Type": "application/json"}).status_code == 400


# ---- keys and limits

@pytest.mark.parametrize("headers", [{}, {"X-API-Key": "wrong"}, {"X-API-Key": ""}, {"X-API-Key": "x" * 5000}])
def test_missing_or_wrong_key_gets_401(client, headers):
    assert code(client.post("/scan", json={"message": "a"}, headers=headers)) == (401, "invalid_api_key")
    assert client.app.state.store.stored == []


def test_61st_request_in_a_minute_gets_429(client):
    assert {client.post("/scan", json={"message": "a"}, headers=H).status_code for _ in range(60)} == {200}
    r = client.post("/scan", json={"message": "a"}, headers=H)
    assert code(r) == (429, "rate_limited") and 1 <= int(r.headers["Retry-After"]) <= 61
    assert len(client.app.state.store.stored) == 60


def test_21st_bad_key_gets_429_even_with_a_good_key(client):
    bad = {"X-API-Key": "nope"}
    assert {client.post("/scan", json={"message": "a"}, headers=bad).status_code for _ in range(20)} == {401}
    r = client.post("/scan", json={"message": "a"}, headers=H)
    assert code(r) == (429, "too_many_failed_keys") and int(r.headers["Retry-After"]) > 0


def test_window_slides_and_forgets_idle_callers():
    now = [0.0]
    w = security.SlidingWindow(2, clock=lambda: now[0])
    w.add("a"), w.add("a")
    assert w.wait("a") > 0 and w.wait("b") == 0
    now[0] = 60.0 + w.wait("a") * 0
    assert w.wait("a") == 0
    now[0] = 200
    w.wait("b")
    assert not w.events


# ---- failing safely

def test_missing_models_give_503_and_not_ready(client):
    client.app.state.scorer = None
    assert client.get("/health").status_code == 503 and client.get("/health").json() == {"status": "not_ready"}
    assert code(client.post("/scan", json={"message": "a"}, headers=H)) == (503, "analysis_unavailable")


def test_health_shows_versions_only(client):
    assert client.get("/health").json() == {"status": "ready", "nlp_model_version": "text-t", "url_model_version": "url-t"}


def test_slow_branch_ends_in_time_and_the_next_request_works(client, scorer, monkeypatch):
    normal = scorer.text.score
    scorer.text.score = lambda m: time.sleep(10) or normal(m)
    start = time.perf_counter()
    r = client.post("/scan", json={"message": "a"}, headers=H)
    assert code(r) == (503, "analysis_unavailable") and time.perf_counter() - start < 5.5
    scorer.text.score = normal
    assert client.post("/scan", json={"message": "a"}, headers=H).status_code == 200


def test_branches_overlap(scorer):
    slow = lambda value: lambda *_: time.sleep(0.2) or value
    scorer.text.score = slow({"score": 0.1, "reasons": [], "low_confidence": False})
    scorer.url.score = slow({"score": 0.1, "reasons": []})
    t = scorer.score("a http://a.test", [])["timing"]
    assert t["text"][0] < t["url"][1] and t["url"][0] < t["text"][1]


def test_too_many_stuck_branches_refuse_new_work(scorer):
    stop = threading.Event()
    scorer.abandoned = [threading.Thread(target=stop.wait, daemon=True) for _ in range(scoring.MAX_ABANDONED)]
    [t.start() for t in scorer.abandoned]
    with pytest.raises(AnalysisUnavailable):
        scorer.score("a", [])
    stop.set()


def test_unlogged_verdict_is_never_returned(client):
    client.app.state.store.add_event = lambda *a: (_ for _ in ()).throw(StorageError("down"))
    r = client.post("/scan", json={"message": "a"}, headers=H)
    assert code(r) == (503, "storage_unavailable") and "Safe" not in r.text


def test_unexpected_error_is_plain_and_has_headers(client):
    client.app.state.store.settings = lambda org: 1 / 0
    r = client.post("/scan", json={"message": "a"}, headers=H)
    assert code(r) == (500, "internal_error") and r.headers["x-frame-options"] == "DENY"


def test_no_network_is_touched_for_hostile_links(client, monkeypatch):
    tried = []
    monkeypatch.setattr(socket, "getaddrinfo", lambda *a, **k: tried.append(a) or (_ for _ in ()).throw(OSError()))
    monkeypatch.setattr(socket.socket, "connect", lambda self, a: tried.append(a) or (_ for _ in ()).throw(OSError()))
    r = client.post("/scan", json={"message": "a", "urls": ["http://169.254.169.254/latest/", "http://canary.team.test/x"]}, headers=H)
    assert r.status_code == 200 and tried == []


def test_security_log_has_no_message_or_key(client, caplog):
    security.security_log.propagate = True
    with caplog.at_level("WARNING", logger="sentinel.security"):
        client.post("/scan", json={"message": "my private text"}, headers={"X-API-Key": "sg_leak"})
    line = json.loads(caplog.records[-1].message)
    assert line["status"] == 401 and line["endpoint"] == "/scan" and len(line["ip"]) == 64
    assert "private" not in caplog.text and "sg_leak" not in caplog.text
    security.security_log.propagate = False


def test_every_answer_has_frame_header_and_unknown_paths_are_plain(client):
    for r in (client.get("/health"), client.get("/nothing"), client.get("/scan"), client.get("/docs")):
        assert r.headers["x-frame-options"] == "DENY"
    assert code(client.get("/nothing")) == (404, "not_found") and code(client.get("/scan"))[0] == 405


# ---- events

@pytest.mark.parametrize("query", ["offset=-1", "limit=abc", "limit=101", "limit=0", "verdict=Bad", "from=yesterday", "offset=99999999999"])
def test_bad_paging_gets_422(client, query):
    assert client.get(f"/events?{query}", headers=H).status_code == 422


def test_events_total_and_export(client):
    client.post("/scan", json={"message": "=1+1"}, headers=H)
    r = client.get("/events", headers=H)
    assert r.headers["X-Total-Count"] == "1" and r.json()[0]["payload_text"] == "=1+1"
    out = client.get("/events/export", headers=H)
    assert out.headers["content-type"].startswith("text/csv") and "'=1+1" in out.text
    assert client.get("/events").status_code == 401


# ---- operator

class FakeAuth:
    status, org = 200, ORG

    async def get(self, url, headers):
        assert url == "http://auth.test/auth/v1/user"
        import httpx
        return httpx.Response(self.status, json={"app_metadata": {"org_id": self.org}, "user_metadata": {"org_id": "evil"}})

    async def aclose(self):
        pass


@pytest.fixture
def operator(client):
    client.app.state.http = FakeAuth()
    client.headers["Authorization"] = "Bearer token"
    return client


def test_operator_endpoints_need_a_sign_in(client):
    for method, path in (("GET", "/settings"), ("PUT", "/settings"), ("GET", "/keys/active"), ("POST", "/keys/regenerate"),
                         ("GET", "/usage"), ("GET", "/lab/report"), ("POST", "/lab/evade")):
        assert code(client.request(method, path, json={"malicious_threshold": .5, "suspicious_threshold": .1, "w_nlp": .5, "w_url": .5}))[0] == 401


def test_user_without_an_organisation_is_refused(operator):
    operator.app.state.http.org = None
    assert operator.get("/settings").status_code == 401


GOOD = {"malicious_threshold": 0.7, "suspicious_threshold": 0.2, "w_nlp": 0.7, "w_url": 0.3}


def test_settings_change_the_next_verdict(operator, scorer):
    scorer.text.value = 0.65
    assert operator.post("/scan", json={"message": "a"}, headers=H).json()["verdict"] == "Malicious"
    assert operator.put("/settings", json=GOOD).status_code == 200
    assert operator.post("/scan", json={"message": "a"}, headers=H).json()["verdict"] == "Suspicious"


@pytest.mark.parametrize("change, expected", [
    ({"w_nlp": 0.8}, "weights_sum"), ({"suspicious_threshold": 0.7}, "threshold_order"),
    ({"malicious_threshold": 1.2}, "invalid_parameters"), ({"extra": 1}, "invalid_parameters"), ({"w_nlp": "NaN"}, "invalid_parameters")])
def test_bad_settings_get_422(operator, change, expected):
    assert code(operator.put("/settings", json=GOOD | change)) == (422, expected)


def test_replaced_key_works_and_the_old_one_stops(operator):
    new = operator.post("/keys/regenerate").json()["key"]
    assert operator.get("/keys/active").json()["key"] == new
    assert operator.post("/scan", json={"message": "a"}, headers={"X-API-Key": new}).status_code == 200
    assert operator.post("/scan", json={"message": "a"}, headers=H).status_code == 401


def test_evasion_lab_scores_before_and_after_without_storing(operator):
    r = operator.post("/lab/evade", json={"message": "Verify your account", "trick": "zero_width"}).json()
    assert r["before"]["text"] != r["after"]["text"] and operator.app.state.store.stored == []
    assert code(operator.post("/lab/evade", json={"message": "a", "trick": "nope"})) == (422, "unknown_trick")


def test_21st_failed_sign_in_gets_429_without_asking_supabase(operator):
    auth, calls = operator.app.state.http, []
    real = auth.get

    async def counting(url, headers):
        calls.append(url)
        return await real(url, headers)

    auth.status, auth.get = 401, counting
    assert {operator.get("/usage").status_code for _ in range(20)} == {401}
    r = operator.get("/usage")
    assert code(r) == (429, "too_many_failed_sign_ins") and int(r.headers["Retry-After"]) > 0 and len(calls) == 20


def test_unreadable_answer_from_sign_in_is_503(operator):
    import httpx

    async def odd(url, headers):
        return httpx.Response(200, text="<html>")

    operator.app.state.http.get = odd
    assert code(operator.get("/usage")) == (503, "sign_in_unavailable")


def test_unreadable_key_secret_is_503_not_500(operator):
    operator.app.state.config.key_secret = "not-a-fernet-key"
    assert code(operator.post("/keys/regenerate")) == (503, "storage_unavailable")


# ---- findings of the phase 3 review

def test_settings_check_size_and_sign_in_before_reading_the_body(operator):
    big = {"content-type": "application/json"}
    assert operator.put("/settings", content=b"a" * 300_000, headers=big).status_code == 413
    operator.headers.pop("Authorization")
    assert operator.put("/settings", content=b"{", headers=big).status_code == 401


def test_names_of_unknown_fields_are_not_echoed(operator):
    r = operator.put("/settings", json=GOOD | {"MY-SECRET": 1})
    assert r.status_code == 422 and "MY-SECRET" not in r.text


def test_bad_keys_sent_at_the_same_time_are_all_counted(client):
    looked_up = []
    slow = client.app.state.store.org_for_key
    client.app.state.store.org_for_key = lambda h: looked_up.append(h) or time.sleep(0.05) or slow(h)
    with ThreadPoolExecutor(40) as pool:
        codes = list(pool.map(lambda _: client.post("/scan", json={"message": "a"}, headers={"X-API-Key": "bad"}).status_code, range(60)))
    assert codes.count(401) == 20 and codes.count(429) == 40 and len(looked_up) == 20


def test_good_keys_do_not_use_up_the_failure_limit(client):
    for _ in range(30):
        assert client.post("/scan", json={"message": "a"}, headers=H).status_code == 200
    assert client.post("/scan", json={"message": "a"}, headers={"X-API-Key": "bad"}).status_code == 401


def test_a_busy_sign_in_service_is_not_the_users_fault(operator):
    operator.app.state.http.status = 429
    for _ in range(25):
        assert code(operator.get("/settings")) == (503, "sign_in_unavailable")
    assert operator.post("/scan", json={"message": "a"}, headers=H).status_code == 200


def test_health_says_not_ready_when_scoring_is_stuck(client, scorer):
    stop = threading.Event()
    scorer.abandoned = [threading.Thread(target=stop.wait, daemon=True) for _ in range(scoring.MAX_ABANDONED)]
    [t.start() for t in scorer.abandoned]
    assert client.get("/health").status_code == 503
    stop.set()
    [t.join() for t in scorer.abandoned]
    assert client.get("/health").status_code == 200


@pytest.mark.parametrize("branch", ["text", "url"])
def test_a_score_that_is_not_a_number_gives_no_verdict(client, scorer, branch):
    broken = {"score": float("nan"), "reasons": [], "low_confidence": False}
    setattr(getattr(scorer, branch), "score", lambda *_: broken)
    r = client.post("/scan", json={"message": "a http://a.test"}, headers=H)
    assert code(r) == (503, "analysis_unavailable")


def test_a_stalled_database_does_not_hold_the_request(client, monkeypatch):
    monkeypatch.setattr(module, "DATABASE_SECONDS", 0.3)
    client.app.state.store.org_for_key = lambda h: time.sleep(3)
    start = time.perf_counter()
    assert code(client.post("/scan", json={"message": "a"}, headers=H)) == (503, "storage_unavailable")
    assert time.perf_counter() - start < 2


def test_many_good_requests_at_once_are_not_taken_for_failures(client):
    quick = client.app.state.store.org_for_key
    client.app.state.store.org_for_key = lambda h: time.sleep(0.02) or quick(h)
    for _ in range(19):
        client.app.state.failure_limit.add(security.hash_ip("testclient", "s"))
    with ThreadPoolExecutor(40) as pool:
        codes = set(pool.map(lambda _: client.post("/scan", json={"message": "a"}, headers=H).status_code, range(40)))
    assert codes == {200}


# ---- on a public host

def asking(*addresses, header="cf-connecting-ip"):
    headers = [(header.encode(), a.encode()) for a in addresses]
    return Request({"type": "http", "headers": headers, "client": ("10.0.0.1", 1)})


@pytest.mark.parametrize("sent, seen", [
    (["203.0.113.7"], "203.0.113.7"), ([" 203.0.113.7 "], "203.0.113.7"), (["::ffff:203.0.113.7"], "203.0.113.7"),
    (["2001:db8:1:2:aaaa::1"], "2001:db8:1:2::"), (["2001:db8:1:2:bbbb::9"], "2001:db8:1:2::"),  # one /64 is one caller
    ([], "10.0.0.1"), ([""], "10.0.0.1"), (["nonsense"], "10.0.0.1"), (["203.0.113.7, 198.51.100.1"], "10.0.0.1"),
    (["203.0.113.7", "198.51.100.1"], "10.0.0.1"), (["203.0.113.7:80"], "10.0.0.1")])
def test_address_comes_from_the_named_header_only_if_it_is_one_plain_address(sent, seen):
    assert security.client_address(asking(*sent), "CF-Connecting-IP") == seen


@pytest.mark.parametrize("setting", ["", "X-Other", "not a header", "\u062f"])
def test_without_a_usable_setting_the_socket_address_counts(setting):
    assert security.client_address(asking("203.0.113.7"), setting) == "10.0.0.1"
    assert security.client_address(asking("203.0.113.7", header="x-forwarded-for"), setting) == "10.0.0.1"


def test_one_attacker_behind_the_proxy_locks_out_only_himself(client):
    client.app.state.config.ip_header = "CF-Connecting-IP"
    attacker, other = {"CF-Connecting-IP": "203.0.113.7"}, {"CF-Connecting-IP": "198.51.100.1"}
    for _ in range(20):
        client.post("/scan", json={"message": "a"}, headers={"X-API-Key": "bad"} | attacker)
    assert client.post("/scan", json={"message": "a"}, headers=H | attacker).status_code == 429
    assert client.post("/scan", json={"message": "a"}, headers=H | other).status_code == 200


def test_hsts_only_where_the_visitor_used_https(client):
    name = "strict-transport-security"
    assert name not in client.get("/health").headers
    assert name in client.get("/health", headers={"X-Forwarded-Proto": "https"}).headers


@pytest.mark.parametrize("name", module.NEEDED)
def test_half_configured_is_not_ready_and_does_not_say_why(client, name):
    full = dict.fromkeys(module.NEEDED, "x")
    client.app.state.config = module.Config(full)
    assert client.get("/health").status_code == 200
    client.app.state.config = module.Config(full | {name: ""})
    r = client.get("/health")
    assert r.status_code == 503 and r.json() == {"status": "not_ready"}


def test_a_broken_database_address_is_not_logged_and_does_not_stop_the_service(scorer, caplog):
    state = module.app.state
    state.scorer, state.store = scorer, None
    state.config = module.Config(dict.fromkeys(module.NEEDED, "x") | {"DATABASE_URL_API": "postgresql://user:my-password%zz@db.test/x"})
    security.security_log.propagate = True
    try:
        with caplog.at_level("WARNING", logger="sentinel.security"), TestClient(module.app) as c:
            assert c.get("/health").status_code == 503
    finally:
        security.security_log.propagate = False
        state.config = state.scorer = state.store = None
    assert "not a database address" in caplog.text and "my-password" not in caplog.text


def test_a_log_file_that_cannot_be_written_does_not_stop_the_service(monkeypatch, capsys):
    def refused(*args, **kwargs):
        raise PermissionError("read-only")
    log = logging.getLogger("sentinel.test")
    monkeypatch.setattr(security, "security_log", log)
    monkeypatch.setattr(module, "RotatingFileHandler", refused)
    module.set_up_logging()
    security.log_event("still logged", 503, "startup", "")
    assert json.loads(capsys.readouterr().out)["reason"] == "still logged"


def test_a_body_that_trickles_in_is_given_up(monkeypatch):
    monkeypatch.setattr(module, "BODY_SECONDS", 0.05)

    async def receive():
        await asyncio.sleep(0.02)
        return {"type": "http.request", "body": b" ", "more_body": True}

    with pytest.raises(module.ApiError) as error:
        app = SimpleNamespace(state=SimpleNamespace(bodies=Counter(), config=None))
        asyncio.run(module.read_body(Request({"type": "http", "headers": [], "app": app}, receive)))
    assert error.value.status == 408 and not app.state.bodies


def test_only_a_few_scans_run_at_once_and_the_rest_wait(client, scorer):
    running, most = [], []

    def score(message):
        running.append(1)
        most.append(len(running))
        time.sleep(0.05)
        running.pop()
        return {"score": 0.2, "reasons": [], "low_confidence": False}

    scorer.text.score = score
    with ThreadPoolExecutor(12) as pool:
        codes = list(pool.map(lambda _: client.post("/scan", json={"message": "a"}, headers=H).status_code, range(12)))
    assert codes == [200] * 12 and max(most) == module.MAX_SCANS


def test_a_scan_that_waits_too_long_gets_no_verdict(client, scorer, monkeypatch):
    monkeypatch.setattr(module, "SCAN_WAIT_SECONDS", 0.1)
    normal = scorer.text.score
    scorer.text.score = lambda m: time.sleep(1) or normal(m)
    with ThreadPoolExecutor(module.MAX_SCANS + 1) as pool:
        answers = list(pool.map(lambda _: client.post("/scan", json={"message": "a"}, headers=H), range(module.MAX_SCANS + 1)))
    [refused] = [r for r in answers if r.status_code != 200]
    assert code(refused) == (503, "analysis_unavailable") and refused.headers["Retry-After"] == "5"
    assert len(client.app.state.store.stored) == module.MAX_SCANS


def test_too_many_open_requests_are_refused_but_health_answers(client, monkeypatch):
    monkeypatch.setattr(module, "MAX_OPEN", 1)
    inside, stop = threading.Event(), threading.Event()
    client.app.state.store.org_for_key = lambda h: inside.set() or stop.wait(5) and ORG
    with ThreadPoolExecutor(1) as pool:
        first = pool.submit(client.post, "/scan", json={"message": "a"}, headers=H)
        inside.wait(5)
        r = client.post("/scan", json={"message": "a"}, headers=H)
        assert code(r) == (503, "busy") and r.headers["x-frame-options"] == "DENY"
        assert client.get("/health").status_code == 200
        stop.set()
        assert first.result().status_code == 200
    assert client.get("/events", headers=H).status_code == 200  # the place is free again


def test_exports_have_a_limit_and_give_their_place_back(client):
    for _ in range(module.MAX_EXPORTS + 1):
        assert client.get("/events/export", headers=H).status_code == 200
    client.app.state.exports = asyncio.Semaphore(0)
    assert code(client.get("/events/export", headers=H)) == (503, "busy")


def test_a_slow_scan_keeps_its_place_until_its_thread_has_ended(client, scorer, monkeypatch):
    monkeypatch.setattr(scoring, "BRANCH_SECONDS", 0.1)
    monkeypatch.setattr(module, "SCAN_WAIT_SECONDS", 0.1)
    go, real = threading.Event(), scorer.url.score
    monkeypatch.setattr(scorer.url, "score", lambda urls: go.wait(10) and real(urls))
    for _ in range(module.MAX_SCANS):
        assert client.post("/scan", json={"message": "hi"}, headers=H).status_code == 503
    started = len(scorer.abandoned)
    refused = client.post("/scan", json={"message": "hi"}, headers=H)
    # The refused scan started no new thread, so slow scans cannot pile up behind each other.
    assert refused.status_code == 503 and "verdict" not in refused.json() and len(scorer.abandoned) == started
    go.set()
    monkeypatch.setattr(scoring, "BRANCH_SECONDS", 5.0)
    monkeypatch.setattr(module, "SCAN_WAIT_SECONDS", 5)
    assert client.post("/scan", json={"message": "hi"}, headers=H).status_code == 200


def test_one_address_cannot_take_every_place_with_slow_bodies(client):
    state = client.app.state
    state.bodies["another caller"] = module.MAX_BODIES
    assert client.post("/scan", json={"message": "hi"}, headers=H).status_code == 200
    state.bodies.clear()
    monkey, state.bodies = state.bodies, defaultdict(lambda: module.MAX_BODIES)
    answer = client.post("/scan", json={"message": "hi"}, headers=H)
    state.bodies = monkey
    assert (answer.status_code, answer.json()["error_code"]) == (503, "busy")
    assert client.post("/scan", json={"message": "hi"}, headers=H).status_code == 200 and not state.bodies


def test_a_page_of_events_gives_its_place_back_also_after_a_failure(client, monkeypatch):
    monkeypatch.setattr(module, "SCAN_WAIT_SECONDS", 0.2)
    for _ in range(module.MAX_PAGES + 1):
        assert client.get("/events", headers=H).status_code == 200
    monkeypatch.setattr(client.app.state.store, "events", lambda *_: (_ for _ in ()).throw(StorageError("down")))
    for _ in range(module.MAX_PAGES + 1):
        assert client.get("/events", headers=H).json()["error_code"] == "storage_unavailable"
