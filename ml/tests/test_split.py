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
