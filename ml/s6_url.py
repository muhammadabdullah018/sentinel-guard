"""Train the URL models: logistic regression baseline and XGBoost (SPEC 4.4)."""
import json
import re
import time
from collections import Counter

import numpy as np
import pandas as pd
import xgboost as xgb
from joblib import Parallel, delayed
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score
from sklearn.preprocessing import StandardScaler

from common import SEED
from evaluation import development, log
from s1_manifest import ROOT
from urlfeat import EXTRA_GROUPS, NAMES, SCOPE, features, url_tokens

WORK = ROOT / "data" / "work" / "xgboost"
TRIALS = 30


def learn_keywords(urls, labels, count=40):
    """Words that appear far more often in phishing links. Training rows only."""
    bad, good = Counter(), Counter()
    for url, label in zip(urls, labels):
        (bad if label else good).update({t for t in url_tokens(url) if re.fullmatch(r"[a-z]{4,}", t)})
    n_bad, n_good = labels.sum(), len(labels) - labels.sum()
    strength = {t: np.log((n + 1) / n_bad) - np.log((good[t] + 1) / n_good) for t, n in bad.items() if n >= 100}
    return sorted(strength, key=strength.get, reverse=True)[:count]


def matrix(urls, keywords):
    chunks = np.array_split(np.asarray(urls, dtype=object), 8)
    return np.vstack(Parallel(4)(delayed(_rows)(c, keywords) for c in chunks))


def _rows(urls, keywords):
    return np.array([features(u, keywords) for u in urls], dtype=float)


def by_source(val, p):
    """Share flagged at 0.5: recall for phishing links, false alarms for each safe source."""
    rate = {(label, s): round(float((p > 0.5)[(val.source == s) & (val.label == label)].mean()), 4)
            for label, s in val[["label", "source"]].drop_duplicates().itertuples(index=False)}
    return {"val_recall_at_0.5": {s: v for (label, s), v in rate.items() if label == 1},
            "val_false_positive_rate_at_0.5": {s: v for (label, s), v in rate.items() if label == 0}}


def main():
    start = time.time()
    WORK.mkdir(parents=True, exist_ok=True)
    d = development(pd.read_parquet(ROOT / "data" / "clean" / "urls.parquet"))
    train, val = d[d.split == "train"], d[d.split == "val"].reset_index(drop=True)
    y, yv = train.label.to_numpy(), val.label.to_numpy()
    keywords = learn_keywords(train.url, y)
    x, xv = matrix(train.url, frozenset(keywords)), matrix(val.url, frozenset(keywords))
    balance = float((y == 0).sum() / (y == 1).sum())
    print("features ready", round(time.time() - start), "s", flush=True)

    def boost(columns, **params):
        index = [NAMES.index(c) for c in columns]
        a = xgb.DMatrix(x[:, index], y, feature_names=list(columns))
        b = xgb.DMatrix(xv[:, index], yv, feature_names=list(columns))
        settings = {"objective": "binary:logistic", "eval_metric": "aucpr", "tree_method": "hist", "nthread": 4,
                    "seed": SEED, "scale_pos_weight": balance, "max_depth": 6, "learning_rate": 0.1} | params
        model = xgb.train(settings, a, 1000, [(b, "val")], early_stopping_rounds=50, verbose_eval=False)
        model = model[: model.best_iteration + 1]
        p = model.predict(b)
        return model, p, average_precision_score(yv, p)

    report = {"keywords": keywords}
    log(model="url_majority", params={}, val_pr_auc=round(float(yv.mean()), 4))
    shortcuts = {}
    for name in ("length", "https", "path_length", "subdomains"):
        shortcuts[name] = round(boost([name], max_depth=3)[2], 4)
        log(model="url_one_feature", params={"feature": name}, val_pr_auc=shortcuts[name])
    shortcuts["length + https + path"] = round(boost(["length", "https", "path_length"])[2], 4)
    report["shortcut_check"] = shortcuts
    print("one feature only", shortcuts, flush=True)

    index = [NAMES.index(c) for c in SCOPE]
    scaler = StandardScaler().fit(x[:, index])
    best = None
    for c in (0.01, 0.1, 1, 10):
        model = LogisticRegression(C=c, class_weight="balanced", max_iter=1000).fit(scaler.transform(x[:, index]), y)
        p = model.predict_proba(scaler.transform(xv[:, index]))[:, 1]
        score = average_precision_score(yv, p)
        log(model="url_lr", params={"C": c}, val_pr_auc=round(score, 4))
        if best is None or score > best[0]:
            best = (score, c, model, p)
    baseline = {"features": SCOPE, "mean": scaler.mean_.tolist(), "scale": scaler.scale_.tolist(),
                "coef": best[2].coef_[0].tolist(), "intercept": float(best[2].intercept_[0]), "C": best[1],
                "val_pr_auc": round(best[0], 4)}
    (WORK / "baseline.json").write_text(json.dumps(baseline), encoding="utf-8")
    np.save(WORK / "val_baseline.npy", best[3])
    report["baseline"] = {"C": best[1], "val_pr_auc": round(best[0], 4)}
    print("logistic regression", report["baseline"], flush=True)

    # An extra feature group stays only if validation gets worse without it.
    kept = list(NAMES)
    current = boost(kept)[2]
    groups = {"scope features only": round(boost(SCOPE)[2], 4), "all features": round(current, 4)}
    for group, columns in EXTRA_GROUPS.items():
        smaller = [c for c in kept if c not in columns]
        score = boost(smaller)[2]
        groups[f"without {group}"] = round(score, 4)
        log(model="url_xgb_ablation", params={"without": group}, val_pr_auc=round(score, 4))
        if score >= current:
            kept, current = smaller, score
    report["feature_groups"], report["features"] = groups, kept
    print(groups, kept, flush=True)

    rng = np.random.default_rng(SEED)
    space = {"max_depth": [3, 4, 6, 8], "learning_rate": [0.05, 0.1, 0.2], "subsample": [0.7, 0.9, 1.0],
             "colsample_bytree": [0.7, 1.0], "min_child_weight": [1, 5]}
    best, tried = None, set()
    while len(tried) < TRIALS:
        params = {k: v[int(rng.integers(len(v)))] for k, v in space.items()}
        if tuple(params.values()) in tried:
            continue
        tried.add(tuple(params.values()))
        model, p, score = boost(kept, **params)
        log(model="xgboost", params=params | {"trees": model.num_boosted_rounds()}, val_pr_auc=round(score, 4))
        if best is None or score > best[0]:
            best = (score, params | {"trees": model.num_boosted_rounds()}, model, p)
            print(len(tried), params, round(score, 4), round(time.time() - start), "s", flush=True)
    score, params, model, p = best
    model.save_model(str(WORK / "url.json"))
    np.save(WORK / "val.npy", p)
    push = np.abs(model.predict(xgb.DMatrix(xv[:, [NAMES.index(c) for c in kept]], feature_names=kept),
                                pred_contribs=True)[:, :-1]).mean(0)
    report |= {"params": params, "val_pr_auc": round(score, 4), "seconds": round(time.time() - start),
               "importance": {kept[i]: round(float(push[i]), 4) for i in np.argsort(-push)}} | by_source(val, p)
    (ROOT / "reports" / "url.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
