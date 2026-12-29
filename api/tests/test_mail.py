"""Mail Guard with a practice inbox and a small stand-in for Gmail's IMAP server. A real Gmail account is not covered here."""
import asyncio
import json
import re
import time
import uuid
from datetime import datetime, timezone
from email.message import EmailMessage
from types import SimpleNamespace

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

import api.app as module
from api import mail, security
from api.db import StorageError
from api.mail import GmailBox, Guard, MailboxError, PracticeBox, SignInRefused, body_hash, parse
from api.tests.test_api import ORG, FakeAuth, FakeStore, code, scorer  # noqa: F401  (scorer is a fixture)

PASSWORD, ADDRESS = "abcdefghijklmnop", "owner@gmail.test"
GMAIL_FAIL = "Authentication-Results: mx.google.com;\r\n dkim=fail header.i=@a.test; spf=pass; dmarc=fail (p=NONE) header.from=a.test"


def eml(body, *headers, kind="text/plain; charset=utf-8", subject="Hello", sender="A <a@a.test>"):
    head = [f"From: {sender}", f"Subject: {subject}", f"Content-Type: {kind}", "Message-ID: <1@a.test>", *headers]
    return ("\r\n".join(head) + "\r\n\r\n" + body).encode("utf-8", "surrogateescape")


def page(body, *headers):
    return parse(eml(body, *headers, kind="text/html; charset=utf-8"))


# ---------------------------------------------------------------- reading a mail

def test_body_hash_of_an_empty_body_is_the_published_one():
    assert body_hash(b"", "simple") == "frcCV1k9oG9oKj3dpUqdJg1PxRT2RSN/XKdLCPjaYaY="
    assert body_hash(b"", "relaxed") == "47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU="


def test_body_forms_follow_the_example_of_rfc_6376():
    # Section 3.4.5: body " C <CRLF>D <TAB><TAB> E<CRLF><CRLF><CRLF>"
    body = b" C \r\nD \t E\r\n\r\n\r\n"
    assert body_hash(body, "relaxed") == body_hash(b" C\r\nD E\r\n", "simple")
    assert body_hash(body, "simple") == body_hash(b" C \r\nD \t E\r\n", "simple") != body_hash(body, "relaxed")


def signature(body, method="relaxed/relaxed", extra="", algorithm="rsa-sha256"):
    form = (method.split("/") + ["simple"])[1]
    return f"DKIM-Signature: v=1; a={algorithm}; c={method}; d=a.test;{extra}\r\n bh={body_hash(body.encode(), form)}; b=x"


@pytest.mark.parametrize("method", ["relaxed/relaxed", "simple/simple", "relaxed", "relaxed/simple"])
def test_a_changed_body_is_found_and_an_unchanged_one_is_not(method):
    text = "Please  see the note.\r\nBye\r\n"
    assert parse(eml(text, signature(text, method))).warnings == []
    assert parse(eml(text + "http://a.test/x", signature(text, method))).warnings == ["body_changed"]


def test_signatures_that_cannot_be_compared_say_nothing():
    for header in (signature("old", extra=" l=3;"), signature("old", algorithm="rsa-sha1"), "DKIM-Signature: broken", "DKIM-Signature: bh=; a=rsa-sha256"):
        assert parse(eml("new", header)).warnings == []


def test_one_fitting_signature_is_enough():
    assert parse(eml("new", signature("old"), signature("new"))).warnings == []
    assert parse(eml("new", signature("old"), signature("older"))).warnings == ["body_changed"]


def test_gmails_own_result_is_used():
    assert parse(eml("a", GMAIL_FAIL)).warnings == ["signature_failed", "sender_failed"]
    both = "Authentication-Results: mx.google.com; dkim=fail header.i=@b.test; dkim=pass header.i=@a.test"
    assert parse(eml("new", both, signature("old"))).warnings == []  # Gmail knows the key, so its pass counts more


@pytest.mark.parametrize("first", [
    "Authentication-Results: evil.test; dkim=fail; dmarc=fail", "Authentication-Results: evil.test; dkim=pass",
    'Authentication-Results: mx.google.com; spf=pass smtp.mailfrom="x; dkim=pass"@evil.test',
    "Authentication-Results: mx.google.com; spf=pass (domain of x; dkim=pass) smtp.mailfrom=x"])
def test_forged_results_change_nothing(first):
    below = "Authentication-Results: mx.google.com; dkim=pass; dmarc=pass"  # a stranger's header under the real one
    assert parse(eml("new", first, below, signature("old"))).warnings == ["body_changed"]


@pytest.mark.parametrize("link, warned", [
    ('<a href="http://evil.test/x">https://bank.com/login</a>', True), ('<a href="http://evil.test/x"><b>www.</b>bank.com</a>', True),
    ('<a href="http://evil.test/x">bank.com</a>', True), ('<a href="http://evil.test" href="http://bank.com">bank.com</a>', True),
    ('<a href="http://bank.com.evil.test">bank.com</a>', True), ('<a href="https://login.bank.com/a">www.bank.com</a>', False),
    ('<a href="http://evil.test/x">Click here</a>', False), ('<a href="http://a.test/f">report.pdf</a>', False),
    ('<a href="mailto:help@evil.test">bank.com</a>', False), ('<a href="http://a.test">help@bank.com</a>', False)])
def test_a_link_that_shows_another_site(link, warned):
    assert ("link_mismatch" in page(link).warnings) is warned


def test_every_link_target_is_collected_and_the_odd_one_comes_first():
    found = page('see http://seen.test/a <a href="http://one.test/">one</a> <a href="http://evil.test/">bank.com</a>'
                 '<form action="http://form.test/"></form><a href="tel:123">call</a><a href="#top">up</a><a href="javascript:x()">j</a>')
    assert found.urls[0] == "http://evil.test/" and not found.incomplete
    assert set(found.urls) == {"http://evil.test/", "http://one.test/", "http://form.test/", "http://seen.test/a"}


def test_links_hidden_in_the_html_part_are_found():
    body = ("--b\r\nContent-Type: text/plain\r\n\r\nHarmless text\r\n--b\r\nContent-Type: text/html\r\n\r\n"
            '<p>Harmless <a href="http://evil.test/x">text</a></p>\r\n--b--\r\n')
    found = parse(eml(body, kind='multipart/alternative; boundary="b"'))
    assert found.message == "Hello\n\nHarmless text http://evil.test/x" and found.urls == ["http://evil.test/x"]


@pytest.mark.parametrize("href, opened", [("ht\ntp://evil.test/a", "http://evil.test/a"), ("http:\\\\evil.test", "http://evil.test"),
                                          ("//evil.test/a", "http://evil.test/a"), (" HTTPS:/evil.test", "https://evil.test"), ("mailto:a@b.test", None)])
def test_links_are_read_as_a_browser_reads_them(href, opened):
    assert mail.web_link(href) == opened


def test_what_is_cut_can_never_be_safe():
    assert page("".join(f'<a href="http://s{i}.test/">x</a>' for i in range(21))).incomplete
    assert len(page("".join(f'<a href="http://s{i}.test/">x</a>' for i in range(21))).urls) == 20
    assert page(f'<a href="http://evil.test/{"a" * 3000}">x</a>').incomplete  # /scan refuses it, a browser does not
    assert parse(eml("word " * 20_000)).incomplete and parse(eml("\ufdfa" * 40_000)).incomplete
    assert page("<p>a</p>" * 40_000).incomplete
    assert not page('<p>a</p><a href="http://a.test/">x</a>').incomplete


def test_a_mail_with_only_a_link_is_still_scored_and_an_empty_one_is_not():
    only = parse(eml('<a href="http://evil.test/"><img src="x"></a>', kind="text/html", subject=""))
    assert "http://evil.test/" in only.message
    assert parse(eml("", subject="")).message is None


def test_the_page_that_gmail_shows_is_scored_and_not_its_harmless_plain_twin():
    m = EmailMessage()
    m.set_content("See you at lunch http://twin.test/x")
    m.add_alternative("<p>Your account is locked. Reply with your PIN.</p>", subtype="html")
    found = parse(m.as_bytes())
    assert "PIN" in found.message and "lunch" not in found.message and found.urls == ["http://twin.test/x"] and not found.unread_parts
    m.make_mixed()
    m.attach(EmailMessage())
    m.get_payload()[-1].set_content("and pay here")  # Gmail shows this part too, below the page
    assert "PIN" in parse(m.as_bytes()).message and "pay here" in parse(m.as_bytes()).message
    empty = EmailMessage()
    empty.set_content("Only the plain part has words")
    empty.add_alternative("<img src=cid:1>", subtype="html")
    assert "plain part" in parse(empty.as_bytes()).message


def test_what_is_only_in_an_attachment_gets_no_verdict_and_other_attachments_are_named(state):
    def with_file(text, subject="Invoice"):
        m = EmailMessage()
        m["Subject"], m["From"] = subject, "a@a.test"
        m.set_content(text)
        m.add_attachment(b"%PDF", maintype="application", subtype="pdf", filename="a.pdf")
        return m.as_bytes()

    async def story(desk):
        desk.guard.messages = []
        desk.box.append(with_file(""))
        desk.box.append(with_file("fine words"))
        await desk.step()
        named, alone = desk.rows
        assert alone["verdict"] is None and alone["steps"][-1]["step"] == "failed" and alone["place"] == "inbox"
        assert named["verdict"] == "Safe" and "attachments were not checked" in named["steps"][2]["note"]
    played(state, story, protect_all=True)


def test_urdu_subjects_and_senders_are_decoded():
    subject = "=?utf-8?b?" + __import__("base64").b64encode("آپ کا اکاؤنٹ".encode()).decode() + "?="
    found = parse(eml("a", subject=subject, sender="=?utf-8?q?Ali_Khan?= <ali@a.test>"))
    assert found.subject == "آپ کا اکاؤنٹ" and found.sender == "Ali Khan <ali@a.test>"


HOSTILE = {
    "nothing": b"", "noise": bytes(range(256)) * 500, "no headers": b"\r\n\r\nhello", "bad charset": eml("caf\udce9", kind="text/plain; charset=nonsense"),
    "undefined charset": eml("a", kind="text/plain; charset=undefined"), "bad base64": eml("%%%", "Content-Transfer-Encoding: base64"),
    "huge header": eml("a", "X-Long: " + "a" * 900_000), "huge sender": eml("a", sender=("<" * 5000 + "a@b,") * 100),
    "many headers": eml("a", *["X: 1"] * 50_000), "deep comment": eml("a", "Authentication-Results: mx.google.com; dkim=fail " + "(" * 9000 + ")" * 9000),
    "many parts": eml("--b\r\n\r\na\r\n" * 60_000, kind="multipart/mixed; boundary=b"),
    "no end": eml("--b\r\nContent-Type: text/html\r\n\r\n<a href='http://a.test", kind="multipart/mixed; boundary=b"),
    "nested": b"Content-Type: message/rfc822\r\n\r\n" * 5000 + b"Subject: x\r\n\r\ndeep",
    "comments": eml("<!--" * 50_000, kind="text/html"), "declarations": eml("<![" * 60_000, kind="text/html"), "open tags": eml("<a " * 60_000, kind="text/html"),
    "attributes": eml("<a " + "x=" * 90_000, kind="text/html"), "empty lines": eml("\r\n" * 400_000 + "x", signature("a")),
    "spaces": eml(" " * 900_000 + "x"), "accents": eml("a" + "\u0301" * 400_000)}


@pytest.mark.parametrize("raw", HOSTILE.values(), ids=HOSTILE)
def test_a_hostile_mail_ends_quickly(raw):
    start = time.perf_counter()
    try:
        parse(raw)
    except Exception:
        pass  # the guard turns this into "not checked"
    assert time.perf_counter() - start < mail.PARSE_SECONDS


# ---------------------------------------------------------------- the guard, with the practice inbox

class MailStore(FakeStore):
    def __init__(self):
        super().__init__()
        self.log, self.truth, self.log_down = {}, [], False

    def add_event(self, org, event):
        assert org == ORG
        super().add_event(org, event)

    def _log(self):
        if self.log_down:
            raise StorageError("down")

    def add_mail(self, org, row):
        self._log()
        self.log.setdefault(row["mail_id"], json.loads(json.dumps(row, default=str)) | {"mail_id": row["mail_id"]})

    def update_mail(self, org, mail_id, changes):
        self._log()
        self.log[mail_id] |= json.loads(json.dumps(changes, default=str))

    def move_mails(self, org, ids, place, step):
        for i in ids:
            self.log[i] |= {"place": place, "steps": [*self.log[i]["steps"], step]}

    def mails(self, org, limit=50, tests_only=False):
        rows = [r for r in reversed(self.log.values()) if r["test_kind"] or not tests_only]
        return [json.loads(json.dumps(r)) for r in rows[:limit]]

    def add_truth(self, org, event_id, malicious, source):
        self.truth.append((event_id, malicious, source))


MESSAGES = {"messages": [{"text": f"bad number {i} and some more words so that a body remains", "malicious": True, "lang": "en"} for i in range(3)]
            + [{"text": f"good number {i} and some more words so that a body remains", "malicious": False, "lang": "ur"} for i in range(3)],
            "links": ["http://evil.test/1", "http://evil.test/2"]}


@pytest.fixture
def queue(tmp_path, monkeypatch):
    path = tmp_path / "test_mails.json"
    path.write_text(json.dumps(MESSAGES), encoding="utf-8")
    monkeypatch.setattr(mail, "QUEUE", path)
    return path


@pytest.fixture
def state(scorer, queue):  # noqa: F811
    def text(message):
        return {"score": 0.95 if "bad" in message else 0.4 if "odd" in message else 0.05, "reasons": [], "low_confidence": False}
    scorer.text.score = text
    scorer.url.score = lambda urls: {"score": (0.9 if any("evil" in u for u in urls) else 0.05) if urls else None, "reasons": []}
    return SimpleNamespace(config=module.Config({"IP_HASH_SECRET": "s", "ORG_ID": ORG, "MAIL_GUARD": "on"}), scorer=scorer, store=MailStore(),
                           scans=asyncio.Semaphore(2), slow=set())


class Desk:
    """A guard whose clock and steps the test controls."""

    def __init__(self, state, box=None):
        self.now = 100.0
        self.guard, self.store = Guard(state, clock=lambda: self.now), state.store
        self.guard.box = self.box = box or PracticeBox()

    async def start(self, protect_all=False):
        g = self.guard
        g.load()
        g.last, g.token, g.protect_all = g.box.newest(), "secret-token", protect_all
        g.task = asyncio.create_task(asyncio.sleep(60))  # counts as running; the test makes the steps itself

    async def step(self, seconds=0.0):
        self.now += seconds
        await self.guard.step()

    @property
    def rows(self):
        return self.store.mails(ORG)

    def steps(self, i=0):
        return [s["step"] for s in self.rows[i]["steps"]]


def played(state, story, protect_all=False, box=None):
    async def play():
        desk = Desk(state, box)
        await desk.start(protect_all)
        try:
            await story(desk)
        finally:
            desk.guard.task.cancel()
    asyncio.run(play())


def places(box):
    return {p: len(mails) for p, mails in box.folders.items()}


def test_phishing_goes_to_spam_and_after_eight_seconds_to_the_bin(state):
    async def story(desk):
        await desk.step()  # sends
        assert desk.rows[0]["test_kind"] == "phishing" and desk.guard.waiting == desk.rows[0]["mail_id"] and desk.steps() == ["arrived"]
        await desk.step()  # scores and moves
        assert desk.rows[0]["verdict"] == "Malicious" and desk.rows[0]["place"] == "spam" and places(desk.box) == {"inbox": 0, "spam": 1, "bin": 0}
        assert desk.guard.waiting is None  # in Spam counts as finished
        await desk.step(2)
        assert len(desk.rows) == 1  # the next one waits about 3 seconds
        await desk.step(1)
        assert desk.rows[0]["test_kind"] == "safe" and desk.rows[1]["place"] == "spam"
        await desk.step(5)
        assert desk.rows[1]["place"] == "bin" and places(desk.box)["bin"] == 1
        assert desk.steps(1) == ["arrived", "scored", "checked", "spam", "bin"]
        assert desk.store.truth[0][1:] == (True, "mail en") and desk.store.stored[0]["source_ip_hash"] == security.hash_ip("mailbox", "s")
    played(state, story)


def test_the_order_and_the_changed_mail(state):
    async def story(desk):
        kinds = []
        for _ in range(4):
            await desk.step(5)
            kinds.append(desk.rows[0]["test_kind"])
            await desk.step()
            await desk.guard.closed(desk.guard.waiting)
        assert kinds == ["phishing", "safe", "phishing", "changed"]
        changed, safe = desk.rows[0], desk.rows[2]
        assert changed["warnings"] == ["body_changed"] and changed["verdict"] in ("Suspicious", "Malicious") and changed["place"] != "inbox"
        assert "evil.test" in desk.store.stored[-1]["payload_text"]
        assert safe["verdict"] == "Safe" and safe["warnings"] == [] and desk.steps(2) == ["arrived", "scored", "checked", "kept", "opened"]
        assert [t[1:] for t in desk.store.truth] == [(True, "mail en"), (False, "mail ur"), (True, "mail en")]  # not for "changed"
    played(state, story)


def test_a_warning_lifts_safe_to_suspicious_even_if_the_link_model_sees_nothing(state):
    state.scorer.url.score = lambda urls: {"score": 0.05 if urls else None, "reasons": []}

    async def story(desk):
        await desk.guard.send("changed")
        await desk.step()
        assert desk.store.stored[0]["verdict"] == "Safe" and desk.rows[0]["verdict"] == "Suspicious"
        assert desk.rows[0]["place"] == "spam" and desk.steps() == ["arrived", "scored", "checked", "spam"]
        await desk.step(60)
        assert desk.rows[-1]["place"] == "spam"  # only Malicious goes to the Bin
    played(state, story)


def test_a_safe_mail_nobody_opens_does_not_stop_the_test_mails(state):
    async def story(desk):
        await desk.guard.send("safe")
        await desk.step()
        await desk.step(9)
        assert len(desk.rows) == 1
        await desk.step(2)
        await desk.step(3)
        assert len(desk.rows) == 2 and "opened" not in desk.steps(-1)
    played(state, story)


def test_the_next_mail_comes_sooner_when_a_safe_one_was_opened(state):
    async def story(desk):
        await desk.guard.send("safe")
        await desk.step()
        assert len(desk.rows) == 1
        desk.box.opened.add(desk.guard.mails[desk.guard.waiting].uid)
        await desk.step()
        assert desk.steps()[-1] == "opened" and desk.guard.waiting is None
        await desk.step(3)
        assert len(desk.rows) == 2
    played(state, story)


def test_nothing_is_sent_twice_before_everything_was_used(state):
    async def story(desk):
        for _ in range(3):
            await desk.guard.send("phishing")
        assert len({r["subject"] for r in desk.rows}) == 3
        await desk.guard.send("phishing")
        assert len(desk.rows) == 4
    played(state, story)


def test_put_back_during_the_wait_keeps_the_mail_out_of_the_bin(state):
    async def story(desk):
        await desk.guard.send("phishing")
        await desk.step()
        mail_id = desk.rows[0]["mail_id"]
        await desk.guard.restore(mail_id)
        assert desk.rows[0]["place"] == "inbox" and desk.steps()[-1] == "restored"
        for _ in range(4):
            await desk.step(2.5)
            await desk.guard.closed(desk.guard.waiting)
        mine = next(r for r in desk.rows if r["mail_id"] == mail_id)
        assert mine["place"] == "inbox" and mine["steps"][-1]["step"] == "restored"  # and it was not handled again
    played(state, story)


def test_a_mail_moved_back_in_the_mailbox_itself_is_left_alone(state):
    async def story(desk):
        desk.guard.messages = []
        desk.box.append(eml("this is bad"))
        await desk.step()
        assert desk.rows[0]["place"] == "spam"
        desk.box.move(list(desk.box.folders["spam"]), "spam", "inbox")
        await desk.step(1)
        assert desk.rows[0]["place"] == "inbox" and desk.steps()[-1] == "restored"
        await desk.step(60)
        assert places(desk.box) == {"inbox": 1, "spam": 0, "bin": 0} and len(desk.store.stored) == 1
        desk.box.append(eml("this is bad", "Received: again"))  # the attacker sends it once more: that is a new mail
        await desk.step()
        assert places(desk.box)["spam"] == 1
    played(state, story, protect_all=True)


def test_a_mail_moved_back_just_before_the_bin_stays(state):
    async def story(desk):
        desk.guard.messages = []
        desk.box.append(eml("this is bad"))
        await desk.step()
        desk.box.move(list(desk.box.folders["spam"]), "spam", "inbox")
        await desk.step(8)
        assert desk.rows[0]["place"] == "inbox" and places(desk.box)["bin"] == 0
    played(state, story, protect_all=True)


def test_real_mail_is_not_read_in_test_mode(state):
    async def story(desk):
        desk.guard.messages = []
        desk.box.read = lambda uid: pytest.fail("real mail was read")
        desk.box.append(eml("this is bad"))
        desk.box.append(eml("this is bad", "X-Sentinel-Test: guessed"))
        await desk.step()
        assert desk.rows == [] and places(desk.box)["inbox"] == 2
    played(state, story)


def test_only_mail_from_after_the_switch_is_protected(state):
    async def story(desk):
        g = desk.guard
        g.messages = []
        desk.box.append(eml("this is bad"))
        await g.start(True)
        desk.box.append(eml("this is bad, and new"))
        await desk.step()
        assert places(desk.box) == {"inbox": 1, "spam": 1, "bin": 0} and desk.rows[0]["test_kind"] is None and desk.rows[0]["sender"] == "A <a@a.test>"
    played(state, story)


def test_a_failed_scoring_leaves_the_mail_and_never_says_safe(state):
    def broken(message):
        raise RuntimeError
    state.scorer.text.score = broken

    async def story(desk):
        await desk.guard.send("phishing")
        await desk.step()
        row = desk.rows[0]
        assert row["verdict"] is None and row["place"] == "inbox" and desk.steps() == ["arrived", "failed"] and places(desk.box)["inbox"] == 1
        await desk.step(60)
        assert len(desk.rows) == 1 and desk.store.truth == []  # it still waits for the user
    played(state, story)


def test_a_verdict_that_could_not_be_stored_is_not_used(state):
    state.store.broken = True

    async def story(desk):
        await desk.guard.send("safe")
        await desk.step()
        assert desk.rows[0]["verdict"] is None and desk.steps()[-1] == "failed"
    played(state, story)


def test_cut_and_large_and_broken_mail_is_never_safe_and_the_guard_goes_on(state, monkeypatch):
    normal = mail.parse

    def sometimes(raw):
        if b"breaks" in raw:
            raise RecursionError
        return normal(raw)
    monkeypatch.setattr(mail, "parse", sometimes)

    async def story(desk):
        desk.guard.messages = []
        for raw in (eml("fine " * 20_000), eml("fine", "X-Pad: " + "a" * mail.MAX_MAIL, subject="Large"), eml("breaks"), eml("", subject=""), eml("fine")):
            desk.box.append(raw)
        await desk.step()
        last, empty, broken, large, cut = desk.rows
        assert cut["verdict"] == "Suspicious" and desk.store.stored[0]["urls_truncated"] is True
        assert [r["verdict"] for r in (large, broken, empty)] == [None] * 3 and all(r["steps"][-1]["step"] == "failed" for r in (large, broken, empty))
        assert large["subject"] == "Large" and "1 MB" in large["steps"][-1]["note"] and last["verdict"] == "Safe"
    played(state, story, protect_all=True)


def test_a_failed_move_is_logged_with_the_true_place_and_tried_again(state):
    async def story(desk):
        real = desk.box.move

        def refused(*_):
            raise MailboxError("no")
        desk.box.move = refused
        await desk.guard.send("phishing")
        await desk.step()
        assert desk.rows[0]["place"] == "inbox" and desk.steps()[-1] == "failed" and desk.guard.waiting
        desk.box.move = real
        await desk.step(5)
        assert desk.rows[0]["place"] == "spam" and desk.steps()[-1] == "spam" and desk.guard.waiting is None
    played(state, story)


def test_the_guard_gives_up_after_some_tries_and_says_so(state):
    async def story(desk):
        def refused(*_):
            raise MailboxError("no")
        desk.box.move = refused
        await desk.guard.send("phishing")
        for _ in range(10):
            await desk.step(5)
        assert desk.steps(-1).count("failed") == 2 and "Move it yourself" in desk.rows[-1]["steps"][-1]["note"] and desk.rows[-1]["place"] == "inbox"
    played(state, story)


def test_a_log_that_cannot_be_written_is_saved_later(state):
    async def story(desk):
        await desk.guard.send("phishing")
        desk.store.log_down = True
        await desk.step()
        assert places(desk.box)["spam"] == 1 and desk.rows[0]["place"] == "inbox"
        assert "log could not be saved" in (await desk.guard.show())["problem"]
        desk.store.log_down = False
        await desk.step()
        assert desk.rows[-1]["place"] == "spam" and (await desk.guard.show())["problem"] is None
    played(state, story)


def test_clean_up_erases_only_our_test_mails(state):
    async def story(desk):
        await desk.guard.send("safe")
        await desk.step()
        await desk.guard.send("phishing")
        await desk.step()
        await desk.guard.send("phishing")
        await desk.step(8)
        stranger = eml("x", sender=mail.TEST_SENDER, subject="not ours").replace(b"<1@a.test>", mail.message_id_of(uuid.uuid4()).encode())
        desk.box.append(stranger)
        desk.box.append(eml("real"))
        await desk.guard.cleanup()
        assert places(desk.box) == {"inbox": 2, "spam": 0, "bin": 0} and stranger in desk.box.folders["inbox"].values()
        assert {r["place"] for r in desk.rows} == {"erased"} and all(r["steps"][-1]["step"] == "erased" for r in desk.rows)
        await desk.step(60)
        assert places(desk.box)["inbox"] == 3  # it goes on with the next test mail
    played(state, story)


def test_after_a_restart_test_mails_are_still_known(state):
    box = PracticeBox()

    async def before(desk):
        for _ in range(2):
            await desk.guard.send("phishing")
            await desk.step()

    async def after(desk):
        desk.guard.messages = []
        first, second = (r["mail_id"] for r in desk.rows)
        await desk.guard.restore(first)
        assert next(r for r in desk.rows if r["mail_id"] == first)["place"] == "inbox" and places(box) == {"inbox": 1, "spam": 1, "bin": 0}
        desk.guard.protect_all = True
        await desk.step(60)
        assert places(box)["inbox"] == 1  # put back, so it is not handled again, also not as real mail
        await desk.guard.cleanup()
        assert places(box) == {"inbox": 0, "spam": 0, "bin": 0} and {r["place"] for r in desk.rows} == {"erased"}

    played(state, before, box=box)
    played(state, after, box=box)


def test_clean_up_of_the_practice_inbox_does_not_claim_gmail_mails(state):
    state.store.add_mail(ORG, {"mail_id": str(uuid.uuid4()), "sender": "", "subject": "", "test_kind": "safe", "created_at": datetime.now(timezone.utc),
                               "place": "inbox", "warnings": [], "steps": [{"at": "t", "step": "arrived", "note": "", "mailbox": "gmail"}]})

    async def story(desk):
        await desk.guard.cleanup()
        assert desk.rows[0]["place"] == "inbox"
    played(state, story)


def test_test_mails_say_exactly_the_original_words():
    from common import normalise
    for text in ("short", "آپ کا اکاؤنٹ بند ہو گیا ہے۔ براہ کرم ابھی http://a.test/x پر جائیں اور اپنی معلومات کی تصدیق کریں، شکریہ۔ " * 3,
                 "Dear customer, your account <b>is</b> locked, please sign in at www.a.test/login today. " * 9, "x" * 1500, "Win =?utf-8?q?a?= prize",
                 " ".join("ک" * n + "!!" * (i == 1) for i, n in enumerate((5, 2, 2, 4, 5, 4, 5, 8, 3, 9)))):  # Python's own mail writer loses a space here
        for link in (None, "http://evil.test/a?b=c"):
            raw = mail.build_test_mail(str(uuid.uuid4()), "t" * 32, ADDRESS, text, link)
            found = parse(raw)
            assert normalise(found.message) == normalise(text + (f" {link}" if link else "")) and mail.test_id(found.message_id)
            assert found.sender == f"Sentinel-Guard test <{mail.TEST_SENDER}>" and found.warnings == (["body_changed"] if link else [])
            assert b"\n" not in raw.replace(b"\r\n", b"")


# ---------------------------------------------------------------- Gmail, with a small stand-in for its server

class FakeImap:
    """The parts of imaplib the guard uses, with answers in the form Gmail gives them."""
    down, wrong_password, copyuid, hide_spam = False, False, True, False
    log, server, opened, arrived = [], None, 0, {}

    def __init__(self, host, port, ssl_context, timeout):
        assert host == "imap.gmail.com" and port == 993 and timeout and ssl_context.check_hostname
        if FakeImap.down:
            raise OSError("no network")
        FakeImap.opened += 1
        self.codes, self.folder = {}, None

    def login(self, address, password):
        if FakeImap.wrong_password:
            raise mail.imaplib.IMAP4.error(f"[AUTHENTICATIONFAILED] {address} {password}")

    def shutdown(self):
        pass

    logout = shutdown

    def _alive(self):
        if FakeImap.down:
            raise mail.imaplib.IMAP4.abort("socket error: owner@gmail.test")

    def list(self):
        lines = [rb'(\HasNoChildren) "/" "INBOX"', rb'(\HasChildren \Noselect) "/" "[Gmail]"', rb'(\HasNoChildren \Trash) "/" "[Gmail]/Bin"']
        return "OK", lines + ([] if FakeImap.hide_spam else [rb'(\HasNoChildren \Junk) "/" "[Gmail]/&BiEGRwZF-"'])

    NAMES = {"INBOX": "inbox", '"[Gmail]/Bin"': "bin", '"[Gmail]/&BiEGRwZF-"': "spam"}

    def select(self, name):
        self._alive()
        self.folder = self.NAMES[name]
        self.codes["UIDNEXT"] = str(next(FakeImap.server.numbers) + 1).encode()
        return "OK", [b"1"]

    def noop(self):
        self._alive()
        return "OK", [b""]

    def response(self, name):
        return name, [self.codes.pop(name, None)]

    def append(self, folder, flags, when, raw):
        self._alive()
        assert folder == "INBOX" and flags is None
        return "OK", [b"[APPENDUID 1 %d] (Success)" % FakeImap.server.append(raw)]

    def uid(self, command, *args):
        self._alive()
        box, mails = FakeImap.server, FakeImap.server.folders[self.folder]
        FakeImap.log.append((command, *args))
        if command == "SEARCH":
            if args[0] == "UID":
                found = [u for u in mails if u >= int(args[1].split(":")[0])] or list(mails)[-1:]  # as "n:*" works
            elif args[0] == "FROM":
                found = list(box.test_mails(self.folder))
            else:
                found = [u for u, raw in mails.items() if args[2].strip('"') == box._header(raw, "Message-ID")]
            return "OK", [" ".join(map(str, found)).encode()]
        numbers = [int(n) for n in args[0].split(",")]
        if command == "MOVE":
            moved = box.move(numbers, self.folder, self.NAMES[args[1]])
            if moved and FakeImap.copyuid:
                self.codes["COPYUID"] = f"1 {args[0]} {moved[0]}:{moved[-1]}".encode()
            return "OK", [None]
        if command == "STORE":
            return "OK", [None]
        if command == "EXPUNGE":
            assert self.folder == "bin"
            box.erase(numbers)
            return "OK", [None]
        data = [b"9 (FLAGS (\\Seen))"]  # a line about another mail that nobody asked for
        for i, n in enumerate(n for n in numbers if n in mails):
            raw, what = mails[n], args[1]
            if "SIZE" in what:
                arrived = mail.imaplib.Time2Internaldate(FakeImap.arrived.get(n, time.time())).encode()
                data.append(b"%d (UID %d RFC822.SIZE %d INTERNALDATE %s)" % (i, n, len(raw), arrived))
            elif "FLAGS" in what:
                data.append(b"%d (UID %d FLAGS (%s))" % (i, n, b"\\Seen" if n in box.opened else b""))
            else:
                assert "BODY.PEEK[" in what  # anything else would mark the mail as read
                if fields := re.search(r"FIELDS \((.*?)\)", what):
                    raw = "".join(f"{f}: {box._header(raw, f)}\r\n" for f in fields[1].split() if box._header(raw, f)).encode() + b"\r\n"
                data += [(b"%d (UID %d BODY[] {%d}" % (i, n, len(raw)), raw), b")"]
        return "OK", data


@pytest.fixture
def gmail(monkeypatch):
    for name, value in {"down": False, "wrong_password": False, "copyuid": True, "hide_spam": False, "log": [], "server": PracticeBox(), "opened": 0, "arrived": {}}.items():
        monkeypatch.setattr(FakeImap, name, value)
    monkeypatch.setattr(mail.imaplib, "IMAP4_SSL", FakeImap)
    return GmailBox(ADDRESS, PASSWORD)


def test_spam_and_bin_are_found_by_their_flags(gmail):
    gmail.connect()
    assert gmail.folders == {"inbox": "INBOX", "spam": '"[Gmail]/&BiEGRwZF-"', "bin": '"[Gmail]/Bin"'}


def test_a_hidden_spam_folder_is_explained(gmail):
    FakeImap.hide_spam = True
    with pytest.raises(MailboxError) as error:
        gmail.connect()
    assert "Show in IMAP" in error.value.message and gmail.conn is None


def test_sign_in_problems_are_told_apart_and_show_nothing_private(gmail):
    FakeImap.wrong_password = True
    with pytest.raises(SignInRefused) as error:
        gmail.connect()
    assert "2-Step" in error.value.message and "gmail.test" not in error.value.message and error.value.__suppress_context__
    FakeImap.down = True
    with pytest.raises(MailboxError) as error:
        gmail.connect()
    assert not isinstance(error.value, SignInRefused) and "internet" in error.value.message


def test_old_mail_and_large_mail_in_gmail(gmail):
    FakeImap.server.append(eml("old"))
    last = gmail.newest()
    assert gmail.new_uids(last) == []
    small, large = gmail.append(eml("new", "X-Sentinel-Test: tok")), gmail.append(eml("a" * mail.MAX_MAIL, "X-Private: z", subject="Large"))
    assert gmail.new_uids(last) == [small, large] and gmail.token_of(small) == "tok" and gmail.token_of(large) == ""
    assert gmail.read(small) == (eml("new", "X-Sentinel-Test: tok"), True)
    raw, complete = gmail.read(large)
    assert not complete and b"Large" in raw and len(raw) < 500
    assert gmail.read(9999) is None and gmail.seen(9999) is None and gmail.seen(small) is False
    FakeImap.server.opened.add(small)
    assert gmail.seen(small) is True


def test_an_old_mail_that_comes_back_to_the_inbox_is_not_new_mail(state, gmail):
    async def story(desk):
        desk.guard.messages = []
        old = FakeImap.server.append(eml("this is bad, but years old"))  # out of the archive: an old date with a new number
        FakeImap.arrived[old] = time.time() - 86_400
        FakeImap.server.append(eml("this is bad"))
        await desk.step()
        assert places(FakeImap.server) == {"inbox": 1, "spam": 1, "bin": 0} and len(desk.rows) == 1 and old in FakeImap.server.folders["inbox"]
    played(state, story, protect_all=True, box=gmail)


def test_another_mail_with_the_same_message_id_is_never_moved(state, gmail):
    async def story(desk):
        desk.guard.messages = []
        real = FakeImap.server.append(eml("lunch at noon"))
        desk.guard.last = real  # it was there before the start
        FakeImap.server.append(eml("this is bad", "X-Copy: of its Message-ID"))
        normal = FakeImap.server.move

        def user_was_faster(uids, source, target):
            FakeImap.server.move = normal
            FakeImap.server.folders[source].pop(uids[0])
            return []
        FakeImap.server.move = user_was_faster
        await desk.step()
        for _ in range(4):
            await desk.step(10)
        assert places(FakeImap.server) == {"inbox": 1, "spam": 0, "bin": 0} and real in FakeImap.server.folders["inbox"]
    played(state, story, protect_all=True, box=gmail)


def test_clean_up_does_not_claim_what_it_did_not_find(state):
    async def story(desk):
        await desk.guard.send("safe")
        await desk.guard.send("safe")
        desk.box.folders["inbox"].pop(min(desk.box.folders["inbox"]))  # for example archived in Gmail
        await desk.guard.cleanup()
        assert [r["steps"][-1]["note"] for r in desk.rows] == ["Erased by the clean-up.", "It is no longer in the inbox, Spam or the Bin."]
    played(state, story)


@pytest.mark.parametrize("copyuid", [True, False])
def test_the_whole_way_through_gmail(state, gmail, copyuid):
    FakeImap.copyuid = copyuid
    server = FakeImap.server

    async def story(desk):
        await desk.step()
        await desk.step()
        assert desk.rows[0]["place"] == "spam" and places(server)["spam"] == 1
        await desk.step(8)
        assert desk.rows[1]["place"] == "bin" and places(server)["bin"] == 1
        await desk.guard.restore(desk.rows[1]["mail_id"])
        await desk.step()
        assert desk.rows[1]["place"] == "inbox" and places(server) == {"inbox": 2, "spam": 0, "bin": 0}
        server.append(eml("real"))
        await desk.guard.cleanup()
        assert places(server) == {"inbox": 1, "spam": 0, "bin": 0} and {r["place"] for r in desk.rows} == {"erased"}
        assert (await desk.guard.show())["address"] == ADDRESS
    played(state, story, box=gmail)


def test_a_dropped_connection_is_opened_again(state, gmail):
    async def story(desk):
        await desk.guard.send("phishing")
        FakeImap.down = True
        with pytest.raises(MailboxError):
            await desk.step()
        assert desk.rows[0]["place"] == "inbox"
        FakeImap.down = False
        await desk.step()
        assert desk.rows[0]["place"] == "spam" and FakeImap.opened == 2
    played(state, story, box=gmail)


def test_a_move_that_happened_although_the_answer_was_lost(state, gmail):
    async def story(desk):
        real = FakeImap.server.move

        def moved_then_lost(*args):
            real(*args)
            FakeImap.server.move = real
            raise OSError("reset")
        FakeImap.server.move = moved_then_lost
        await desk.guard.send("phishing")
        await desk.step()
        await desk.step(5)
        assert desk.rows[-1]["place"] == "spam" and places(FakeImap.server)["spam"] == 1
    played(state, story, box=gmail)


# ---------------------------------------------------------------- endpoints

@pytest.fixture
def build(state, monkeypatch):
    """The app with the guard switched on or off and a signed-in operator."""
    opened = []
    monkeypatch.setattr(mail, "POLL_SECONDS", 0.05)
    monkeypatch.setattr(mail, "PAUSE_SECONDS", 0.05)

    def make(**env):
        app = module.app.state
        app.config = module.Config({"IP_HASH_SECRET": "s", "KEY_ENCRYPTION_SECRET": Fernet.generate_key().decode(), "SUPABASE_URL": "http://auth.test",
                                    "SUPABASE_PUBLISHABLE_KEY": "p", "DATABASE_URL_API": "fake", "ORG_ID": ORG, "MAIL_GUARD": "on"} | env)
        app.scorer, app.store, app.operators, app.failure_limit = state.scorer, state.store, {}, security.SlidingWindow(20)
        client = TestClient(module.app, raise_server_exceptions=False)
        client.__enter__()
        opened.append(client)
        app.http = FakeAuth()
        client.headers["Authorization"] = "Bearer token"
        return client
    yield make
    for client in opened:
        client.__exit__(None, None, None)
    module.app.state.config = module.app.state.scorer = module.app.state.store = module.app.state.guard = None


CALLS = [("GET", ""), *(("POST", f"/{name}") for name in ("connect", "disconnect", "start", "stop", "next", "closed", "restore", "cleanup"))]


def test_without_the_switch_there_is_nothing(build):
    client = build(MAIL_GUARD="")
    assert {code(client.request(m, "/mail" + p, json={})) for m, p in CALLS} == {(404, "not_found")}


def test_another_organisation_and_strangers_see_nothing(build):
    client = build(ORG_ID=str(uuid.uuid4()))
    assert {code(client.request(m, "/mail" + p, json={})) for m, p in CALLS} == {(404, "not_found")}
    client.headers.pop("Authorization")
    assert {client.request(m, "/mail" + p, json={}).status_code for m, p in CALLS} == {401}


def until(client, ready):
    for _ in range(200):
        state = client.get("/mail").json()
        if ready(state):
            return state
        time.sleep(0.05)
    pytest.fail(f"never happened: {state}")


def test_a_demo_from_start_to_clean_up(build, monkeypatch):
    monkeypatch.setattr(mail, "BIN_SECONDS", 0.2)
    client = build()
    first = client.get("/mail").json()
    assert first == {"mailbox": "practice", "address": None, "running": False, "protect_all": False, "problem": None, "test_mails": 6,
                     "waiting_for": None, "items": []}
    assert code(client.post("/mail/next", json={"kind": None})) == (409, "not_running")
    assert code(client.post("/mail/restore", json={"mail_id": str(uuid.uuid4())})) == (409, "not_running")
    assert client.post("/mail/start", json={"protect_all": False}).json()["running"] is True
    state = until(client, lambda s: len(s["items"]) == 2 and s["items"][0]["verdict"] and s["items"][1]["place"] == "bin")
    assert state["items"][0]["test_kind"] == "safe" and state["waiting_for"] == state["items"][0]["mail_id"]
    assert client.post("/mail/closed", json={"mail_id": state["waiting_for"]}).status_code == 200
    until(client, lambda s: len(s["items"]) == 3)
    assert client.post("/mail/restore", json={"mail_id": state["items"][1]["mail_id"]}).json()["items"][-1]["place"] == "inbox"
    assert code(client.post("/mail/restore", json={"mail_id": "unknown"})) == (404, "not_found")
    assert client.post("/mail/next", json={"kind": "changed"}).json()["items"][0]["test_kind"] == "changed"
    assert code(client.post("/mail/next", json={"kind": "virus"}))[0] == 422 and code(client.post("/mail/start", json={"protect_all": "yes"}))[0] == 422
    stopped = client.post("/mail/stop", json={}).json()
    assert stopped["running"] is False and stopped["waiting_for"] is None
    assert {i["place"] for i in client.post("/mail/cleanup", json={}).json()["items"]} == {"erased"}


def test_without_test_mails_the_screen_can_say_so(build, queue):
    queue.unlink()
    client = build()
    assert client.post("/mail/start", json={}).json()["test_mails"] == 0
    assert code(client.post("/mail/next", json={"kind": None})) == (503, "no_test_mails")


def test_gmail_can_be_connected_and_forgotten_on_the_screen(build, gmail, caplog):
    security.security_log.propagate = True
    answers = []

    def post(path, body):
        answers.append(client.post(f"/mail/{path}", json=body))
        return answers[-1]

    login = {"address": ADDRESS, "app_password": "abcd efgh ijkl mnop"}
    client = build()
    try:
        with caplog.at_level("DEBUG"):
            FakeImap.down = True
            assert code(post("connect", login)) == (503, "mailbox_unavailable")
            FakeImap.down, FakeImap.wrong_password = False, True
            assert {code(post("connect", login)) for _ in range(5)} == {(503, "mailbox_unavailable")}
            assert code(post("connect", login)) == (429, "too_many_failed_sign_ins") and FakeImap.opened == 5
            assert client.get("/mail").json()["mailbox"] == "practice"
            client.app.state.guard.failures.events.clear()
            FakeImap.wrong_password = False
            state = post("connect", login).json()
            assert (state["mailbox"], state["address"], state["running"]) == ("gmail", ADDRESS, False)
            assert post("start", {}).json()["running"] is True
            assert code(post("connect", login)) == code(post("disconnect", {})) == (409, "running")
            until(client, lambda s: s["items"] and s["items"][0]["verdict"])
            post("stop", {})
            box = client.app.state.guard.box
            assert (post("disconnect", {}).json()["mailbox"], client.app.state.guard.box is box) == ("practice", False)
    finally:
        security.security_log.propagate = False
    everything = "".join(a.text for a in answers) + caplog.text + json.dumps(client.app.state.store.log) + str(client.app.state.store.stored)
    assert "mailbox_unavailable" in caplog.text and "Traceback" not in caplog.text
    for secret in (PASSWORD, login["app_password"], "mnop"):
        assert secret not in everything
    assert ADDRESS not in caplog.text + json.dumps(client.app.state.store.log)


@pytest.mark.parametrize("body", [{}, {"address": ADDRESS}, {"address": ADDRESS, "app_password": "my normal password 1"}, {"address": 5, "app_password": PASSWORD},
                                  {"address": "a@b.test\r\nA1 LOGOUT", "app_password": PASSWORD}, {"address": 'a"@b.test', "app_password": PASSWORD},
                                  {"address": "nobody", "app_password": PASSWORD}, {"address": ADDRESS, "app_password": "abcdefghijklmno\u0131"}])
def test_an_unusable_address_or_password_is_refused_and_not_repeated(build, gmail, body):
    r = build().post("/mail/connect", json=body)
    assert code(r) == (422, "invalid_mailbox") and FakeImap.opened == 0
    assert not any(isinstance(v, str) and v in r.text for v in body.values())


def test_the_environment_gives_the_first_mailbox(build, gmail):
    client = build(MAIL_ADDRESS=ADDRESS, MAIL_APP_PASSWORD="abcd efgh ijkl mnop")
    assert client.get("/mail").json()["mailbox"] == "gmail" and client.app.state.guard.box._password == PASSWORD
    half = build(MAIL_ADDRESS=ADDRESS).post("/mail/start", json={})
    assert code(half) == (503, "mailbox_unavailable") and "MAIL_APP_PASSWORD" in half.text


def test_the_mail_settings_file_never_replaces_a_value_that_is_set(tmp_path, monkeypatch, scorer):  # noqa: F811
    (tmp_path / "chosen").write_text("MAIL_ADDRESS=first@a.test\nORG_ID=o\n", encoding="utf-8")
    (tmp_path / ".env.mail").write_text("MAIL_ADDRESS=second@a.test\nMAIL_APP_PASSWORD=aaaa bbbb cccc dddd\n", encoding="utf-8")
    monkeypatch.setattr(module, "ROOT", tmp_path)
    monkeypatch.setattr(module, "set_up_logging", lambda: None)
    for name in (*module.NEEDED, "MAIL_ADDRESS", "MAIL_APP_PASSWORD", "ORG_ID", "MAIL_GUARD"):
        monkeypatch.setenv(name, "")
        monkeypatch.delenv(name)
    monkeypatch.setenv("SENTINEL_ENV_FILE", "chosen")
    app = module.app.state
    app.config, app.scorer, app.store = None, scorer, None
    with TestClient(module.app):
        config = app.config
    app.config = app.scorer = app.store = None
    assert (config.mail_address, config.mail_password, config.mail_guard) == ("first@a.test", "aaaabbbbccccdddd", False)
