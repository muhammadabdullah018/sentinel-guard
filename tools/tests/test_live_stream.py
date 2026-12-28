import sys
from pathlib import Path

import httpx
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).parents[1]))
import live_stream as l  # noqa: E402


@pytest.fixture(autouse=True)
def saved_list(tmp_path, monkeypatch):
    """ml/data is not in the repository, so the tests bring their own saved list."""
    path = tmp_path / l.SNAPSHOT.name
    path.write_text("http://saved.test/a\nhttp://saved.test/b\n", encoding="utf-8")
    monkeypatch.setattr(l, "SNAPSHOT", path)


MESSAGES = pd.DataFrame({"text": ["hello there", "win cash"], "label": [0, 1], "lang": ["en", "en"]})


def test_links_seen_in_training_are_left_out():
    seen = {l.digest(l.canonical(l.split_url("http://old.test/a")))}
    queue, skipped = l.build_queue(["http://old.test/a", "http://new.test/b", "http://new.test/b", "not a link"], seen, MESSAGES, seed=1)
    assert [m for m, _, origin in queue if origin == "openphish"] == ["http://new.test/b"] and skipped == 3


def test_messages_keep_their_true_label():
    queue, _ = l.build_queue([f"http://n{i}.test" for i in range(5)], set(), MESSAGES, seed=1)
    assert {m: bad for m, bad, origin in queue if origin.startswith("stream")} == {"hello there": False, "win cash": True}


class Net:
    def __init__(self, answer):
        self.answer, self.asked = answer, []

    def get(self, url, **_):
        self.asked.append(url)
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


def test_only_the_list_address_is_contacted():
    net = Net(httpx.Response(200, text="http://a.test\nhttp://b.test"))
    links, source = l.fetch_feed(client=net)
    assert links == ["http://a.test", "http://b.test"] and net.asked == ["https://openphish.com/feed.txt"] and "live" in source


def test_saved_list_is_used_and_named_when_the_feed_fails():
    for broken in (httpx.ConnectError("x"), httpx.Response(403, text="blocked")):
        links, source = l.fetch_feed(client=Net(broken))
        assert links == ["http://saved.test/a", "http://saved.test/b"] and "saved" in source and "2026-12-28" in source


def test_only_the_official_copy_is_followed():
    copy = "https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt"

    class Redirect(Net):
        def get(self, url, **_):
            self.asked.append(url)
            return httpx.Response(200, text="http://a.test") if url == copy else self.answer

    good, bad = Redirect(httpx.Response(302, headers={"location": copy})), Redirect(httpx.Response(302, headers={"location": "https://evil.test/feed"}))
    assert l.fetch_feed(client=good)[0] == ["http://a.test"] and good.asked == [l.FEED, copy]
    assert "saved" in l.fetch_feed(client=bad)[1] and bad.asked == [l.FEED]


def test_the_test_set_is_never_sent_before_the_evaluation(monkeypatch):
    urls = pd.DataFrame({"hash": ["a", "b", "c", "d"], "split": ["train", "val", "test", "temporal"]})
    monkeypatch.setattr(l, "evaluated", lambda: False)
    assert l.off_limits(urls) == {"a", "b", "c", "d"}
    monkeypatch.setattr(l, "evaluated", lambda: True)
    assert l.off_limits(urls) == {"a", "b"}


@pytest.mark.parametrize("address", ["https://api.example.com", "https://api.example.com/", "http://127.0.0.1:8000", "http://localhost:8000", "http://[::1]:8000"])
def test_the_key_may_go_over_https_or_to_this_computer(address):
    assert l.api_address(address) == address


@pytest.mark.parametrize("address", ["http://api.example.com", "http://127.0.0.1.example.com", "http://localhost@example.com", "http://192.168.1.5:8000",
                                     "api.example.com", "https://", "ftp://127.0.0.1"])
def test_the_key_never_goes_over_plain_http_to_another_computer(address, monkeypatch, capsys):
    monkeypatch.setattr(sys, "argv", ["live_stream.py", "--api", address])
    with pytest.raises(SystemExit) as stop:  # before the settings are read or the key is opened
        l.main()
    assert stop.value.code == 2 and "https" in capsys.readouterr().err


def test_it_waits_until_a_sleeping_service_is_really_ready():
    answers = [httpx.ConnectError("asleep"), httpx.Response(200, text="<html>waking up"), httpx.Response(503, json={"status": "not_ready"}),
               httpx.Response(200, json={"status": "ready"})]

    class Waking:
        def get(self, *_, **__):
            answer = answers.pop(0)
            if isinstance(answer, Exception):
                raise answer
            return answer

    l.wait_until_ready(Waking(), pause=0)
    assert not answers
