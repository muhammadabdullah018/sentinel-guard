"""A small stand-in for Supabase on this laptop: PostgreSQL, sign-in and the live feed.

It is NOT Supabase. It exists so the dashboard can be tested, and shown without internet, before
the real project is set up. It uses the same tables and access rules (supabase/migrations).
It listens on this machine only and writes its settings to .env.local-demo.
Sign in with operator@sentinel.test and the password in OPERATOR below.

Usage: .venv/Scripts/python tools/local_supabase.py
"""
import asyncio
import base64
import hashlib
import hmac
import json
import secrets
import socket
import subprocess
import sys
import threading
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

import pgserver
import psycopg
import uvicorn
from cryptography.fernet import Fernet
from dotenv import dotenv_values
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from psycopg.rows import dict_row

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from api.security import encrypt_key, hash_key, new_api_key  # noqa: E402
from setup_db import migrate  # noqa: E402

ENV, DATA, PORT = ROOT / ".env.local-demo", ROOT / ".local" / "pg", 54321
TABLES = ("scan_events", "stream_truth")
SESSION = 12 * 3600  # a demo day, so nobody is signed out in the middle of a presentation
# Not a secret: this server only answers on 127.0.0.1 and holds demo data. Real sign-in is Supabase Auth.
OPERATOR = ("operator@sentinel.test", "local-demo-only")


def prepare(admin, env):
    """Create the tables, one organisation and its key the first time."""
    with psycopg.connect(admin, autocommit=True) as c:
        new = not c.execute("select to_regclass('public.scan_events')").fetchone()[0]
        if new:
            c.execute((ROOT / "supabase" / "local_stub.sql").read_text(encoding="utf-8"))
        migrate(c)
        if new:
            c.execute("""create function private.announce() returns trigger language plpgsql as $$
                         begin perform pg_notify('inserted', tg_table_name || ' ' || new.event_id); return new; end $$""")
            for table in TABLES:
                c.execute(f"create trigger announce after insert on public.{table} for each row execute function private.announce()")
        org = c.execute("select org_id from organizations limit 1").fetchone()
        if not org:
            org = c.execute("insert into organizations (name) values ('Local demo') returning org_id").fetchone()
            t = json.loads((ROOT / "models" / "manifest.json").read_text(encoding="utf-8"))["thresholds"]
            c.execute("insert into detection_settings (org_id, malicious_threshold, suspicious_threshold, w_nlp, w_url) values (%s, %s, %s, %s, %s)",
                      (org[0], t["malicious"], t["suspicious"], t["w_nlp"], t["w_url"]))
            key = new_api_key()
            c.execute("insert into api_keys (org_id, key_hash, key_encrypted) values (%s, %s, %s)",
                      (org[0], hash_key(key), encrypt_key(key, env["KEY_ENCRYPTION_SECRET"])))
    return str(org[0])


def settings(admin):
    """Keep the secrets from the last start; the database port can change every time."""
    old = dotenv_values(ENV) if ENV.exists() else {}
    env = {
        "SUPABASE_URL": f"http://127.0.0.1:{PORT}", "SUPABASE_PUBLISHABLE_KEY": "local-demo",
        "DATABASE_URL_API": admin.replace("postgres:@", "sentinel_api:@"),
        "KEY_ENCRYPTION_SECRET": old.get("KEY_ENCRYPTION_SECRET") or Fernet.generate_key().decode(),
        "IP_HASH_SECRET": old.get("IP_HASH_SECRET") or secrets.token_urlsafe(32),
        "LOCAL_JWT_SECRET": old.get("LOCAL_JWT_SECRET") or secrets.token_urlsafe(32),
    }
    return env


def save(env):
    ENV.write_text("# Written by tools/local_supabase.py. For the local stand-in only.\n"
                   + "".join(f"{k}={v}\n" for k, v in env.items()), encoding="utf-8")


def b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


class Stand:
    def __init__(self, admin, env, org):
        self.admin, self.env, self.org = admin, env, org
        self.user = {"id": str(uuid.uuid5(uuid.NAMESPACE_DNS, "operator")), "aud": "authenticated", "role": "authenticated",
                     "email": OPERATOR[0], "app_metadata": {"org_id": org}, "user_metadata": {},
                     "created_at": "2026-12-28T00:00:00Z"}
        self.refresh_tokens, self.sockets, self.sockets_v2, self.loop = set(), {}, {}, None

    def _sign(self, text):
        return b64(hmac.new(self.env["LOCAL_JWT_SECRET"].encode(), text.encode(), hashlib.sha256).digest())

    def session(self):
        expires = int(time.time()) + SESSION
        claims = {"sub": self.user["id"], "aud": "authenticated", "role": "authenticated", "exp": expires,
                  "email": self.user["email"], "app_metadata": self.user["app_metadata"]}
        head = b64(b'{"alg":"HS256","typ":"JWT"}') + "." + b64(json.dumps(claims).encode())
        refresh = secrets.token_urlsafe(16)
        self.refresh_tokens.add(refresh)
        return {"access_token": f"{head}.{self._sign(head)}", "token_type": "bearer", "expires_in": SESSION, "expires_at": expires,
                "refresh_token": refresh, "user": self.user}

    def claims(self, token):
        try:
            head, _, signature = (token or "").rpartition(".")
            part = head.split(".")[1]
            claims = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))
            return claims if hmac.compare_digest(signature, self._sign(head)) and claims["exp"] > time.time() else None
        except (ValueError, IndexError, KeyError):
            return None

    def listen(self):
        with psycopg.connect(self.admin, autocommit=True) as c:
            c.execute("listen inserted")
            for note in c.notifies():
                table, event_id = note.payload.split(" ")
                asyncio.run_coroutine_threadsafe(self.send(table, event_id), self.loop)

    def visible_row(self, table, event_id, claims):
        """Read the row as the operator would, so the same access rules decide."""
        with psycopg.connect(self.admin, row_factory=dict_row) as c:
            c.execute("set local role authenticated")
            c.execute("select set_config('request.jwt.claims', %s, true)", (json.dumps(claims),))
            row = c.execute(f"select to_jsonb(t) as row from public.{table} t where event_id = %s", (event_id,)).fetchone()
        return row and row["row"]

    async def send(self, table, event_id):
        for socket, joined in list(self.sockets.items()):
            for topic, info in joined.items():
                ids = [c["id"] for c in info["changes"] if c["table"] == table]
                row = ids and info["claims"] and await asyncio.to_thread(self.visible_row, table, event_id, info["claims"])
                if row:
                    data = {"schema": "public", "table": table, "type": "INSERT", "commit_timestamp": row["created_at"],
                            "columns": [{"name": k, "type": "text"} for k in row], "record": row, "errors": None}
                    await self.push(socket, topic, "postgres_changes", {"ids": ids, "data": data})

    async def push(self, socket, topic, event, payload, ref=None, join_ref=None):
        message = {"topic": topic, "event": event, "payload": payload, "ref": ref, "join_ref": join_ref}
        try:
            await socket.send_text(json.dumps([join_ref, ref, topic, event, payload] if self.sockets_v2.get(socket) else message))
        except (RuntimeError, WebSocketDisconnect):
            self.sockets.pop(socket, None)


def build(stand):
    @asynccontextmanager
    async def lifespan(_):
        stand.loop = asyncio.get_running_loop()
        threading.Thread(target=stand.listen, daemon=True).start()
        yield

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    # The dashboard signs in from the browser, as with Supabase. Only pages of this computer may ask.
    app.add_middleware(CORSMiddleware, allow_origin_regex=r"http://(localhost|127\.0\.0\.1):\d+", allow_methods=["*"], allow_headers=["*"])

    @app.post("/auth/v1/token")
    async def token(request: Request, grant_type: str = ""):
        body = await request.json()
        if grant_type == "password":
            good = hmac.compare_digest(str(body.get("password", "")).encode(), OPERATOR[1].encode())
            if good and str(body.get("email", "")).lower() == OPERATOR[0]:
                return stand.session()
        elif grant_type == "refresh_token" and body.get("refresh_token") in stand.refresh_tokens:
            stand.refresh_tokens.discard(body["refresh_token"])
            return stand.session()
        return JSONResponse({"code": 400, "error_code": "invalid_credentials", "msg": "Invalid login credentials"}, 400)

    @app.get("/auth/v1/user")
    async def user(request: Request):
        claims = stand.claims(request.headers.get("authorization", "").removeprefix("Bearer "))
        return stand.user if claims else JSONResponse({"code": 401, "msg": "invalid JWT"}, 401)

    @app.post("/auth/v1/logout")
    async def logout():
        return Response(status_code=204)

    @app.websocket("/realtime/v1/websocket")
    async def realtime(socket: WebSocket, vsn: str = "1.0.0"):
        await socket.accept()
        stand.sockets[socket], stand.sockets_v2[socket] = {}, vsn.startswith("2")
        try:
            while True:
                m = json.loads(await socket.receive_text())
                if isinstance(m, list):
                    m = dict(zip(("join_ref", "ref", "topic", "event", "payload"), m))
                topic, event, payload, ref = m["topic"], m["event"], m.get("payload") or {}, m.get("ref")
                reply = {"status": "ok", "response": {}}
                if event == "phx_join":
                    wanted = payload.get("config", {}).get("postgres_changes", [])
                    changes = [c | {"id": 1000 + i} for i, c in enumerate(wanted) if c.get("table") in TABLES]
                    stand.sockets[socket][topic] = {"changes": changes, "claims": stand.claims(payload.get("access_token"))}
                    reply["response"] = {"postgres_changes": changes}
                elif event == "access_token" and topic in stand.sockets[socket]:
                    stand.sockets[socket][topic]["claims"] = stand.claims(payload.get("access_token"))
                    continue
                elif event == "phx_leave":
                    stand.sockets[socket].pop(topic, None)
                await stand.push(socket, topic, "phx_reply", reply, ref, m.get("join_ref"))
                if event == "phx_join":
                    await stand.push(socket, topic, "system", {"status": "ok", "extension": "postgres_changes", "channel": topic,
                                                               "message": "Subscribed to PostgreSQL"}, None, m.get("join_ref"))
        except (WebSocketDisconnect, ValueError, KeyError):
            pass
        finally:
            stand.sockets.pop(socket, None)
            stand.sockets_v2.pop(socket, None)

    return app


def close_leftover():
    """After a hard stop, such as closing the window, the old database is still there but can no longer
    open connections on Windows. It must be closed, not used again."""
    with socket.socket() as s:
        if s.connect_ex(("127.0.0.1", PORT)) == 0:
            raise SystemExit(f"Port {PORT} is in use. The local stand-in is already running.")
    if (DATA / "postmaster.pid").exists():
        try:
            pgserver.pg_ctl(["-w", "-m", "fast", "stop"], pgdata=DATA, timeout=30)
            print("Closed a database left over from the last run.", flush=True)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            pass  # a stale file only: nothing is running


def main():
    DATA.mkdir(parents=True, exist_ok=True)
    close_leftover()
    for attempt in range(5):
        # After a hard stop the old database may still be closing down, so ask it a question first.
        try:
            admin = pgserver.get_server(DATA, cleanup_mode="stop").get_uri()
            with psycopg.connect(admin, connect_timeout=5, autocommit=True) as c:
                # Demo data only. With fsync on, recovery after a hard stop gets stuck on its own log file on Windows.
                c.execute("alter system set fsync = off")
            break
        except Exception:
            if attempt == 4:
                raise
            time.sleep(3)
    env = settings(admin)
    org = prepare(admin, env)
    save(env | {"ORG_ID": org})
    print(f"Local stand-in ready on http://127.0.0.1:{PORT}. This is not Supabase.\nSign in as {OPERATOR[0]}; the password is in this script.", flush=True)
    uvicorn.run(build(Stand(admin, env, org)), host="127.0.0.1", port=PORT, log_level="warning")


if __name__ == "__main__":
    main()
