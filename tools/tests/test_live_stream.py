import sys
from pathlib import Path

import httpx
import pandas as pd

sys.path.insert(0, str(Path(__file__).parents[1]))
import live_stream as l  # noqa: E402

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
        assert len(links) > 100 and "saved" in source and "2026-12-28" in source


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
