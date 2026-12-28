"""Sentinel-Guard API (SPEC section 5). Run: uvicorn api.app:app --port 8000"""
import asyncio
import functools
import hashlib
import json
import logging
import os
import sys
import time
import unicodedata
import uuid
import weakref
from collections import Counter
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler
from typing import Annotated, Literal

import anyio
import httpx
import psycopg
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Query, Request
from fastapi.concurrency import iterate_in_threadpool, run_in_threadpool
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from starlette.datastructures import Headers
from starlette.exceptions import HTTPException

from api import security
from api.db import SETTINGS, StorageError, Store, csv_lines
from api.scoring import MAX_URLS, ROOT, AnalysisUnavailable, Scorer, composite_score, decide

from common import normalise  # noqa: E402  (ml/ is on the path after api.scoring is imported)
from evasion import TRICKS, apply  # noqa: E402
from urlfeat import is_valid  # noqa: E402

MAX_BODY, MAX_MESSAGE, MAX_URL = 256 * 1024, 50_000, 2048
MAX_EXPORT = 50_000
DATABASE_SECONDS = 10
BODY_SECONDS = 15
# The free host has 512 MB for everything, so the work done at the same time has a limit.
MAX_OPEN = 100  # requests, each with up to 256 KB of body before its key is checked
MAX_SCANS, SCAN_WAIT_SECONDS = 2, 10
SLOW_SECONDS = 60  # a scan thread still running after this counts as stuck, not slow
MAX_BODIES = 20  # bodies one caller may be sending at the same time
MAX_PAGES = 4  # pages of events in memory at once: a page of 100 long messages takes about 20 MB
MAX_EXPORTS = 2
REQUEST_SECONDS = 180  # nobody can hold a place longer; the dashboard gives an export the same time

NEEDED = ("DATABASE_URL_API", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "KEY_ENCRYPTION_SECRET", "IP_HASH_SECRET")


class ApiError(Exception):
    def __init__(self, status, code, message, reason=None, retry_after=None):
        self.status, self.code, self.message = status, code, message
        self.reason, self.retry_after = reason or code, retry_after


class Config:
    def __init__(self, env):
        self.database = env.get("DATABASE_URL_API", "")
        self.supabase_url = env.get("SUPABASE_URL", "").rstrip("/")
        self.supabase_key = env.get("SUPABASE_PUBLISHABLE_KEY", "")
        self.key_secret = env.get("KEY_ENCRYPTION_SECRET", "")
        self.ip_secret = env.get("IP_HASH_SECRET", "")
        self.ip_header = env.get("CLIENT_IP_HEADER", "").strip()
        self.mail_guard = env.get("MAIL_GUARD", "").strip().lower() == "on"
        self.mail_address = env.get("MAIL_ADDRESS", "").strip()
        self.mail_password = "".join(env.get("MAIL_APP_PASSWORD", "").split())  # Google shows it with spaces
        self.org_id = env.get("ORG_ID", "").strip().lower()
        self.missing = [name for name in NEEDED if not env.get(name)]


def set_up_logging():
    if not security.security_log.handlers:
        handlers = [logging.StreamHandler(sys.stdout)]
        try:
            handlers.append(RotatingFileHandler(ROOT / "api" / "security.log", maxBytes=5_000_000, backupCount=3, encoding="utf-8"))
        except OSError:
            pass  # a container has a read-only folder, and its host keeps the standard output
        for handler in handlers:
            handler.setFormatter(logging.Formatter("%(message)s"))
            security.security_log.addHandler(handler)
        security.security_log.propagate = False


@asynccontextmanager
async def lifespan(app):
    set_up_logging()
    if app.state.config is None:
        # .env.local-demo switches to the local stand-in (tools/local_supabase.py).
        load_dotenv(ROOT / os.environ.get("SENTINEL_ENV_FILE", ".env"))
        load_dotenv(ROOT / ".env.mail")  # optional: the mailbox for both modes. It never replaces a value that is already set.
        app.state.config = Config(os.environ)
    config = app.state.config
    if app.state.scorer is None:
        try:
            app.state.scorer = await run_in_threadpool(Scorer)
        except Exception as error:  # stay up but not ready, and say why in the log only
            security.log_event(f"models not loaded: {type(error).__name__}: {error}", 503, "startup", "")
    if config.missing:
        security.log_event("not configured: " + ", ".join(config.missing), 503, "startup", "")
    if app.state.store is None and config.database and config.ip_secret:
        try:
            app.state.store = Store(config.database)
            app.state.store.open()
        except psycopg.ProgrammingError:  # its message repeats the address, password included
            security.log_event("DATABASE_URL_API is not a database address", 503, "startup", "")
    app.state.scans, app.state.exports, app.state.pages = asyncio.Semaphore(MAX_SCANS), asyncio.Semaphore(MAX_EXPORTS), asyncio.Semaphore(MAX_PAGES)
    app.state.bodies, app.state.slow = Counter(), set()
    app.state.http = httpx.AsyncClient(timeout=5, follow_redirects=False)
    app.state.guard = mail.Guard(app.state) if config.mail_guard else None
    yield
    if app.state.guard:
        await app.state.guard.stop()
    await app.state.http.aclose()
    if app.state.store:
        app.state.store.close()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.state.scorer = app.state.store = app.state.config = None
app.state.key_limit = security.SlidingWindow(60)
app.state.failure_limit = security.SlidingWindow(20)
app.state.operators = {}
app.state.sign_in_locks = weakref.WeakValueDictionary()  # an unused lock disappears on its own


# ---------------------------------------------------------------- errors and headers

def ip_hash(request):
    config = request.app.state.config
    return security.hash_ip(security.client_address(request, config.ip_header), config.ip_secret) if config and config.ip_secret else "no secret set"


def error_response(request, error):
    if error.status in (401, 408, 413, 415, 422, 429, 503):
        security.log_event(error.reason, error.status, request.url.path, ip_hash(request))
    headers = {"Retry-After": str(error.retry_after)} if error.retry_after else {}
    return JSONResponse({"error_code": error.code, "message": error.message}, error.status, headers)


@app.exception_handler(ApiError)
async def api_error(request, error):
    return error_response(request, error)


@app.exception_handler(StorageError)
async def storage_error(request, error):
    return error_response(request, ApiError(503, "storage_unavailable", "The database is not available. Try again shortly.",
                                            f"storage: {error}"))


@app.exception_handler(RequestValidationError)
async def invalid_request(request, error):
    # Name the field only. The submitted value must not come back (FR-61).
    fields = sorted({str(e["loc"][-1]) for e in error.errors() if e["loc"] and e["loc"][0] == "query"}) or ["the request"]
    return error_response(request, ApiError(422, "invalid_parameters", "Check these fields: " + ", ".join(fields)))


@app.exception_handler(HTTPException)
async def http_error(request, error):
    names = {404: ("not_found", "There is nothing at this address."), 405: ("method_not_allowed", "This method is not supported here.")}
    code, message = names.get(error.status_code, ("request_failed", "The request could not be completed."))
    return error_response(request, ApiError(error.status_code, code, message))


class Shell:
    """Outermost layer: security headers on every answer, a limit on open requests and on their time,
    and a plain 500 if something unexpected breaks."""

    def __init__(self, inner):
        self.inner, self.open = inner, 0

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.inner(scope, receive, send)
        started = False
        # A host that ends HTTPS in front of this service says so in a header. A forged one only changes the forger's own answer.
        encrypted = "https" in (scope["scheme"], Headers(scope=scope).get("x-forwarded-proto"))

        async def send_with_headers(message):
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
                extra = [(b"x-frame-options", b"DENY"), (b"x-content-type-options", b"nosniff"), (b"cache-control", b"no-store")]
                if encrypted:
                    extra.append((b"strict-transport-security", b"max-age=31536000; includeSubDomains"))
                message = message | {"headers": [*message.get("headers", []), *extra]}
            await send(message)

        answer = self.inner
        if self.open >= MAX_OPEN and scope["path"] != "/health":  # a busy service must not look broken to its host
            answer = error_response(Request(scope), ApiError(503, "busy", "The service is busy. Try again shortly.", retry_after=5))
        self.open += 1
        try:
            async with asyncio.timeout(REQUEST_SECONDS):
                await answer(scope, receive, send_with_headers)
        except Exception as error:
            logging.getLogger("sentinel").error("unexpected %s at %s", type(error).__name__, scope["path"])
            if not started:
                body = JSONResponse({"error_code": "internal_error", "message": "Something went wrong on our side."}, 500)
                await body(scope, receive, send_with_headers)
        finally:
            self.open -= 1


app.add_middleware(Shell)


# ---------------------------------------------------------------- shared checks

async def read_body(request):
    """Stop at 256 KB, by the header or while reading (FR-50), and when the body only trickles in."""
    too_large = ApiError(413, "body_too_large", "The request is larger than 256 KB.")
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_BODY:
        raise too_large
    # Nobody has shown a key yet, so one address must not take every open place with slow bodies.
    bodies, caller = request.app.state.bodies, ip_hash(request)
    if bodies[caller] >= MAX_BODIES:
        raise ApiError(503, "busy", "The service is busy. Try again shortly.", "too many bodies from one address", 5)
    bodies[caller] += 1
    body = bytearray()
    try:
        async with asyncio.timeout(BODY_SECONDS):
            async for chunk in request.stream():
                body += chunk
                if len(body) > MAX_BODY:
                    raise too_large
    except TimeoutError:
        raise ApiError(408, "body_too_slow", "The request took too long to arrive.") from None
    finally:
        bodies[caller] -= 1
        if not bodies[caller]:
            del bodies[caller]
    return bytes(body)


def require_json(request):
    kind = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if kind != "application/json" or request.headers.get("content-encoding", "identity").strip().lower() != "identity":
        raise ApiError(415, "unsupported_media_type", "Send uncompressed JSON. Files are not accepted.")


def parse_json(body):
    try:
        data = json.loads(body)
    except (ValueError, RecursionError):
        raise ApiError(400, "malformed_json", "The request body is not valid JSON.") from None
    if not isinstance(data, dict):
        raise ApiError(422, "invalid_body", "Send a JSON object with a message.")
    return data


def clean_text(text):
    """Drop what PostgreSQL cannot store: NUL and half of a surrogate pair."""
    return text.replace("\0", "").encode("utf-16", "surrogatepass").decode("utf-16", "replace")


def check_message(message):
    if not isinstance(message, str):
        raise ApiError(422, "invalid_message", "message is required and must be text.")
    message = clean_text(message)
    # Some characters expand when normalised, so the limit holds before and after. A few become 18 characters, and
    # cleaning 50,000 of those stops every other request for a second, so they are counted first.
    expanded = sum(n * len(unicodedata.normalize("NFKC", c)) for c, n in Counter(message).items())
    if not 1 <= len(message) <= MAX_MESSAGE or expanded > 4 * MAX_MESSAGE or not 1 <= len(normalise(message)) <= MAX_MESSAGE:
        raise ApiError(422, "message_length", "message must have 1 to 50,000 visible characters.")
    return message


def check_urls(urls):
    if urls is None:
        return []
    if not isinstance(urls, list) or not all(isinstance(u, str) for u in urls):
        raise ApiError(422, "invalid_urls", "urls must be a list of text values.")
    if len(urls) > MAX_URLS:
        raise ApiError(422, "too_many_urls", f"urls can have at most {MAX_URLS} entries.")
    urls = [clean_text(u) for u in urls]
    long = [str(i + 1) for i, u in enumerate(urls) if len(u) > MAX_URL]
    if long:
        raise ApiError(422, "url_too_long", f"A URL can have at most 2,048 characters. Check entry {', '.join(long)}.")
    bad = [str(i + 1) for i, u in enumerate(urls) if not is_valid(u)]
    if bad:
        raise ApiError(422, "malformed_url", f"Not a valid URL: entry {', '.join(bad)}.")
    return urls


def need_store(request):
    if request.app.state.store is None:
        raise StorageError("not configured")
    return request.app.state.store


async def database(call, *args):
    """Run a database call in a thread, but never wait for a stalled network longer than this."""
    try:
        with anyio.fail_after(DATABASE_SECONDS):
            return await anyio.to_thread.run_sync(functools.partial(call, *args), abandon_on_cancel=True)
    except TimeoutError:
        raise StorageError("timed out") from None


def need_scorer(state):
    if state.scorer is None:
        raise ApiError(503, "analysis_unavailable", "The request could not be analysed.", "models not loaded")
    return state.scorer


def one_at_a_time(request, caller):
    """A lock per caller. Checking the limit, looking up the key and counting a failure happen as one
    step, so many requests sent at once can neither slip past the limit nor use it up."""
    return request.app.state.sign_in_locks.setdefault(caller, asyncio.Lock())


async def key_org(request: Request):
    """Too many bad keys, then the key itself (SPEC 5.1 steps 3 and 4)."""
    state, caller = request.app.state, ip_hash(request)
    key = request.headers.get("x-api-key", "")
    async with one_at_a_time(request, caller):
        if wait := state.failure_limit.wait(caller):
            raise ApiError(429, "too_many_failed_keys", "Too many failed attempts. Wait and try again.", retry_after=wait)
        org = await database(need_store(request).org_for_key, security.hash_key(key)) if 0 < len(key) <= 200 else None
        if not org:
            state.failure_limit.add(caller)
            raise ApiError(401, "invalid_api_key", "The API key is missing or not valid.")
    return org


async def operator_org(request: Request):
    """The signed-in operator's organisation. Supabase Auth checks the token."""
    state, caller = request.app.state, ip_hash(request)
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    digest = hashlib.sha256(token.encode("utf-8", "replace")).hexdigest()
    # Bad tokens are counted like bad keys, so nobody can make this API flood Supabase Auth.
    async with one_at_a_time(request, caller):
        if wait := state.failure_limit.wait(caller):
            raise ApiError(429, "too_many_failed_sign_ins", "Too many failed attempts. Wait and try again.", retry_after=wait)
        now = time.monotonic()
        state.operators = {k: v for k, v in state.operators.items() if v[1] > now}
        if digest in state.operators:
            return state.operators[digest][0]
        usable = scheme.lower() == "bearer" and 0 < len(token) <= 8192 and state.config.supabase_url
        org = await organisation_of(state, token) if usable else None
        if not org:
            state.failure_limit.add(caller)
            raise ApiError(401, "not_signed_in", "Sign in again.")
        state.operators[digest] = (org, now + 30)  # shortcut: a sign-out takes up to 30 s to count here
    return org


async def organisation_of(state, token):
    """None if Supabase refuses the token. A service problem is not the caller's fault, so it is a 503."""
    unavailable = ApiError(503, "sign_in_unavailable", "The sign-in service is not available. Try again shortly.")
    try:
        answer = await state.http.get(f"{state.config.supabase_url}/auth/v1/user",
                                      headers={"Authorization": f"Bearer {token}", "apikey": state.config.supabase_key})
        user = answer.json() if answer.status_code == 200 else {}
    except (httpx.HTTPError, ValueError):  # ValueError covers a broken answer and a token that is not plain text
        raise unavailable from None
    if answer.status_code not in (200, 401, 403):
        raise unavailable
    try:
        return str(uuid.UUID((user.get("app_metadata") or {}).get("org_id")))
    except (ValueError, TypeError, AttributeError):
        return None


KeyOrg = Annotated[str, Depends(key_org)]
OperatorOrg = Annotated[str, Depends(operator_org)]


async def analyse(state, message, urls):
    scorer, places = need_scorer(state), state.scans
    try:
        async with asyncio.timeout(SCAN_WAIT_SECONDS):
            await places.acquire()
    except TimeoutError:
        raise ApiError(503, "analysis_unavailable", "The service is busy, so the request was not analysed.", "too many scans waiting", 5) from None
    running = ()
    try:
        return await run_in_threadpool(scorer.score, message, urls)
    except AnalysisUnavailable as error:
        running = error.running
        raise ApiError(503, "analysis_unavailable", "The request could not be analysed.", str(error)) from None
    finally:
        if running:  # they still use the processor, so the place stays taken until they end
            waiting = asyncio.create_task(release_after(places, running))
            state.slow.add(waiting)
            waiting.add_done_callback(state.slow.discard)
        else:
            places.release()


async def release_after(places, threads):
    try:
        async with asyncio.timeout(SLOW_SECONDS):
            while any(t.is_alive() for t in threads):
                await asyncio.sleep(0.2)
    except TimeoutError:
        pass  # stuck for good: the scorer counts these and /health reports them
    finally:
        places.release()


async def score_and_store(state, store, org, message, urls, source, incomplete=False):
    """The one way to a verdict, for /scan and for Mail Guard. incomplete: something was cut before, so it is never Safe."""
    result = await analyse(state, message, urls)
    result["urls_truncated"] = result["urls_truncated"] or incomplete
    limits = await database(store.settings, org)
    composite = composite_score(result["nlp_score"], result["url_score"], limits["w_nlp"], limits["w_url"])
    verdict = decide(composite, limits["malicious_threshold"], limits["suspicious_threshold"],
                     result["low_confidence"], result["urls_truncated"])
    shown = {k: result[k] for k in ("nlp_score", "url_score", "low_confidence", "urls_truncated", "language",
                                    "language_confidence", "indicators")}
    event = {"event_id": str(uuid.uuid4()), "verdict": verdict, "composite_score": composite, **shown,
             **state.scorer.versions}
    stored = event | {
        "created_at": datetime.now(timezone.utc), "source_ip_hash": source,
        "payload_hash": hashlib.sha256("\n".join([normalise(message), *urls]).encode()).hexdigest(),
        "payload_text": message + ("\n\nLinks submitted:\n" + "\n".join(urls) if urls else "")}
    # Stored before it is returned: a verdict that is not in the log is never given (TBD-09).
    await database(store.add_event, org, stored)
    return event


# ---------------------------------------------------------------- endpoints

@app.get("/health")
async def health(request: Request):
    state = request.app.state
    # The database itself is not asked: a short break there is no reason for the host to restart this service.
    ready = state.scorer and not state.scorer.stuck() and state.store and not state.config.missing
    return {"status": "ready", **state.scorer.versions} if ready else JSONResponse({"status": "not_ready"}, 503)


@app.post("/scan")
async def scan(request: Request):
    start = time.perf_counter()
    body = await read_body(request)
    require_json(request)
    org = await key_org(request)
    limiter = request.app.state.key_limit
    if wait := limiter.wait(org):  # one active key per organisation, so this is per key
        raise ApiError(429, "rate_limited", "This key has reached 60 scans a minute.", retry_after=wait)
    limiter.add(org)
    data = parse_json(body)
    message, urls = check_message(data.get("message")), check_urls(data.get("urls"))
    store = need_store(request)
    event = await score_and_store(request.app.state, store, org, message, urls, ip_hash(request))
    return event | {"processing_time_ms": round((time.perf_counter() - start) * 1000)}


Verdict = Literal["Safe", "Suspicious", "Malicious"]


class HeldAnswer(JSONResponse):
    """Keeps its place until the last byte is sent, because a slow reader holds the whole page in memory."""

    def __init__(self, places, content, headers):
        super().__init__(content, headers=headers)
        self.places = places

    async def __call__(self, scope, receive, send):
        try:
            await super().__call__(scope, receive, send)
        finally:
            self.places.release()


@app.get("/events")
async def events(request: Request, org: KeyOrg, offset: Annotated[int, Query(ge=0, le=10_000_000)] = 0,
                 limit: Annotated[int, Query(ge=1, le=100)] = 25, q: Annotated[str | None, Query(max_length=200)] = None,
                 verdict: Verdict | None = None, start: Annotated[datetime | None, Query(alias="from")] = None,
                 end: Annotated[datetime | None, Query(alias="to")] = None):
    store, places = need_store(request), request.app.state.pages
    try:
        async with asyncio.timeout(SCAN_WAIT_SECONDS):
            await places.acquire()
    except TimeoutError:
        raise ApiError(503, "busy", "The service is busy. Try again shortly.", "too many pages of events", 5) from None
    try:
        rows, total = await database(store.events, org, offset, limit, clean_text(q) if q else None, verdict, start, end)
        return HeldAnswer(places, jsonable_encoder(rows), {"X-Total-Count": str(total)})
    except BaseException:
        places.release()
        raise


async def one_export(places, lines):
    async with places:
        async for line in iterate_in_threadpool(lines):
            yield line


@app.get("/events/export")
async def export(request: Request, org: KeyOrg, q: Annotated[str | None, Query(max_length=200)] = None,
                 verdict: Verdict | None = None, start: Annotated[datetime | None, Query(alias="from")] = None,
                 end: Annotated[datetime | None, Query(alias="to")] = None):
    store, filters = need_store(request), (clean_text(q) if q else None, verdict, start, end)
    if request.app.state.exports.locked():
        raise ApiError(503, "busy", "Other downloads are still running. Try again shortly.", "too many exports", 10)
    _, total = await database(store.events, org, 0, 1, *filters)
    if total > MAX_EXPORT:
        raise ApiError(422, "export_too_large", "More than 50,000 events match. Choose a shorter period.")
    # Streamed in batches, so a large export never sits in memory at once (NFR-33).
    return StreamingResponse(one_export(request.app.state.exports, csv_lines(store.export_rows(org, *filters))), media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": 'attachment; filename="sentinel-guard-events.csv"',
                                      "X-Total-Count": str(total)})


class Settings(BaseModel):
    model_config = ConfigDict(extra="forbid")
    malicious_threshold: float = Field(ge=0, le=1)
    suspicious_threshold: float = Field(ge=0, le=1)
    w_nlp: float = Field(ge=0, le=1)
    w_url: float = Field(ge=0, le=1)


@app.get("/settings")
async def get_settings(request: Request, org: OperatorOrg):
    values = await database(need_store(request).settings, org)
    scorer = request.app.state.scorer
    defaults = {k: scorer.manifest["thresholds"][n] for k, n in
                (("malicious_threshold", "malicious"), ("suspicious_threshold", "suspicious"), ("w_nlp", "w_nlp"), ("w_url", "w_url"))} if scorer else None
    return {k: values[k] for k in (*SETTINGS, "updated_at")} | {"defaults": defaults}


@app.put("/settings")
async def put_settings(request: Request, org: OperatorOrg):
    body = await read_body(request)
    require_json(request)
    try:
        values = Settings.model_validate(parse_json(body))
    except ValidationError as error:
        # Only names of our own fields come back, never what the caller sent (FR-61).
        known = sorted({str(e["loc"][0]) for e in error.errors() if e["loc"] and e["loc"][0] in SETTINGS})
        raise ApiError(422, "invalid_parameters", f"Check these fields: {', '.join(known)}." if known else "There is a field that is not known.") from None
    v = {k: round(getattr(values, k), 4) for k in SETTINGS}
    if v["suspicious_threshold"] >= v["malicious_threshold"]:
        raise ApiError(422, "threshold_order", "The Suspicious threshold must be below the Malicious threshold.")
    if round(v["w_nlp"] + v["w_url"], 4) != 1:
        raise ApiError(422, "weights_sum", "The two weights must add up to 1.")
    await database(need_store(request).save_settings, org, v)
    return v


def need_key_secret(request):
    secret = request.app.state.config.key_secret
    try:
        security.Fernet(secret)
    except (ValueError, TypeError):
        raise StorageError("KEY_ENCRYPTION_SECRET is missing or not a valid key") from None
    return secret


@app.get("/keys/active")
async def active_key(request: Request, org: OperatorOrg):
    row = await database(need_store(request).active_key, org)
    if not row:
        raise ApiError(404, "no_active_key", "There is no active key. Create one.")
    key = security.decrypt_key(row["key_encrypted"], need_key_secret(request))
    if key is None:
        raise ApiError(503, "key_unreadable", "The stored key cannot be read. Replace it.")
    return {"key": key, "created_at": row["created_at"]}


@app.post("/keys/regenerate")
async def regenerate_key(request: Request, org: OperatorOrg):
    key = security.new_api_key()
    encrypted = security.encrypt_key(key, need_key_secret(request))
    await database(need_store(request).replace_key, org, security.hash_key(key), encrypted)
    return {"key": key}


@app.get("/usage")
async def usage(request: Request, org: OperatorOrg):
    return await database(need_store(request).usage, org)


@app.get("/lab/report")
async def lab_report(request: Request, _: OperatorOrg):
    return need_scorer(request.app.state).report


@app.post("/lab/evade")
async def evade(request: Request, org: OperatorOrg):
    """Score a message before and after one trick. Nothing is stored."""
    body = await read_body(request)
    require_json(request)
    data = parse_json(body)
    trick = data.get("trick")
    if not isinstance(trick, str) or trick not in TRICKS:
        raise ApiError(422, "unknown_trick", "Choose one of the listed tricks.")
    message = check_message(data.get("message"))
    limits = await database(need_store(request).settings, org)
    changed = apply(trick, message)
    if len(changed) > MAX_MESSAGE:
        raise ApiError(422, "message_length", "The message is too long for this trick.")

    async def one(text):
        r = await analyse(request.app.state, text, [])
        c = composite_score(r["nlp_score"], r["url_score"], limits["w_nlp"], limits["w_url"])
        return {"text": text, "composite_score": c, "nlp_score": r["nlp_score"], "url_score": r["url_score"],
                "low_confidence": r["low_confidence"], "indicators": r["indicators"],
                "verdict": decide(c, limits["malicious_threshold"], limits["suspicious_threshold"], r["low_confidence"], r["urls_truncated"])}

    before, after = await asyncio.gather(one(message), one(changed))
    return {"trick": trick, "name": TRICKS[trick][0], "before": before, "after": after}


from api import mail  # noqa: E402  (it uses the checks above, so it comes last. Import api.app first, never api.mail)

app.include_router(mail.router)
