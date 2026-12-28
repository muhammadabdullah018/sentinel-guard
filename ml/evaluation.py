"""Metrics, calibration, thresholds and the experiment log, shared by the training scripts."""
import json
import time

import numpy as np
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, roc_auc_score

from common import SEED
from s1_manifest import ROOT

LOG = ROOT / "reports" / "experiments.jsonl"


def log(**entry):
    with open(LOG, "a", encoding="utf-8") as f:
        f.write(json.dumps({"time": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "seed": SEED} | entry) + "\n")


def development(data):
    """Everything a model may learn from or be tuned on. The test rows stay out (BR-22)."""
    return data[data.split.isin(["train", "val"])]


def unlock_test(version):
    """Allow one look at the test sets per released version, and write it down."""
    if LOG.exists():
        for line in LOG.read_text(encoding="utf-8").splitlines():
            if json.loads(line).get("test_opened_for") == version:
                raise RuntimeError(f"the test sets were already opened for {version}")
    log(test_opened_for=version)


def brier(y, p):
    return float(np.mean((np.asarray(p) - y) ** 2))


def ece(y, p, bins=10):
    """Expected calibration error: average gap between score and reality over 10 equal bins."""
    index = np.minimum((np.asarray(p) * bins).astype(int), bins - 1)
    return float(sum(abs(y[index == b].mean() - p[index == b].mean()) * (index == b).mean()
                     for b in range(bins) if (index == b).any()))


def reliability(y, p, bins=10):
    index = np.minimum((np.asarray(p) * bins).astype(int), bins - 1)
    return [{"score": round(float(p[index == b].mean()), 4), "actual": round(float(y[index == b].mean()), 4),
             "count": int((index == b).sum())} for b in range(bins) if (index == b).any()]


def _point(y, p, threshold):
    flagged = p > threshold
    tp, fp = int((flagged & (y == 1)).sum()), int((flagged & (y == 0)).sum())
    fn, tn = int((~flagged & (y == 1)).sum()), int((~flagged & (y == 0)).sum())
    both = tp + fn > 0 and fp + tn > 0
    precision, recall = tp / max(tp + fp, 1), tp / max(tp + fn, 1)
    fpr = fp / max(fp + tn, 1)
    values = {"precision": precision, "recall": recall, "f1": 2 * precision * recall / max(precision + recall, 1e-12),
              "fnr": 1 - recall, "accuracy": (tp + tn) / len(y)}
    if both:
        values |= {"fpr": fpr, "balanced_accuracy": (recall + 1 - fpr) / 2,
                   "roc_auc": roc_auc_score(y, p), "pr_auc": average_precision_score(y, p)}
    return {"tp": tp, "fp": fp, "fn": fn, "tn": tn}, values


def metrics(y, p, threshold, resamples=1000):
    """Every NFR-06 metric, with 95% bootstrap intervals. Sets without both classes get fewer metrics."""
    y, p = np.asarray(y), np.asarray(p, dtype=float)
    confusion, values = _point(y, p, threshold)
    out = {"n": len(y), "positives": int(y.sum()), "threshold": threshold, "confusion": confusion,
           "ece": round(ece(y, p), 4), "brier": round(brier(y, p), 4)} | {k: round(float(v), 4) for k, v in values.items()}
    if resamples:
        rng, samples = np.random.default_rng(SEED), []
        for _ in range(resamples):
            i = rng.integers(0, len(y), len(y))
            samples.append(_point(y[i], p[i], threshold)[1])
        out["ci95"] = {k: [round(float(q), 4) for q in np.percentile([s[k] for s in samples if k in s], [2.5, 97.5])]
                       for k in values}
    return out


def _logit(p):
    p = np.clip(np.asarray(p, dtype=float), 1e-6, 1 - 1e-6)
    return np.log(p / (1 - p))


def fit_platt(y, p, weight=None):
    model = LogisticRegression(C=1e6).fit(_logit(p).reshape(-1, 1), y, sample_weight=weight)
    return {"kind": "platt", "a": float(model.coef_[0, 0]), "b": float(model.intercept_[0])}


def fit_isotonic(y, p, weight=None):
    model = IsotonicRegression(y_min=0, y_max=1, out_of_bounds="clip").fit(p, y, sample_weight=weight)
    return {"kind": "isotonic", "x": model.X_thresholds_.tolist(), "y": model.y_thresholds_.tolist()}


def calibrate(calibrator, p):
    if calibrator["kind"] == "platt":
        return 1 / (1 + np.exp(-(calibrator["a"] * _logit(p) + calibrator["b"])))
    return np.interp(p, calibrator["x"], calibrator["y"])


def malicious_threshold(y, p, max_fpr=0.10):
    """Lowest threshold (4 decimals) with at most max_fpr of safe items strictly above it (FR-73)."""
    safe = np.sort(np.round(p[y == 0], 4))[::-1]
    return float(safe[int(np.floor(max_fpr * len(safe)))])


def suspicious_threshold(y, p, min_flagged=0.95):
    """Highest threshold (4 decimals) that still flags min_flagged of malicious items (FR-73)."""
    bad = np.sort(np.round(p[y == 1], 4))[::-1]
    return float(bad[int(np.ceil(min_flagged * len(bad))) - 1])
