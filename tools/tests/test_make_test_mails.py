"""The queue of the Mail Guard test sender: which messages and links may be in it."""
import sys
from pathlib import Path

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).parents[1]))
import make_test_mails as tool  # noqa: E402
from s3_clean_split import digest  # noqa: E402
from urlfeat import canonical, split_url  # noqa: E402


def table():
    rows = [("a message that is long enough to be read as a mail", bad, lang, split) for bad in (0, 1) for lang in ("en", "ur", "ar", "roman_ur")
            for split in ("stream", "test", "train") for _ in range(200)]
    data = pd.DataFrame(rows, columns=["text", "label", "lang", "split"])
    # Every text starts with its own word, because two that begin alike are not both taken. Digits do not count.
    words = ["".join(chr(97 + int(n)) for n in str(i)) for i in data.index]
    return data.assign(text=[f"{w} {t} {s}" for w, t, s in zip(words, data.text, data.split)])


def test_only_stream_messages_of_a_readable_length_are_taken():
    data = table()
    data.loc[data.index % 2 == 0, "text"] = "short"
    data.loc[data.index % 10 == 1, "text"] = "word " * 500
    chosen = tool.choose(data)
    assert len(chosen) == tool.PHISHING + tool.SAFE and sum(m["malicious"] for m in chosen) == tool.PHISHING
    assert all(m["text"].endswith("stream") and len(m["text"]) <= tool.LONGEST for m in chosen)
    assert {m["lang"] for m in chosen if m["malicious"]} == {m["lang"] for m in chosen if not m["malicious"]} == {"en", "ur", "ar", "roman_ur"}


def test_messages_not_fit_for_an_audience_are_left_out():
    data = table()
    data.loc[data.index % 3 == 0, "text"] = data.text.str.split().str[0] + " XXX pictures of naked people, a message that is long enough stream"
    assert not any("naked" in m["text"] for m in tool.choose(data))


def test_the_choice_is_random_but_can_be_repeated():
    assert tool.choose(table()) == tool.choose(table()) and tool.choose(table()) != tool.choose(table(), seed=1)


def test_links_from_the_training_data_and_broken_ones_are_left_out():
    known = "http://known.test/a"
    feed = [known, "http://new.test/a", "http://new.test/a", "not a link", "http://other.test/b"]
    assert sorted(tool.fresh(feed, {digest(canonical(split_url(known)))})) == ["http://new.test/a", "http://other.test/b"]


def test_no_two_mails_begin_alike_and_english_is_real_mail():
    data = table().assign(source="ceas")
    data["text"] = data.text + " and it goes on for some more words, so that it is as long as a mail that somebody wrote to a friend or to a colleague"
    data.loc[data.index % 4 == 0, "text"] = "The same first words every time, and then " + data.text
    data.loc[data.index % 4 == 1, "source"] = "sms"
    chosen = [m["text"] for m in tool.choose(data)]
    assert len({t[:24].lower() for t in chosen}) == len(chosen) > 10
    sms = set(data[(data.source == "sms") & (data.lang == "en")].text)
    assert not sms & set(chosen)


def test_the_panel_list_only_takes_messages_kept_out_of_training():
    rows = pd.DataFrame({"text": tool.PANEL, "hash": [h + "0" * 56 for h in tool.PANEL], "label": 0, "lang": "en", "split": "stream"})
    assert len(tool.picked(rows)) == len(set(tool.PANEL)) == 44
    with pytest.raises(SystemExit):
        tool.picked(rows.assign(split=["train"] + ["stream"] * 43))


def test_panel_links_are_short_and_name_something_people_know():
    links = ["http://paypal.a.test/", "http://paypal.b.test/", "http://paypal.c.test/", "http://dhl.test/?a=1", "http://zq-xk.test/", "http://dhl.test/" + "a" * 60]
    assert tool.readable_links(links) == ["http://paypal.a.test/", "http://paypal.b.test/"]
