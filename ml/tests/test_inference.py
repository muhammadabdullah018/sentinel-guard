from pathlib import Path

import pytest

import inference as i


def test_submitted_links_come_first_and_repeats_are_dropped():
    assert i.collect_urls("see http://b.test and http://a.test", ["http://a.test"]) == (["http://a.test", "http://b.test"], False)


def test_text_that_only_looks_like_a_link_is_skipped():
    assert i.collect_urls("go to http:// or http://)/ now") == ([], False)


def test_exactly_twenty_links_are_not_truncated():
    text = " ".join(f"http://s{n}.test" for n in range(20))
    assert i.collect_urls(text)[1] is False
    assert i.collect_urls(text + " http://more.test")[1] is True


def test_composite_uses_the_text_score_alone_without_links():
    assert i.composite([0.8, 0.8], [None, 0.2]).tolist() == [0.8, 0.5]


def test_many_messages_at_once_score_like_one_at_a_time():
    folder = Path(__file__).parents[2] / "models"
    if not (folder / "manifest.json").exists():
        pytest.skip("no released models")
    config = i.read_json(folder / "manifest.json")
    url = i.UrlBranch(folder, config["url"])
    groups = [["http://a.test/login", "https://www.example.com"], [], ["http://10.0.0.1/x"]]
    assert url.highest(groups) == [url.score(g)["score"] for g in groups]
