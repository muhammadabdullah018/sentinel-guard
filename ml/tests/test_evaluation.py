import json

import numpy as np
import pytest

import evaluation as e


def test_ece_is_zero_when_scores_match_reality_and_large_when_they_do_not():
    y = np.array([0, 1] * 500)
    assert e.ece(y, np.full(1000, 0.5)) == pytest.approx(0, abs=1e-9)
    assert e.ece(y, np.full(1000, 0.9)) == pytest.approx(0.4)


def test_metrics_from_a_known_confusion_matrix():
    y = np.array([1, 1, 1, 1, 0, 0, 0, 0, 0, 0])
    p = np.array([0.9, 0.8, 0.7, 0.1, 0.9, 0.2, 0.2, 0.2, 0.2, 0.2])
    m = e.metrics(y, p, 0.5, resamples=0)
    assert m["confusion"] == {"tp": 3, "fp": 1, "fn": 1, "tn": 5}
    assert m["precision"] == 0.75 and m["recall"] == 0.75 and m["accuracy"] == 0.8
    assert m["fpr"] == pytest.approx(1 / 6, abs=1e-4) and m["fnr"] == 0.25
    assert m["balanced_accuracy"] == pytest.approx((0.75 + 5 / 6) / 2, abs=1e-4)


def test_a_score_equal_to_the_threshold_is_not_flagged():
    assert e.metrics(np.array([1, 0]), np.array([0.5, 0.1]), 0.5, resamples=0)["confusion"]["tp"] == 0


def test_bootstrap_interval_contains_the_estimate():
    rng = np.random.default_rng(1)
    y = rng.integers(0, 2, 400)
    p = np.clip(y * 0.4 + rng.random(400) * 0.6, 0, 1)
    m = e.metrics(y, p, 0.5, resamples=200)
    low, high = m["ci95"]["recall"]
    assert low <= m["recall"] <= high and low < high


def test_weighted_metrics_equal_scikit_learn_on_the_repeated_rows():
    from sklearn.metrics import average_precision_score, roc_auc_score
    rng = np.random.default_rng(3)
    y, p = rng.integers(0, 2, 300), np.round(rng.random(300), 2)  # two decimals, so there are many ties
    times = rng.integers(0, 4, 300)
    rows = np.repeat(np.arange(300), times)
    fast, slow = e.Curve(y, p, 0.4).values(times), e._point(y[rows], p[rows], 0.4)[1]
    assert fast["pr_auc"] == pytest.approx(average_precision_score(y[rows], p[rows]))
    assert fast["roc_auc"] == pytest.approx(roc_auc_score(y[rows], p[rows]))
    assert fast == pytest.approx(slow)


def test_rows_of_one_group_are_drawn_together():
    y, p = np.tile([0, 1], 50), np.tile([0.1, 0.9, 0.2, 0.3], 25)
    alone = e.metrics(y, p, 0.5, resamples=300)["ci95"]["recall"]
    grouped = e.metrics(y, p, 0.5, resamples=300, groups=np.arange(100) // 20)["ci95"]["recall"]
    assert grouped[1] - grouped[0] < alone[1] - alone[0]  # here every group has the same mix


def test_both_calibrators_improve_a_distorted_score_and_survive_json():
    rng = np.random.default_rng(2)
    truth = rng.random(4000)
    y = (rng.random(4000) < truth).astype(int)
    distorted = truth ** 3
    for fit in (e.fit_platt, e.fit_isotonic):
        c = json.loads(json.dumps(fit(y, distorted)))
        after = e.calibrate(c, distorted)
        assert e.brier(y, after) < e.brier(y, distorted)
        assert ((after >= 0) & (after <= 1)).all()
        assert (np.diff(e.calibrate(c, np.linspace(0, 1, 50))) >= -1e-12).all()


def test_malicious_threshold_is_the_lowest_that_keeps_false_alarms_in_limit():
    y = np.array([0] * 10 + [1] * 10)
    p = np.concatenate([np.arange(10) / 20, np.full(10, 0.9)])
    t = e.malicious_threshold(y, p, max_fpr=0.10)
    assert (p[y == 0] > t).mean() <= 0.10
    assert (p[y == 0] > t - 0.0001).mean() > 0.10


def test_suspicious_threshold_is_the_highest_that_still_flags_95_percent():
    y = np.array([1] * 20 + [0] * 5)
    p = np.concatenate([np.arange(1, 21) / 20, np.zeros(5)])
    t = e.suspicious_threshold(y, p, min_flagged=0.95)
    assert (p[y == 1] >= t).mean() >= 0.95
    assert (p[y == 1] >= t + 0.0001).mean() < 0.95


def test_test_split_cannot_be_opened_twice_for_one_version(tmp_path, monkeypatch):
    monkeypatch.setattr(e, "LOG", tmp_path / "log.jsonl")
    e.unlock_test("v9")
    with pytest.raises(RuntimeError, match="v9"):
        e.unlock_test("v9")
    e.unlock_test("v10")


def test_development_data_never_contains_test_rows():
    import pandas as pd
    d = pd.DataFrame({"split": ["train", "val", "test", "temporal", "stream"]})
    assert set(e.development(d).split) == {"train", "val"}
