import numpy as np
import pytest

from s6_url import source_weights
from s7_textcnn import augment
from s8_select import choose, choose_limits, limit_table
from textcnn import LENGTH

SLOW, FAST = 40.0, 5.0


def c(score, ms):
    return {"val_pr_auc": score, "p95_ms": ms}


def test_highest_score_wins_when_the_gap_is_large():
    assert choose({"nb": c(0.80, 1), "a": c(0.90, FAST), "b": c(0.95, SLOW)}, "nb") == "b"


def test_faster_model_wins_inside_the_margin():
    assert choose({"nb": c(0.80, 1), "a": c(0.945, FAST), "b": c(0.95, SLOW)}, "nb") == "a"


def test_baseline_is_used_when_nothing_beats_it():
    assert choose({"nb": c(0.96, 1), "a": c(0.95, FAST)}, "nb") == "nb"


def setting(f1, fpr=0.01, recall=0.95, bare_link=0.85):
    return {"f1_with_padding": f1, "fpr": fpr, "recall": recall, "bare_link": bare_link}


def test_best_f1_wins_only_among_settings_that_meet_every_limit():
    allowed = setting(0.90, fpr=0.02, recall=0.90, bare_link=0.80)
    table = [setting(0.99, fpr=0.0201), setting(0.98, recall=0.8999), setting(0.97, bare_link=0.7999), setting(0.80), allowed]
    assert choose_limits(table) is allowed


def test_nothing_is_selected_when_no_setting_meets_the_rule():
    with pytest.raises(SystemExit):
        choose_limits([setting(0.99, bare_link=0.0)])


def test_limit_table_counts_the_complete_verdict_and_bare_links():
    y = np.array([1, 1, 0, 0])
    scores = np.array([0.9, 0.2, 0.1, 0.1]), [None, 0.9, 1.0, None]
    table = limit_table(y, scores, (np.array([0.1, 0.1]), [1.0, 0.2]), (np.array([0.9, 0.1]), [None, None]))
    row = next(r for r in table if r["w_url"] == 0.2 and r["malicious"] == 0.3)
    # Composites: 0.9, 0.34, 0.28, 0.1 and bare links 0.28, 0.12.
    assert (row["recall"], row["fpr"], row["f1"], row["bare_link"]) == (1.0, 0.0, 1.0, 0.0)
    row = next(r for r in table if r["w_url"] == 0.2 and r["malicious"] == 0.25)
    assert (row["recall"], row["fpr"], row["bare_link"]) == (1.0, 0.5, 0.5)
    # Half of the padded messages are caught, so the average of plain and padded recall is 0.75.
    assert (row["padded_recall"], row["f1_with_padding"]) == (0.5, round(2 * 1.5 / (1.5 + 1 + 2), 4))


def test_padding_mixes_only_safe_text_of_the_same_language_into_a_message():
    rows = [[5, 6], [9] * 4, [8] * 3]
    args = ["pay now", "hello my friend", "salam"], np.array([1, 0, 0]), np.array(["en", "en", "ur"]), {}
    trial = {"padded": [1, 1], "disguised": [0, 0], "extra": False}
    out, owner = augment(rows, *args, trial, np.random.default_rng(0))
    assert [set(r) for r in out] == [{5, 6, 9}, {9}, {8}] and owner.tolist() == [0, 1, 2]
    assert all(len(rows[i]) < len(r) <= LENGTH for i, r in enumerate(out)) and rows[0] == [5, 6]
    assert "5, 6" in str(out[0])  # the message itself is whole
    out, owner = augment(rows, *args, trial | {"padded": [1, 0], "extra": True}, np.random.default_rng(0))
    assert out[:3] == rows and len(out) == 4 and owner.tolist() == [0, 1, 2, 0]


def test_safe_side_weighs_as_much_as_phishing_and_mail_gets_its_share():
    labels = np.array([1, 1, 1, 1, 0, 0, 0, 0])
    sources = np.array(["p", "p", "p", "p", "p", "p", "web", "safe mail"])
    w = source_weights(labels, sources, 0.5)
    assert w.tolist() == [1, 1, 1, 1, 0.5, 0.5, 1, 2]
