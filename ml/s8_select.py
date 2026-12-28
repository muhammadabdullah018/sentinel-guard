"""Select, calibrate and set thresholds, on validation data only (FR-71 to FR-73)."""
import hashlib
import json
import time

import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score
from sklearn.model_selection import KFold

import evaluation as e
from common import SEED, extract_urls, prepare
from evasion import apply
from inference import TEXT_MODELS, TextBranch, UrlBranch, collect_urls, composite, read_json
from s1_manifest import ROOT, sha256

WORK = ROOT / "data" / "work"
TEXT_BASELINE = "naive_bayes"
LINK_WEIGHTS = [round(i / 20, 2) for i in range(1, 11)]  # 0.05 to 0.5
LIMITS = [round(i / 200, 3) for i in range(10, 181)]  # 0.05 to 0.9 in steps of 0.005
MAX_FALSE_ALARMS, MIN_RECALL, MIN_BARE_LINK = 0.02, 0.90, 0.80


def choose(candidates, baseline):
    """FR-72, fixed before any result was seen. Highest PR-AUC wins; within 0.01 the faster one
    wins; the winner must beat the baseline, otherwise the baseline is used."""
    rivals = {k: v for k, v in candidates.items() if k != baseline}
    if not rivals:
        return baseline
    top = max(v["val_pr_auc"] for v in rivals.values())
    close = {k: v for k, v in rivals.items() if top - v["val_pr_auc"] < 0.01}
    winner = min(close, key=lambda k: close[k]["p95_ms"])
    return winner if rivals[winner]["val_pr_auc"] > candidates[baseline]["val_pr_auc"] else baseline


def bare_link_scores(links, text, url):
    """Both scores of messages that are only a link. They share a few prepared texts, so each is scored once."""
    ready = [prepare(u) for u in links]
    known = sorted(set(ready))
    scores = dict(zip(known, np.round(text.scores(known), 4)))
    return np.array([scores[t] for t in ready]), url.highest([collect_urls(u)[0] for u in links])


def limit_table(y, scores, bare, padded):
    """Validation results of every link weight and Malicious limit. scores, bare and padded are (text, url) pairs;
    padded holds the malicious messages again, hidden in harmless text (the worst trick of v1)."""
    table = []
    for w in LINK_WEIGHTS:
        final, link, hidden = (composite(*pair, round(1 - w, 2), w) for pair in (scores, bare, padded))
        for limit in LIMITS:
            flagged = final > limit
            tp, fp, bad = int((flagged & (y == 1)).sum()), int((flagged & (y == 0)).sum()), int((y == 1).sum())
            both = (tp + int((hidden > limit).sum())) / 2  # plain and padded messages count the same
            table.append({"w_url": w, "malicious": limit, "accuracy": round(float((flagged == y).mean()), 4),
                          "precision": round(tp / max(tp + fp, 1), 4), "recall": round(float(tp / (y == 1).sum()), 4),
                          "f1": round(2 * tp / (tp + fp + bad), 4), "f1_with_padding": round(2 * both / (both + fp + bad), 4),
                          "padded_recall": round(float((hidden > limit).mean()), 4),
                          "fpr": round(float(fp / (y == 0).sum()), 4), "bare_link": round(float((link > limit).mean()), 4)})
    return table


def choose_limits(table):
    """v2 rule: among settings with at most 2% false alarms, at least 90% recall, and at least 80% of bare
    phishing links called Malicious, the best F1 wins, with plain and padded malicious messages counted equally.
    A tie goes to fewer false alarms, then to more bare links."""
    allowed = [r for r in table if r["fpr"] <= MAX_FALSE_ALARMS and r["recall"] >= MIN_RECALL and r["bare_link"] >= MIN_BARE_LINK]
    if not allowed:
        raise SystemExit("No link weight and limit meets the rule. Nothing was selected.")
    return max(allowed, key=lambda r: (r["f1_with_padding"], -r["fpr"], r["bare_link"]))


def fit_calibrator(y, p):
    """Platt or isotonic, whichever has the lower Brier score. Isotonic would always win on the
    rows it was fitted on, so the two are compared by 5-fold cross-validation."""
    scores = {}
    for name, fit in (("platt", e.fit_platt), ("isotonic", e.fit_isotonic)):
        held_out = np.zeros(len(p))
        for fit_rows, check_rows in KFold(5, shuffle=True, random_state=SEED).split(p):
            held_out[check_rows] = e.calibrate(fit(y[fit_rows], p[fit_rows]), p[check_rows])
        scores[name] = {"brier": round(e.brier(y, held_out), 5), "ece": round(e.ece(y, held_out), 4),
                        "reliability": e.reliability(y, held_out)}
    winner = min(scores, key=lambda k: scores[k]["brier"])
    calibrator = (e.fit_platt if winner == "platt" else e.fit_isotonic)(y, p)
    before = {"brier": round(e.brier(y, p), 5), "ece": round(e.ece(y, p), 4), "reliability": e.reliability(y, p)}
    return calibrator, {"chosen": winner, "before": before} | scores


MODEL_FILES = {"tfidf_lr": ["text.joblib"], "naive_bayes": ["text.joblib"], "textcnn": ["textcnn.pt", "textcnn.json"]}


def model_files(kind):
    return [WORK / kind / f for f in MODEL_FILES[kind]] + [WORK / "xgboost" / "url.json", WORK / "langid.joblib"]


def fingerprint(selection):
    """Changes when any released file, calibrator, limit or threshold changes."""
    text = json.dumps(selection, sort_keys=True) + "".join(sha256(f) for f in model_files(selection["text"]["kind"]))
    return hashlib.sha256(text.encode()).hexdigest()


def p95_ms(call, items, passes=5):
    """95th percentile time of one call, as the median of several passes. Run it on a quiet machine:
    when two models tie, this number decides (FR-72)."""
    results = []
    for _ in range(passes):
        times = []
        for item in items:
            start = time.perf_counter()
            call(item)
            times.append((time.perf_counter() - start) * 1000)
        results.append(np.percentile(times, 95))
    return round(float(np.median(results)), 2)


def main():
    d = e.development(pd.read_parquet(ROOT / "data" / "clean" / "text.parquet"))
    val = d[d.split == "val"].reset_index(drop=True)
    y = val.label.to_numpy()
    sample = val.text.sample(200, random_state=SEED).tolist()
    candidates = {}
    for kind, loader in TEXT_MODELS.items():
        scores = WORK / kind / "val.npy"
        if scores.exists():
            if scores.stat().st_mtime < (ROOT / "data" / "clean" / "text.parquet").stat().st_mtime:
                raise SystemExit(f"{kind} was trained before the data was last rebuilt. Train it again.")
            model = loader(WORK / kind)
            candidates[kind] = {
                "val_pr_auc": round(float(average_precision_score(y, np.load(WORK / kind / "val.npy"))), 4),
                "p95_ms": p95_ms(lambda t: model.probabilities([t]), sample)}
    kind = choose(candidates, TEXT_BASELINE)
    calibrator, text_calibration = fit_calibrator(y, np.load(WORK / kind / "val.npy"))
    text_config = {"kind": kind, "calibrator": calibrator, "oov_limit": 1.0, "min_known_words": 3}
    text = TextBranch(WORK / kind, text_config)
    unknown = np.array([text.known(t)[0] for t in val.text])
    text_config["oov_limit"] = round(float(np.quantile(unknown, 0.99)), 4)

    u = e.development(pd.read_parquet(ROOT / "data" / "clean" / "urls.parquet"))
    uv = u[u.split == "val"]
    url_report = read_json(ROOT / "reports" / "url.json")
    url_p = np.load(WORK / "xgboost" / "val.npy")
    url_calibrator, url_calibration = fit_calibrator(uv.label.to_numpy(), url_p)
    url_config = {"kind": "xgboost", "calibrator": url_calibrator, "features": url_report["features"],
                  "keywords": url_report["keywords"]}
    url = UrlBranch(WORK / "xgboost", url_config)
    url_candidates = {"xgboost": {"val_pr_auc": url_report["val_pr_auc"],
                                  "p95_ms": p95_ms(lambda x: url.score([x]), uv.url.sample(200, random_state=SEED))},
                      "logistic_regression": {"val_pr_auc": url_report["baseline"]["val_pr_auc"], "p95_ms": None}}
    if url_candidates["xgboost"]["val_pr_auc"] <= url_candidates["logistic_regression"]["val_pr_auc"]:
        raise SystemExit("XGBoost did not beat its baseline. FR-72 says the baseline must be used instead.")

    text_scores = np.round(text.scores(val.text), 4)
    url_scores = url.highest([collect_urls(t)[0] for t in val.text])
    hidden = [apply("padding", t) for t in val.text[y == 1]]
    padded = np.round(text.scores(hidden), 4), url.highest([collect_urls(t)[0] for t in hidden])
    table = limit_table(y, (text_scores, url_scores), bare_link_scores(uv.url[uv.label == 1], text, url), padded)
    chosen = choose_limits(table)
    w_url, w_nlp, malicious = chosen["w_url"], round(1 - chosen["w_url"], 2), chosen["malicious"]
    final = composite(text_scores, url_scores, w_nlp, w_url)
    suspicious = e.suspicious_threshold(y, final)
    adjusted = suspicious >= malicious
    if adjusted:
        suspicious = round(malicious - 0.0001, 4)
    selection = {
        "text": text_config, "url": url_config, "langid": {"limit": read_json(ROOT / "reports" / "langid.json")["limit"]},
        "thresholds": {"malicious": malicious, "suspicious": suspicious, "suspicious_moved_below_malicious": adjusted,
                       "w_nlp": w_nlp, "w_url": w_url},
    }
    report = {
        "text_candidates": candidates, "text_selected": kind, "url_candidates": url_candidates, "url_selected": "xgboost",
        "text_calibration": text_calibration, "url_calibration": url_calibration,
        "thresholds": selection["thresholds"], "limit_rule": " ".join(choose_limits.__doc__.split()), "limit_chosen": chosen, "oov_limit": text_config["oov_limit"],
        "language_limit": selection["langid"]["limit"],
        "messages_with_links": int(sum(bool(extract_urls(t)) for t in val.text)),
        "validation_composite": e.metrics(y, final, malicious, resamples=0),
        "validation_by_language": {g: e.metrics(y[i], final[i], malicious, resamples=0)
                                   for g, i in ((g, (val.lang == g).to_numpy()) for g in sorted(val.lang.unique()))},
    }
    (WORK / "selection.json").write_text(json.dumps(selection), encoding="utf-8")
    (ROOT / "reports" / "selection.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    # Every setting that was compared, for the report. Kept out of selection.json because it is long.
    pd.DataFrame(table).to_csv(ROOT / "reports" / "limit_table.csv", index=False)
    pd.DataFrame({"hash": val.hash, "label": y, "text": text_scores, "url": url_scores, "composite": final,
                  "unknown": unknown}).to_parquet(WORK / "val_scores.parquet")
    e.log(selected=kind, candidates=candidates, thresholds=selection["thresholds"])
    print(json.dumps({k: v for k, v in report.items() if "calibration" not in k}, indent=1))


if __name__ == "__main__":
    main()
