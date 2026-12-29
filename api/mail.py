"""Mail Guard: watches one mailbox, scores new mail and moves dangerous mail away (docs/MAIL-GUARD.md).

Four parts: reading a mail, the mailbox (Gmail or a practice inbox in memory), the test mails, and the guard itself.
No link is ever opened or looked up (FR-57), and a mail that could not be checked is never called Safe (BR-18).
"""
import asyncio
import base64
import hashlib
import hmac
import imaplib
import itertools
import json
import logging
import random
import re
import secrets
import ssl
import threading
import time
import uuid
from collections import Counter
from contextlib import suppress
from dataclasses import dataclass, field
from datetime import datetime, timezone
from email import message_from_bytes, policy
from email.header import Header
from email.message import EmailMessage
from email.utils import format_datetime
from html.parser import HTMLParser
from typing import Annotated, NamedTuple

from fastapi import APIRouter, Depends, Request

from api import security
from api.app import (MAX_MESSAGE, ApiError, check_message, check_urls, clean_text, database, need_store, operator_org, parse_json,
                     read_body, require_json, score_and_store)
from api.db import StorageError
from api.scoring import MAX_URLS, ROOT

from common import extract_urls, html_to_text, normalise  # noqa: E402  (ml/ is on the path after api.scoring is imported)
from urlfeat import _psl, is_valid, registered_domain, split_url  # noqa: E402

MAX_MAIL = 1_000_000  # bytes. A larger mail is not checked, and the log says so
MAX_PARTS, MAX_HTML, MAX_HEADER = 200, 200_000, 10_000  # Gmail itself shows only the first 102 KB of a page
PARSE_SECONDS = 10
IMAP_SECONDS = 15
POLL_SECONDS = 2
BIN_SECONDS = 8  # from Spam to the Bin, so there is time to see it and to put it back
EARLIER_SECONDS = 3600  # how far the clocks of this computer and of Gmail may differ
PAUSE_SECONDS = 3  # before the next test mail
READ_SECONDS = 10  # a safe mail that nobody opens holds the next one up no longer than this
MAX_TRIES, RETRY_SECONDS = 5, 5
QUEUE = ROOT / "ml" / "data" / "work" / "test_mails.json"
TEST_SENDER, TEST_DOMAIN = "test@sentinel-guard.invalid", "sentinel-guard.invalid"
ORDER = ("phishing", "safe", "changed", "safe")  # as many good mails as bad ones
PLACES = {"inbox": "the inbox", "spam": "Spam", "bin": "the Bin"}
WARNINGS = {
    "body_changed": "The text was changed after the sender signed it.",
    "signature_failed": "Gmail says the signature is not valid.",
    "sender_failed": "Gmail says the sender does not check out.",
    "link_mismatch": "A link shows one site and opens another."}


# ---------------------------------------------------------------- reading a mail

class Parsed(NamedTuple):
    sender: str
    subject: str
    message_id: str | None
    message: str | None  # None: nothing to score
    urls: list
    incomplete: bool  # something was left out, so the mail can never be Safe
    warnings: list
    unread_parts: bool = False  # pictures or attachments, which nobody looked into


def raw_header(msg, name):
    """The first header with this name, as it was sent. Parsing a huge header takes very long, so it is cut first."""
    return next((str(v)[:MAX_HEADER] for k, v in msg.raw_items() if k.lower() == name), "")


def decoded(msg, name):
    raw = raw_header(msg, name)[:2000]
    try:
        raw = str(policy.default.header_fetch_parse(name, raw))
    except Exception:  # a broken header is shown as it is
        pass
    return " ".join(clean_text(raw).split())[:500]


def text_of(part):
    data = part.get_payload(decode=True) or b""
    try:
        return data.decode(part.get_content_charset() or "utf-8", "replace")
    except (LookupError, ValueError):  # an unknown or unusable character set
        return data.decode("utf-8", "replace")


class Links(HTMLParser):
    """Every link target of a page with the words shown for it."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.found, self.href, self.words = [], None, []

    def flush(self):
        if self.href:
            self.found.append((self.href, "".join(self.words)[:2000]))
        self.href, self.words = None, []

    def handle_starttag(self, tag, attrs):
        values = dict(reversed(attrs))  # of two equal attributes a browser takes the first
        if tag in ("a", "area"):
            self.flush()
            self.href = values.get("href")
        elif tag == "form" and values.get("action"):
            self.found.append((values["action"], ""))

    def handle_endtag(self, tag):
        if tag == "a":
            self.flush()

    def handle_data(self, data):
        if self.href:
            self.words.append(data)

    def close(self):
        super().close()
        self.flush()


def links_in(html):
    parser = Links()
    with suppress(AssertionError, ValueError):  # broken markup: keep what was found so far
        parser.feed(html)
        parser.close()
    parser.flush()
    return parser.found


def web_link(href):
    """The web address a browser would open, or None for mailto:, tel:, #top and the like."""
    href = re.sub(r"[\t\r\n]", "", href).strip("\0 \x01\x02\x03\x04\x05\x06\x07\x08\x0b\x0c\x0e\x0f").replace(" ", "%20")
    if web := re.match(r"(https?):[\\/]*", href, re.I):  # browsers also accept http:/a.com and http:\\a.com
        return f"{web[1].lower()}://{href[web.end():]}"
    if href[:2] in ("//", "\\\\", "/\\", "\\/"):
        return "http://" + href.lstrip("\\/")
    return None if re.match(r"[a-z][a-z0-9+-]*:", href, re.I) or not is_valid(href) else href


def shown_address(words):
    """The address that the words of a link show, if they show one: https://a.com/x, www.a.com or a.com"""
    words = normalise(words)
    if found := extract_urls(words):
        return found[0]
    return words if re.fullmatch(r"[\w-]+(\.[\w-]+)+([/?#:]\S*)?", words) and is_valid(words) and _psl(split_url(words).host).suffix else None


def mismatched(target, words):
    shown = shown_address(words)
    return bool(shown) and registered_domain(shown) != registered_domain(target)


def body_hash(body, method):
    """bh= of RFC 6376, sections 3.4.3 and 3.4.4: SHA-256 of the body in its simple or relaxed form."""
    if method == "relaxed":
        body = b"\r\n".join(re.sub(rb"[ \t]+", b" ", line).rstrip(b" ") for line in body.split(b"\r\n"))
    end = len(body)
    while body.endswith(b"\r\n", 0, end):
        end -= 2
    body = body[:end]
    if body or method == "simple":
        body += b"\r\n"
    return base64.b64encode(hashlib.sha256(body).digest()).decode()


def body_changed(raw, msg):
    """True if there is a signature whose body hash can be compared, and none of them fits this body."""
    body = re.sub(rb"\r?\n", b"\r\n", raw).partition(b"\r\n\r\n")[2]
    results = []
    for name, value in msg.raw_items():
        if name.lower() != "dkim-signature":
            continue
        tags = {k.strip(): "".join(v.split()) for k, _, v in (t.partition("=") for t in str(value)[:MAX_HEADER].split(";"))}
        method = (tags.get("c", "simple/simple").split("/") + ["simple"])[1].lower()
        # l= signs only the start of the body, and sha1 is too old: neither can be compared.
        if tags.get("bh") and "l" not in tags and tags.get("a", "").lower().endswith("sha256") and method in ("simple", "relaxed"):
            results.append(tags["bh"] == body_hash(body, method))
    return bool(results) and not any(results)


def gmail_results(msg):
    """What Gmail wrote about signature and sender. Only the first header counts, because Gmail puts its own on top and
    a stranger can add others below it."""
    value = re.sub(r'"(?:[^"\\]|\\.)*"', " ", raw_header(msg, "authentication-results"))  # the stranger's own words sit in quotes
    while (shorter := re.sub(r"\([^()]*\)", " ", value)) != value:  # and in comments
        value = shorter
    server, *results = value.lower().split(";")
    if server.split()[:1] != ["mx.google.com"]:
        return set()
    return {f"{m[1]}={m[2]}" for r in results if (m := re.match(r"\s*(dkim|dmarc)\s*=\s*(\w+)", r))}


def fit(text):
    """The part that /scan would accept, and whether anything was cut. None if no visible character is left."""
    text = clean_text(text)
    cut, text = len(text) > MAX_MESSAGE, text[:MAX_MESSAGE]
    while text:
        try:
            return check_message(text), cut
        except ApiError:
            text, cut = text[:len(text) // 2], True
    return None, cut


def tidy(text):
    return re.sub(r"\s*\n\s*\n\s*", "\n\n", re.sub(r"[^\S\n]+", " ", text)).strip()


def parse(raw):
    if raw.count(b"\n--") > 5000:  # tens of thousands of parts take Python half a minute to split
        raise ValueError("too many parts")
    msg = message_from_bytes(raw, policy=policy.default)
    subject = decoded(msg, "subject")
    plain, pages, unseen, incomplete, unread_parts = [], [], set(), False, False
    for count, part in enumerate(msg.walk()):
        if count >= MAX_PARTS:
            incomplete = True
            break
        kind = part.get_content_type()
        if part.is_multipart():
            # Gmail shows only the page of such a pair, so harmless words in its plain twin must not decide.
            if kind == "multipart/alternative" and any(p.get_content_type() == "text/html" for p in part.walk()):
                unseen |= {id(p) for p in part.get_payload() if p.get_content_type() == "text/plain"}
        elif kind == "text/html":
            pages.append(text_of(part))
        elif kind == "text/plain" and part.get_content_disposition() != "attachment":
            plain.append((id(part) in unseen, text_of(part)))
        else:
            unread_parts = True
    html = "\n".join(pages)
    incomplete = incomplete or len(html) > MAX_HTML
    html = html[:MAX_HTML]
    page_text = html_to_text(html)
    twins = "\n".join(t for _, t in plain)
    text = "\n".join([*(t for twin, t in plain if not twin), page_text]) if normalise(page_text) else twins

    odd, others = [], []
    for href, words in links_in(html):
        if target := web_link(href):
            try:
                [target] = check_urls([target])
            except ApiError:  # /scan refuses it but a browser may open it, so the mail cannot be called Safe
                incomplete = True
                continue
            (odd if mismatched(target, words) else others).append(target)
    visible = [u for u in map(clean_text, extract_urls(page_text) + extract_urls(twins)) if len(u) <= 2048 and is_valid(u)]
    urls = list(dict.fromkeys(odd + others + visible))
    incomplete = incomplete or len(urls) > MAX_URLS
    urls = urls[:MAX_URLS]

    message, cut = fit(f"{subject}\n\n{tidy(text)}".strip())
    if message is None and urls:
        message = "\n".join(urls)  # only a picture with a link: the link is still scored
    if unread_parts and not urls and not normalise(text):
        message = None  # all of it is in a picture or an attachment: a verdict on the subject alone would be a guess

    gmail = gmail_results(msg)
    warnings = []
    if "dkim=pass" not in gmail:  # Gmail knows the sender's key, so its "pass" counts more than our own comparison
        if body_changed(raw, msg):
            warnings.append("body_changed")
        if "dkim=fail" in gmail:
            warnings.append("signature_failed")
    if "dmarc=fail" in gmail:
        warnings.append("sender_failed")
    if odd:
        warnings.append("link_mismatch")
    # It goes into a search command later, so only a plain one is used.
    message_id = re.fullmatch(r'\s*(<[!#-\[\]-~]{1,250}>)\s*', raw_header(msg, "message-id"))
    return Parsed(decoded(msg, "from"), subject, message_id and message_id[1], message, urls, incomplete or cut, warnings, unread_parts)


# ---------------------------------------------------------------- the mailbox

class MailboxError(ApiError):
    """The mailbox could not be used. The message is ours: what Gmail answers can hold the address."""

    def __init__(self, message):
        super().__init__(503, "mailbox_unavailable", message)


class SignInRefused(MailboxError):
    pass


class GmailBox:
    """Gmail over IMAP. Not safe for two threads: the guard makes one call at a time."""
    kind = "gmail"

    def __init__(self, address, password):
        self.address, self._password = address, password
        self.conn = self.selected = None
        self.folders, self.since = {}, 0.0

    def connect(self):
        if self.conn:
            return
        unreachable = MailboxError("Gmail could not be reached. Check the internet connection and try again.")
        try:
            # The context is given on purpose: without it imaplib does not check who answers.
            conn = imaplib.IMAP4_SSL("imap.gmail.com", 993, ssl_context=ssl.create_default_context(), timeout=IMAP_SECONDS)
        except (OSError, imaplib.IMAP4.error):
            raise unreachable from None
        try:
            conn.login(self.address, self._password)
        except (OSError, imaplib.IMAP4.abort):
            self._drop(conn)
            raise unreachable from None
        except (imaplib.IMAP4.error, UnicodeError):
            self._drop(conn)
            raise SignInRefused("Gmail refused the sign-in. Turn on 2-Step Verification in the Google account, create an app password at "
                                "myaccount.google.com/apppasswords and use its 16 letters. The normal Google password does not work here.") from None
        self.conn, self.selected = conn, None
        try:
            self.folders = {"inbox": "INBOX"} | self._special_folders()
        except MailboxError:
            self.close()
            raise

    def _special_folders(self):
        """Spam and Bin by their flags, because their names depend on the language of the account."""
        found = {}
        for line in self._do("list"):
            match = re.match(rb'\(([^)]*)\) (?:"[^"]*"|NIL) (.+)', line) if isinstance(line, bytes) else None
            for flag, place in ((rb"\junk", "spam"), (rb"\trash", "bin")):
                if match and flag in match[1].lower().split():
                    found[place] = match[2].decode("ascii", "replace")
        if len(found) < 2:
            raise MailboxError('Gmail does not show Spam and Bin to this program. In Gmail open Settings > Labels and tick "Show in IMAP" for both.')
        return found

    @staticmethod
    def _drop(conn):
        with suppress(Exception):
            conn.shutdown()

    def close(self):
        conn, self.conn = self.conn, None
        if conn:
            with suppress(Exception):
                conn.logout()

    def _do(self, command, *args):
        self.connect()
        try:
            answer, data = getattr(self.conn, command)(*args)
        except (OSError, imaplib.IMAP4.error):
            self._drop(self.conn)
            self.conn = None
            raise MailboxError("The connection to Gmail was lost. Mail Guard connects again by itself.") from None
        if answer != "OK":
            raise MailboxError("Gmail did not accept a step. Mail Guard tries again.")
        return data

    def _select(self, place):
        self.connect()
        if self.selected != place:
            self.selected = None
            self._do("select", self.folders[place])
            self.selected = place

    def _search(self, *rule):
        self._do("noop")  # this is when Gmail tells about new mail
        return sorted({int(n) for line in self._do("uid", "SEARCH", *rule) if line for n in line.split()})

    def _fetch(self, uids, what):
        """{uid: (line, content)}. Gmail may add lines about other mails, so each line must name its mail."""
        found, wanted = {}, set(uids)
        data = self._do("uid", "FETCH", ",".join(map(str, uids)), what) if uids else []
        for i, item in enumerate(data):
            line, content = item if isinstance(item, tuple) else (item or b"", None)
            after = data[i + 1] if content is not None and i + 1 < len(data) and isinstance(data[i + 1], bytes) else b""
            uid = re.search(rb"\bUID (\d+)", line) or re.search(rb"\bUID (\d+)", after)
            if uid and int(uid[1]) in wanted and (content is not None or int(uid[1]) not in found):
                found[int(uid[1])] = (line, content)
        return found

    # shortcut: UIDVALIDITY is not watched, because Gmail does not renumber a mailbox. Check it if another provider is added.
    def newest(self):
        self.connect()
        self.selected, self.since = None, time.time() - EARLIER_SECONDS
        self._select("inbox")
        following = self.conn.response("UIDNEXT")[1][-1]
        return int(following) - 1 if following else max(self._search("ALL"), default=0)

    def new_uids(self, after):
        self._select("inbox")
        return [u for u in self._search("UID", f"{after + 1}:*") if u > after]  # "*" always gives the last mail, also an old one

    def token_of(self, uid):
        self._select("inbox")
        _, content = self._fetch([uid], "(UID BODY.PEEK[HEADER.FIELDS (X-SENTINEL-TEST)])").get(uid, (b"", None))
        return (content or b"").partition(b":")[2].strip().decode("ascii", "replace")

    def read(self, uid):
        """(mail, True), or only a few headers and False if it is too large, or None if it is gone. PEEK keeps it unread.
        Also None for a mail that arrived before the start: Gmail gives it a new number when it leaves the archive or a snooze."""
        self._select("inbox")
        line, _ = self._fetch([uid], "(UID INTERNALDATE RFC822.SIZE)").get(uid, (b"", None))
        size = re.search(rb"RFC822\.SIZE (\d+)", line)
        arrived = imaplib.Internaldate2tuple(line)
        if not size or (arrived and time.mktime(arrived) < self.since):
            return None
        small = int(size[1]) <= MAX_MAIL
        _, content = self._fetch([uid], "(UID BODY.PEEK[])" if small else "(UID BODY.PEEK[HEADER.FIELDS (FROM SUBJECT MESSAGE-ID)])").get(uid, (b"", None))
        return None if content is None else (content, small)

    def append(self, raw):
        """Put a mail into the inbox, unread. Nothing is sent."""
        uid = re.search(rb"APPENDUID \d+ (\d+)", self._do("append", "INBOX", None, None, raw)[-1] or b"")
        return uid and int(uid[1])

    def move(self, uids, source, target):
        """The numbers in the new folder, as far as Gmail tells them."""
        self._select(source)
        self.conn.response("COPYUID")  # forget an old one
        self._do("uid", "MOVE", ",".join(map(str, uids)), self.folders[target])
        copied = self.conn.response("COPYUID")[1][-1]
        numbers = []
        for piece in copied.split()[2].decode().split(",") if copied else []:
            first, _, last = piece.partition(":")
            numbers += range(int(first), int(last or first) + 1)
        return numbers

    def find(self, place, message_id):
        if not message_id:
            return None
        self._select(place)
        return max(self._search("HEADER", "Message-ID", f'"{message_id}"'), default=None)

    def seen(self, uid):
        """Opened by the user? None if it is not in the inbox any more."""
        self._select("inbox")
        found = self._fetch([uid], "(UID FLAGS)").get(uid)
        return found and b"\\seen" in found[0].lower()

    def test_mails(self, place, known=()):
        """{uid: Message-ID} of mails that name the test sender. The caller decides which of them are ours."""
        self._select(place)
        uids = sorted({*self._search("FROM", f'"{TEST_SENDER}"'), *known})
        return {uid: (content or b"").partition(b":")[2].strip().decode("ascii", "replace")
                for uid, (_, content) in self._fetch(uids, "(UID BODY.PEEK[HEADER.FIELDS (MESSAGE-ID)])").items()}

    def erase(self, uids):
        """For good, from the Bin only: in other folders Gmail would keep a copy."""
        self._select("bin")
        numbers = ",".join(map(str, uids))
        self._do("uid", "STORE", numbers, "+FLAGS.SILENT", r"(\Deleted)")
        self._do("uid", "EXPUNGE", numbers)


class PracticeBox:
    """The same mailbox in memory, for a demo without Gmail and for the tests."""
    kind, address = "practice", None

    def __init__(self):
        self.folders = {place: {} for place in PLACES}
        self.opened, self.numbers = set(), itertools.count(1)

    def connect(self):
        pass

    def close(self):
        pass

    @staticmethod
    def _header(raw, name):
        head = message_from_bytes(raw.partition(b"\r\n\r\n")[0] + b"\r\n\r\n", policy=policy.compat32)
        return str(head.get(name, "")).strip()

    def newest(self):
        return max(self.folders["inbox"], default=0)

    def new_uids(self, after):
        return [u for u in self.folders["inbox"] if u > after]

    def token_of(self, uid):
        return self._header(self.folders["inbox"].get(uid, b""), "X-Sentinel-Test")

    def read(self, uid):
        raw = self.folders["inbox"].get(uid)
        if raw is None:
            return None
        return (raw, True) if len(raw) <= MAX_MAIL else (raw.partition(b"\r\n\r\n")[0][:MAX_HEADER] + b"\r\n\r\n", False)

    def append(self, raw):
        uid = next(self.numbers)
        self.folders["inbox"][uid] = raw
        return uid

    def move(self, uids, source, target):
        moved = []
        for uid in uids:
            if uid in self.folders[source]:
                moved.append(next(self.numbers))
                self.folders[target][moved[-1]] = self.folders[source].pop(uid)
        return moved

    def find(self, place, message_id):
        return max((u for u, raw in self.folders[place].items() if message_id and self._header(raw, "Message-ID") == message_id), default=None)

    def seen(self, uid):
        return uid in self.opened if uid in self.folders["inbox"] else None

    def test_mails(self, place, known=()):
        return {u: self._header(raw, "Message-ID") for u, raw in self.folders[place].items() if TEST_SENDER in self._header(raw, "From")}

    def erase(self, uids):
        for uid in uids:
            self.folders["bin"].pop(uid, None)


# ---------------------------------------------------------------- test mails

def message_id_of(mail_id):
    """Made from the id in mail_log, so a test mail is still known after a restart."""
    return f"<{mail_id}@{TEST_DOMAIN}>"


def test_id(message_id):
    found = re.fullmatch(rf"<([0-9a-f-]{{36}})@{re.escape(TEST_DOMAIN)}>", message_id or "")
    return found and found[1]


def build_test_mail(mail_id, token, address, text, link=None):
    """A real message as a mail. With a link: it is added after the body hash was made, as someone on the way would do."""
    words, subject = text.split(), ""
    # The first words are the subject. So the mail has one, and exactly the original words are scored.
    while words and len(subject) + len(words[0]) < 50:
        subject = f"{subject} {words.pop(0)}".strip()
    body = " ".join(words)
    if not body:
        subject, body = "", subject

    def as_mail(content):
        m = EmailMessage(policy=policy.SMTP)
        m["From"], m["To"] = f"Sentinel-Guard test <{TEST_SENDER}>", address or f"practice@{TEST_DOMAIN}"
        m["Date"] = format_datetime(datetime.now(timezone.utc))
        m["Message-ID"], m["X-Sentinel-Test"] = message_id_of(mail_id), token
        m.set_content(content)
        return m.as_bytes()

    raw = as_mail(body)
    signed = body_hash(raw.partition(b"\r\n\r\n")[2], "relaxed")
    if link:
        raw = as_mail(f"{body}\n\n{link}")
    # b= is empty: nobody signed this. Only the body hash is real, and that is what gets compared.
    signature = f"v=1; a=rsa-sha256; c=relaxed/relaxed; d={TEST_DOMAIN}; s=test;\r\n bh={signed}; b="
    # EmailMessage loses spaces when it cuts a long Urdu or Arabic subject, so the older Header class writes it.
    title = Header(subject, "utf-8", header_name="Subject").encode(linesep="\r\n")
    return f"DKIM-Signature: {signature}\r\nSubject: {title}\r\n".encode() + raw


# ---------------------------------------------------------------- the guard

@dataclass
class Mail:
    """One mail that was handled since the start, or is about to be."""
    mail_id: str
    sender: str = ""
    subject: str = ""
    test_kind: str | None = None
    created_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    event_id: str | None = None
    verdict: str | None = None
    place: str = "inbox"
    warnings: list = field(default_factory=list)
    steps: list = field(default_factory=list)
    uid: int | None = None
    message_id: str | None = None
    truth: tuple | None = None  # (is malicious, source) of a test mail
    handled: bool = False
    logged: bool = False
    unsaved: bool = False
    want: str | None = None  # the folder it still has to go to, and when
    due: float = 0.0
    tries: int = 0

    def note(self, step, note, **more):
        self.steps.append({"at": datetime.now(timezone.utc).isoformat(), "step": step, "note": note} | more)

    CHANGING = ("event_id", "verdict", "place", "warnings", "steps")
    COLUMNS = ("mail_id", "sender", "subject", "test_kind", "created_at", *CHANGING)

    def row(self, columns):
        return {k: getattr(self, k) for k in columns}


class Guard:
    """One per app. A background task does the work; the endpoints and the task share one lock."""

    def __init__(self, state, clock=time.monotonic):
        config = state.config
        self.state, self.org, self.clock = state, config.org_id, clock
        self.source = security.hash_ip("mailbox", config.ip_secret)
        self.lock, self.switch = asyncio.Lock(), asyncio.Lock()
        self.wire = threading.Lock()
        self.failures = security.SlidingWindow(5)
        self.task = self.stopping = self.problem = self.waiting = self.read_until = None
        self.protect_all, self.token, self.last, self.next_at = False, "", 0, 0.0
        self.messages, self.links, self.pools, self.order = [], [], {}, itertools.cycle(ORDER)
        self.box = PracticeBox()
        self.mails, self.digests, self.reads = {}, {}, Counter()
        if config.mail_address and config.mail_password:
            self.box = GmailBox(config.mail_address, config.mail_password)
        self.half_set = bool(config.mail_address) != bool(config.mail_password)

    @property
    def running(self):
        return self.task is not None and not self.task.done()

    async def call(self, work, *args):
        """Mailbox calls wait for the network, so they run in a thread, one at a time."""
        def run():
            with self.wire:
                return work(*args)
        return await asyncio.to_thread(run)

    # ---- the log

    async def save(self, mail):
        """If the log cannot be written now, the mail is still handled and the loop saves it later."""
        store = self.state.store
        try:
            if not mail.logged:
                await database(store.add_mail, self.org, mail.row(Mail.COLUMNS))
            if mail.logged or mail.unsaved:  # the first try may have stored an older state
                await database(store.update_mail, self.org, mail.mail_id, mail.row(Mail.CHANGING))
            mail.logged, mail.unsaved = True, False
        except StorageError:
            mail.unsaved = True

    async def show(self):
        if not self.messages:
            self.load()
        problem = self.problem
        if any(m.unsaved for m in self.mails.values()):
            problem = "The log could not be saved. Mail Guard tries again."
        return {"mailbox": self.box.kind, "address": self.box.address, "running": self.running, "protect_all": self.protect_all,
                "problem": problem, "test_mails": len(self.messages), "waiting_for": self.waiting,
                "items": await database(self.state.store.mails, self.org)}

    # ---- switches

    async def sign_in(self, box):
        """Wrong passwords are counted, so nobody can try them here without end."""
        if wait := self.failures.wait("sign-in"):
            raise ApiError(429, "too_many_failed_sign_ins", "Too many failed attempts. Wait and try again.", retry_after=wait)
        try:
            await self.call(box.connect)
        except SignInRefused:
            self.failures.add("sign-in")
            raise

    def not_running(self):
        if self.running:
            raise ApiError(409, "running", "Stop Mail Guard first.")

    async def use(self, box):
        await self.call(self.box.close)
        self.box, self.half_set, self.problem, self.waiting = box, False, None, None
        self.mails, self.digests, self.reads = {}, {}, Counter()

    async def connect(self, address, password):
        async with self.switch, self.lock:
            self.not_running()
            box = GmailBox(address, password)
            await self.sign_in(box)
            await self.call(box.close)
            await self.use(box)

    async def disconnect(self):
        async with self.switch, self.lock:
            self.not_running()
            await self.use(PracticeBox())

    async def start(self, protect_all):
        async with self.switch, self.lock:
            if self.running:
                if protect_all and not self.protect_all:
                    await self.take_new()  # mail from before the switch is not covered
                self.protect_all = protect_all
                return
            if self.half_set:
                raise MailboxError("Set both MAIL_ADDRESS and MAIL_APP_PASSWORD, or connect Gmail on this screen.")
            await self.sign_in(self.box)
            self.last = await self.call(self.box.newest)  # older mail is never touched
            self.load()
            self.pools, self.order = {}, itertools.cycle(ORDER)
            self.token, self.protect_all, self.problem = secrets.token_hex(16), protect_all, None
            self.waiting, self.next_at = None, 0.0
            self.stopping = asyncio.Event()
            self.task = asyncio.create_task(self.run())

    async def stop(self):
        async with self.switch:
            if self.task:
                self.stopping.set()
                await self.task  # it ends after the step it is in, so no mail is left half done
            self.task = self.waiting = self.problem = None
            await self.call(self.box.close)

    # ---- the loop

    async def run(self):
        failures = 0
        while not self.stopping.is_set():
            try:
                async with self.lock:
                    await self.step()
                failures, self.problem = 0, None
                wait = min([POLL_SECONDS, *(m.due - self.clock() for m in self.mails.values() if m.want)])
            except Exception as error:
                failures += 1
                wait = min(60, RETRY_SECONDS * 2 ** min(failures - 1, 5))
                if isinstance(error, MailboxError):
                    self.problem = error.message
                else:  # the guard must not end quietly
                    logging.getLogger("sentinel").error("unexpected %s in the mail guard", type(error).__name__)
                    self.problem = "Something went wrong in Mail Guard. It tries again."
            with suppress(TimeoutError):
                await asyncio.wait_for(self.stopping.wait(), max(0.05, wait))

    async def step(self):
        await self.call(self.box.connect)
        for mail in [m for m in self.mails.values() if m.unsaved]:
            await self.save(mail)
        for mail in [m for m in self.mails.values() if m.want and m.due <= self.clock()]:
            await self.carry_out(mail)
        await self.take_new()
        await self.watch()
        if self.waiting is None and self.clock() >= self.next_at and self.messages:
            await self.send()

    async def take_new(self):
        for uid in (await self.call(self.box.new_uids, self.last))[:5]:  # a few at a time, so the buttons still answer
            await self.take(uid)

    async def take(self, uid):
        """One new mail in the inbox. In test mode only one header of real mail is read, never more."""
        tested = hmac.compare_digest((await self.call(self.box.token_of, uid)).encode(), self.token.encode())
        if not tested and not self.protect_all:
            self.last = uid
            return
        self.reads[uid] += 1
        unreadable = self.reads[uid] > 3  # it broke the connection every time, so go on without it
        found = (b"", False) if unreadable else await self.call(self.box.read, uid)
        self.last = uid
        if found is None:
            return
        raw, complete = found
        parsed = await self.parsed(raw)
        # The same bytes again mean that the user moved it back in Gmail. A copy sent again would have other headers.
        digest = hashlib.sha256(raw).digest()
        mail = self.digests.get(digest) if complete else None
        if not mail and tested:
            mail = self.mails.get(test_id(parsed and parsed.message_id))
            if not mail and not self.protect_all:
                return
        if mail and mail.handled:
            await self.came_back(mail, uid)
            return
        if not mail:
            mail = Mail(str(uuid.uuid4()), message_id=parsed and parsed.message_id)
            if parsed:
                mail.sender, mail.subject = parsed.sender, parsed.subject
            self.mails[mail.mail_id] = mail
        if complete:
            self.digests[digest] = mail
        mail.uid, mail.handled = uid, True
        if not mail.steps:
            mail.note("arrived", "New mail in the inbox.", mailbox=self.box.kind)
        if unreadable or (complete and not parsed):
            await self.fail(mail, "This mail could not be read, so it was not checked. It stays where it is.")
        elif not complete:
            await self.fail(mail, "This mail is larger than 1 MB, so it was not checked. It stays where it is.")
        elif parsed.message is None:
            await self.fail(mail, "This mail has no text and no link to check. Pictures and attachments are not read. It stays where it is.")
        else:
            await self.judge(mail, parsed)

    async def parsed(self, raw):
        """None if the mail is too broken to read. The headers alone are tried too, so the log can name it."""
        for piece in (raw, raw.partition(b"\r\n\r\n")[0][:MAX_HEADER * 5] + b"\r\n\r\n"):
            with suppress(Exception):
                result = await asyncio.wait_for(asyncio.to_thread(parse, piece), PARSE_SECONDS)
                return result if piece is raw else None
        return None

    async def fail(self, mail, note):
        mail.note("failed", note)
        await self.save(mail)

    async def judge(self, mail, parsed):
        mail.warnings = parsed.warnings
        try:
            event = await score_and_store(self.state, self.state.store, self.org, parsed.message, parsed.urls, self.source, parsed.incomplete)
        except Exception:  # whatever went wrong, there is no verdict (BR-18)
            return await self.fail(mail, "The models gave no answer, so this mail was not checked. It stays where it is.")
        mail.event_id, mail.verdict = event["event_id"], event["verdict"]
        mail.note("scored", f"The models say {mail.verdict}. Score {event['composite_score']}.")
        findings = " ".join(WARNINGS[w] for w in mail.warnings) or "No sign of a change on the way."
        if mail.warnings and mail.verdict == "Safe":
            mail.verdict, findings = "Suspicious", findings + " So it is not Safe but Suspicious."
        mail.note("checked", findings + " Pictures and attachments were not checked." * parsed.unread_parts)
        if mail.truth:
            with suppress(StorageError):  # it only feeds the running accuracy
                await database(self.state.store.add_truth, self.org, mail.event_id, *mail.truth)
        if mail.verdict == "Safe":
            mail.note("kept", "It stays in the inbox.")
            return await self.save(mail)
        mail.want = "spam"
        await self.save(mail)  # the verdict is on the screen before the mail moves
        await self.carry_out(mail)

    async def carry_out(self, mail):
        """Move a mail to where it has to go. If that fails the log says so and the loop tries again."""
        target = mail.want
        try:
            moved = await self.call(self.box.move, [mail.uid], mail.place, target)
            uid = moved[0] if moved else await self.call(self.box.find, target, mail.message_id)
            if uid is None and mail.message_id and not await self.look_for(mail):
                raise MailboxError("not moved")
        except MailboxError:
            mail.tries += 1
            mail.due = self.clock() + RETRY_SECONDS
            if mail.tries >= MAX_TRIES:
                mail.want = None
                mail.note("failed", f"It could not be moved to {PLACES[target]}. It is still in {PLACES[mail.place]}. Move it yourself.")
            elif mail.tries == 1:
                mail.note("failed", f"The move to {PLACES[target]} did not work. Mail Guard tries again.")
            return await self.save(mail)
        mail.tries = 0
        if mail.want:  # look_for has cleared it if the user was faster
            mail.place, mail.uid, mail.want = target, uid, None
            if target == "spam" and mail.verdict == "Malicious" and uid:
                mail.note("spam", f"Moved to Spam. In {BIN_SECONDS} seconds it goes to the Bin.")
                mail.want, mail.due = "bin", self.clock() + BIN_SECONDS
            else:
                mail.note(target, "Moved to Spam." if target == "spam" else "Moved to the Bin.")
        await self.save(mail)
        if mail.mail_id == self.waiting:
            self.finish()

    async def look_for(self, mail):
        """The mail is not where it was left, so the user moved it in Gmail. False if it is still there after all."""
        for place in PLACES:
            if uid := await self.call(self.box.find, place, mail.message_id):
                if place == mail.place and uid == mail.uid:
                    return False
                # Another number in the same folder: the user moved it out and in again, or it is another mail with the
                # same Message-ID, which a stranger can copy. Neither may be moved.
                mail.place, mail.uid, mail.want = place, uid, None
                mail.note("restored" if place == "inbox" else place, f"It was moved to {PLACES[place]} in the mailbox.")
                return True
        mail.place, mail.uid, mail.want = "erased", None, None
        mail.note("erased", "It is no longer in the inbox, Spam or the Bin.")
        return True

    async def came_back(self, mail, uid):
        """A mail that was handled before is in the inbox again. It is never handled twice."""
        mail.uid = uid
        if mail.place != "inbox":
            mail.place, mail.want = "inbox", None
            mail.note("restored", "It was moved back to the inbox in the mailbox.")
            await self.save(mail)

    async def watch(self):
        """Has the user opened the test mail that everything waits for?"""
        mail = self.mails.get(self.waiting)
        if not mail or not mail.handled or mail.place != "inbox" or mail.want or not mail.uid:
            return
        seen = await self.call(self.box.seen, mail.uid)
        if seen:
            mail.note("opened", "You opened it in the mailbox.")
        elif seen is None:
            if not await self.look_for(mail):
                return
        else:
            self.read_until = self.read_until or self.clock() + READ_SECONDS
            if self.clock() >= self.read_until:
                self.finish()
            return
        await self.save(mail)
        self.finish()

    # ---- the test sender

    def load(self):
        try:
            data = json.loads(QUEUE.read_text(encoding="utf-8"))
            self.messages = [(str(m["text"]), bool(m["malicious"]), str(m["lang"])) for m in data["messages"]]
            self.links = [str(link) for link in data["links"]]
        except (OSError, ValueError, KeyError, TypeError):  # not made yet: the screen says which tool to run
            self.messages, self.links = [], []

    def draw(self, pool, everything):
        """In random order, and nothing twice before all were used."""
        if not self.pools.get(pool):
            self.pools[pool] = random.sample(everything, len(everything))
        return self.pools[pool].pop() if self.pools[pool] else None

    def finish(self):
        self.waiting, self.next_at = None, self.clock() + PAUSE_SECONDS

    async def send(self, kind=None):
        kind = kind or next(self.order)
        message = self.draw("phishing" if kind == "phishing" else "safe", [m for m in self.messages if m[1] == (kind == "phishing")])
        link = self.draw("links", self.links) if kind == "changed" else None
        if not message or (kind == "changed" and not link):
            raise ApiError(503, "no_test_mails", "There are no test mails of this kind. Run tools/make_test_mails.py first.")
        text, malicious, language = message
        mail = Mail(str(uuid.uuid4()), test_kind=kind, truth=None if kind == "changed" else (malicious, f"mail {language}"))
        raw = build_test_mail(mail.mail_id, self.token, self.box.address, text, link)
        parsed = parse(raw)
        mail.sender, mail.subject, mail.message_id = parsed.sender, parsed.subject, parsed.message_id
        self.mails[mail.mail_id] = mail
        mail.uid = await self.call(self.box.append, raw)
        mail.note("arrived", "The test sender put this mail in the inbox.", mailbox=self.box.kind)
        await self.save(mail)
        self.waiting, self.read_until = mail.mail_id, None

    async def send_now(self, kind):
        async with self.lock:
            self.need_running()
            if not self.messages:
                self.load()
            await self.send(kind)

    # ---- buttons

    def need_running(self):
        if not self.running:
            raise ApiError(409, "not_running", "Start Mail Guard first.")

    async def closed(self, mail_id):
        async with self.lock:
            if not self.waiting or mail_id != self.waiting:
                return
            mail = self.mails[mail_id]
            if mail.place == "inbox":
                mail.note("opened", "You read and closed it on the dashboard.")
                await self.save(mail)
            self.finish()

    async def restore(self, mail_id):
        async with self.lock:
            self.need_running()
            mail = self.mails.get(mail_id) or await self.from_log(mail_id)
            if not mail or mail.place == "erased":
                raise ApiError(404, "not_found", "This mail is not known here, or it was erased.")
            if mail.place == "inbox":
                return
            mail.want = None  # first of all: it must not go to the Bin now
            gone = ApiError(404, "not_found", "This mail was not found in the mailbox. Look for it in Spam and in the Bin.")
            uid = mail.uid or await self.call(self.box.find, mail.place, mail.message_id)
            if not uid:
                raise gone
            try:
                moved = await self.call(self.box.move, [uid], mail.place, "inbox")
                uid = moved[0] if moved else await self.call(self.box.find, "inbox", mail.message_id)
            except MailboxError:
                await self.fail(mail, f"It could not be put back. It is still in {PLACES[mail.place]}.")
                raise
            if not uid:
                raise gone
            mail.place, mail.uid = "inbox", uid
            mail.note("restored", "You put it back in the inbox.")
            await self.save(mail)
            if found := await self.call(self.box.read, uid):  # after a restart its bytes are not known yet
                self.digests[hashlib.sha256(found[0]).digest()] = mail

    async def from_log(self, mail_id):
        """A mail from before a restart. Only test mails can be found again, because their Message-ID is made from the id."""
        row = next((r for r in await database(self.state.store.mails, self.org) if str(r["mail_id"]) == mail_id), None)
        if not row or not row["test_kind"]:
            return None
        mail = Mail(**{k: row[k] for k in Mail.COLUMNS} | {"mail_id": mail_id}, message_id=message_id_of(mail_id), handled=True, logged=True)
        self.mails[mail_id] = mail
        return mail

    async def cleanup(self):
        """Erase the test mails that are in our log. Nothing else is touched."""
        async with self.switch, self.lock:
            rows = {str(r["mail_id"]): r for r in await database(self.state.store.mails, self.org, None, True)}
            if self.box.kind == "practice":  # test mails in Gmail are not in this inbox, so they are not erased by this
                rows = {k: r for k, r in rows.items() if not (r["steps"] and r["steps"][0].get("mailbox") == "gmail")}
            if not self.running:
                await self.sign_in(self.box)
            try:
                binned = []
                for place in ("inbox", "spam"):
                    if ours := await self.ours(place, rows):
                        binned += await self.call(self.box.move, list(ours), place, "bin")
                        await self.log_together(ours.values(), rows, "bin", "bin", "Moved to the Bin to be erased.")
                if ours := await self.ours("bin", rows, binned):
                    await self.call(self.box.erase, list(ours))
                    await self.log_together(ours.values(), rows, "erased", "erased", "Erased by the clean-up.")
                await self.log_together(rows.keys() - set(ours.values()), rows, "erased", "erased", "It is no longer in the inbox, Spam or the Bin.")
            finally:
                if not self.running:
                    await self.call(self.box.close)

    async def ours(self, place, rows, known=()):
        known = [*known, *(m.uid for m in self.mails.values() if m.test_kind and m.place == place and m.uid)]
        found = await self.call(self.box.test_mails, place, known)
        return {uid: test_id(message_id) for uid, message_id in found.items() if test_id(message_id) in rows}

    async def log_together(self, mail_ids, rows, place, step, note):
        changed = [i for i in mail_ids if rows[i]["place"] != "erased"]
        if not changed:
            return
        entry = {"at": datetime.now(timezone.utc).isoformat(), "step": step, "note": note}
        await database(self.state.store.move_mails, self.org, changed, place, entry)
        for mail in (self.mails[i] for i in changed if i in self.mails):
            mail.place, mail.uid, mail.want = place, None, None
            mail.steps.append(entry)
            if place == "erased" and mail.mail_id == self.waiting:
                self.finish()


# ---------------------------------------------------------------- endpoints

router = APIRouter(prefix="/mail")


async def own_guard(request: Request):
    """Only on a computer where it is switched on, and only for the organisation it works for. Others see nothing here."""
    nothing = ApiError(404, "not_found", "There is nothing at this address.")
    if not (guard := getattr(request.app.state, "guard", None)):
        raise nothing
    if await operator_org(request) != guard.org:
        raise nothing
    need_store(request)
    return guard


async def json_body(request: Request):
    body = await read_body(request)
    require_json(request)
    return parse_json(body)


OwnGuard = Annotated[Guard, Depends(own_guard)]  # comes first, so nothing is read before the sign-in is checked
Body = Annotated[dict, Depends(json_body)]


@router.get("")
async def mail_state(guard: OwnGuard):
    return await guard.show()


@router.post("/connect")
async def connect(guard: OwnGuard, data: Body):
    address, password = data.get("address"), data.get("app_password")
    address = address.strip() if isinstance(address, str) else ""
    password = "".join(password.split()) if isinstance(password, str) else ""  # Google shows it in groups of four
    if len(address) > 254 or not re.fullmatch(r"[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+", address) or not re.fullmatch("[A-Za-z]{16}", password):
        raise ApiError(422, "invalid_mailbox", "Enter the Gmail address and the app password of 16 letters. The normal Google password does not work here.")
    await guard.connect(address, password)
    return await guard.show()


@router.post("/disconnect")
async def disconnect(guard: OwnGuard, _: Body):
    await guard.disconnect()
    return await guard.show()


@router.post("/start")
async def start(guard: OwnGuard, data: Body):
    protect_all = data.get("protect_all", False)
    if not isinstance(protect_all, bool):
        raise ApiError(422, "invalid_parameters", "protect_all must be true or false.")
    await guard.start(protect_all)
    return await guard.show()


@router.post("/stop")
async def stop(guard: OwnGuard, _: Body):
    await guard.stop()
    return await guard.show()


@router.post("/next")
async def send_next(guard: OwnGuard, data: Body):
    kind = data.get("kind")
    if kind is not None and kind not in ("phishing", "safe", "changed"):
        raise ApiError(422, "invalid_parameters", "kind must be phishing, safe or changed.")
    await guard.send_now(kind)
    return await guard.show()


@router.post("/closed")
async def closed(guard: OwnGuard, data: Body):
    await guard.closed(data.get("mail_id"))
    return await guard.show()


@router.post("/restore")
async def restore(guard: OwnGuard, data: Body):
    await guard.restore(str(data.get("mail_id")))
    return await guard.show()


@router.post("/cleanup")
async def cleanup(guard: OwnGuard, _: Body):
    await guard.cleanup()
    return await guard.show()
