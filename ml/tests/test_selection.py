import pytest

from s8_select import choose

SLOW, FAST = 40.0, 5.0


def c(score, ms):
    return {"val_pr_auc": score, "p95_ms": ms}


def test_highest_score_wins_when_the_gap_is_large():
    assert choose({"nb": c(0.80, 1), "a": c(0.90, FAST), "b": c(0.95, SLOW)}, "nb") == "b"


def test_faster_model_wins_inside_the_margin():
    assert choose({"nb": c(0.80, 1), "a": c(0.945, FAST), "b": c(0.95, SLOW)}, "nb") == "a"


def test_baseline_is_used_when_nothing_beats_it():
    assert choose({"nb": c(0.96, 1), "a": c(0.95, FAST)}, "nb") == "nb"
