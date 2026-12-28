"""The queue of the Mail Guard test sender: which messages and links may be in it."""
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).parents[1]))
import make_test_mails as tool  # noqa: E402
from s3_clean_split import digest  # noqa: E402
from urlfeat import canonical, split_url  # noqa: E402


def table():
    rows = [("a message that is long enough to be read as a mail", bad, lang, split) for bad in (0, 1) for lang in ("en", "ur", "ar", "roman_ur")
            for split in ("stream", "test", "train") for _ in range(50)]
    data = pd.DataFrame(rows, columns=["text", "label", "lang", "split"])
    return data.assign(text=data.text + " " + data.index.astype(str) + data.split.radd(" "))


def test_only_stream_messages_of_a_readable_length_are_taken():
    data = table()
    data.loc[data.index % 2 == 0, "text"] = "short"
    data.loc[data.index % 10 == 1, "text"] = "word " * 400
    chosen = tool.choose(data)
    assert len(chosen) == tool.PHISHING + tool.SAFE and sum(m["malicious"] for m in chosen) == tool.PHISHING
    assert all(m["text"].endswith("stream") and len(m["text"]) <= tool.LONGEST for m in chosen)
    assert {m["lang"] for m in chosen if m["malicious"]} == {m["lang"] for m in chosen if not m["malicious"]} == {"en", "ur", "ar", "roman_ur"}


def test_messages_not_fit_for_an_audience_are_left_out():
    data = table()
    data.loc[data.index % 3 == 0, "text"] = "XXX pictures of naked people, a message that is long enough stream"
    assert not any("naked" in m["text"] for m in tool.choose(data))


def test_the_choice_is_random_but_can_be_repeated():
    assert tool.choose(table()) == tool.choose(table()) and tool.choose(table()) != tool.choose(table(), seed=1)


def test_links_from_the_training_data_and_broken_ones_are_left_out():
    known = "http://known.test/a"
    feed = [known, "http://new.test/a", "http://new.test/a", "not a link", "http://other.test/b"]
    assert sorted(tool.fresh(feed, {digest(canonical(split_url(known)))})) == ["http://new.test/a", "http://other.test/b"]
