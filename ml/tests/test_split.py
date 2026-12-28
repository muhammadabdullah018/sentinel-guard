import pandas as pd
import pytest

import s3_clean_split as s


def frame(n=2000):
    return pd.DataFrame({
        "text": [f"message {i}" for i in range(n)], "label": [i % 4 == 0 for i in range(n)],
        "hash": [f"h{i}" for i in range(n)], "group": [f"g{i // 2}" for i in range(n)],
        "stratum": [str((i // 2) % 2) for i in range(n)],
    })


def test_split_sizes_are_close_and_groups_stay_together():
    d = frame()
    d["split"] = s.assign_splits(d, stream=0.0)
    share = d.split.value_counts(normalize=True)
    assert abs(share["train"] - 0.70) < 0.01 and abs(share["val"] - 0.15) < 0.01 and abs(share["test"] - 0.15) < 0.01
    assert (d.groupby("group").split.nunique() == 1).all()


def test_split_is_repeatable():
    assert list(s.assign_splits(frame())) == list(s.assign_splits(frame()))


def test_check_fails_when_a_group_is_in_two_splits():
    d = frame(4)
    d["split"] = ["train", "test", "val", "val"]
    with pytest.raises(ValueError, match="group"):
        s.check_no_leak(d, ["hash", "group"])


def test_messages_with_the_same_masked_text_share_a_group():
    groups = s.link_groups(["a", "b", "c"], ["win <NUM>", "win <NUM>", "hello"])
    assert groups[0] == groups[1] != groups[2]


def test_links_are_transitive():
    groups = s.link_groups(["a", "a", "b", "b", "c"], ["1", "2", "2", "3", "3"])
    assert len(set(groups)) == 1


def test_repetitive_translation_is_rejected():
    assert s.is_degenerate("ha " * 15)
    assert not s.is_degenerate("please call me when you get home tonight ok")
    assert not s.is_degenerate("ok ok")


def test_spaced_urls_of_old_corpora_are_joined():
    assert s.join_spaced_urls("see http : / / www . enron . com / a now") == "see http://www.enron.com/a now"


def test_big_groups_do_not_push_splits_off_target():
    sizes = [400, 250, 150, 90, 60] + [1] * 3000
    d = pd.DataFrame({"group": [f"g{i}" for i, n in enumerate(sizes) for _ in range(n)], "stratum": "x"})
    share = s.assign_splits(d, stream=0.0).value_counts(normalize=True)
    assert abs(share["train"] - 0.70) < 0.01 and abs(share["val"] - 0.15) < 0.01 and abs(share["test"] - 0.15) < 0.01


def test_spaced_url_stops_before_the_next_sentence():
    assert s.join_spaced_urls("see http : / / www . enron . com . please call") == "see http://www.enron.com . please call"
    assert s.join_spaced_urls("at http : / / a . co . uk / b / c . html now") == "at http://a.co.uk/b/c.html now"


def test_messages_with_the_same_opening_share_a_key():
    opening = " ".join(f"word{i}" for i in range(30))
    assert s.opening_key(opening + " ends here", 0) == s.opening_key(opening + " or there", 1)
    assert s.opening_key("short text", 0) != s.opening_key("short text", 1)


@pytest.fixture
def small_files(tmp_path, monkeypatch):
    monkeypatch.setattr(s, "raw", lambda name: tmp_path / name)
    return tmp_path


def test_url_labels_are_inverted_and_held_out_links_removed(small_files, monkeypatch):
    phishing, homes = [f"http://bad{i}.test/x" for i in range(40)], [f"https://www.good{i}.test" for i in range(40)]
    pd.DataFrame({"phiusiil_url": phishing + homes + ["http://both.test/a", "http://both.test/a"],
                  "label_int": [0] * 40 + [1] * 40 + [0, 1]}).to_parquet(small_files / "phiusiil_mirror.parquet")
    (small_files / "openphish_2026-12-28.txt").write_text("http://new.test/a\nhttp://bad3.test/other")
    monkeypatch.setattr(s, "common_crawl_urls", lambda: ["https://news.test/story"])
    text = pd.DataFrame({"text": ["see http://bad1.test/x", "read https://mail.test/page"], "label": [1, 0],
                         "split": ["test", "train"], "source": ["nazario", "enron"]})
    urls = s.build_urls(s.Counts(), text).set_index("url")
    assert urls.label["http://bad2.test/x"] == 1 and urls.label["https://www.good2.test"] == 0
    assert "http://bad1.test/x" not in urls.index  # it is in a test message
    assert "http://both.test/a" not in urls.index  # it has both labels
    assert urls.label["https://mail.test/page"] == 0
    assert set(urls[urls.split == "temporal"].index) == {"http://new.test/a", "http://bad3.test/other"}


def test_raw_refuses_unlisted_and_changed_files(tmp_path, monkeypatch):
    import s1_manifest as m
    monkeypatch.setattr(m, "RAW", tmp_path)
    monkeypatch.setattr(m, "MANIFEST", tmp_path / "manifest.json")
    (tmp_path / "a.csv").write_text("one")
    m.write({"sources": {"x": {"files": [{"name": "a.csv", "sha256": m.sha256(tmp_path / "a.csv")}]}}})
    assert m.raw("a.csv") == tmp_path / "a.csv"
    (tmp_path / "a.csv").write_text("two")
    with pytest.raises(ValueError, match="changed"):
        m.raw("a.csv")
    with pytest.raises(ValueError, match="not in"):
        m.raw("b.csv")


def test_words_that_name_the_corpus_are_removed_but_links_stay():
    assert s.remove_markers("Vince , Enron gas deal http://www.enron.com/x", "enron") == ", gas deal http://www.enron.com/x"
    assert s.remove_markers("URL: http://a.test/1 Date: 2002-09-28 Rain today", "spamassassin") == "http://a.test/1 2002-09-28 Rain today"
    assert s.remove_markers("Hi jose@monkey.org, verify", "nazario") == "Hi @, verify"
    assert s.remove_markers("Vince sent a url: x", "sms") == "Vince sent a url: x"


def test_a_shared_opening_is_kept_only_in_the_most_protected_split():
    opening = " ".join(f"word{i}" for i in range(30))
    d = pd.DataFrame({"opening": [s.opening_key(opening + " a", 0), s.opening_key(opening + " b", 1), s.opening_key("x", 2)],
                      "split": ["train", "test", "train"]})
    assert s.copies_outside_first_split(d, "opening").tolist() == [True, False, False]
