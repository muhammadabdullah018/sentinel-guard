"""Open the test sets once for a version and report every metric (FR-74).

Usage: python ml/s9_evaluate.py v1
"""
import json
import sys

import numpy as np
import pandas as pd

import evaluation as e
from common import prepare
from inference import TEXT_MODELS, LanguageDetector, TextBranch, UrlBranch, collect_urls, composite, read_json
from s1_manifest import ROOT, raw
from s4_langid import LANGUAGES, papluca, roman, snippets
from s8_select import WORK
from urlfeat import NAMES, features

OUT = ROOT / "data" / "work" / "test_scores"


def threshold_on_validation(y, p):
    """Baselines get the same rule as the released model, so the comparison is fair."""
    return e.malicious_threshold(y, np.asarray(p))


def error_groups(rows, wrong):
    d = rows[wrong].copy()
    d["length"] = pd.cut(d.text.str.split().str.len(), [0, 5, 20, 100, 1e9], labels=["1-5 words", "6-20", "21-100", "over 100"])
    return {"count": int(wrong.sum()), "by_source": d.source.value_counts().to_dict(),
            "by_language": d.lang.value_counts().to_dict(),
            "by_length": {str(k): int(v) for k, v in d.length.value_counts().items()},
            # Only the public SMS corpus is quoted, already masked, so no private mail is shown.
            "examples": [{"language": r.lang, "text": " ".join(prepare(r.text).split()[:30]), "score": round(float(r.score), 4)}
                         for r in d[d.source == "sms"].head(12).itertuples()]}


def main(version):
    config = read_json(WORK / "selection.json")
    threshold = config["thresholds"]["malicious"]
    text = TextBranch(WORK / config["text"]["kind"], config["text"])
    url = UrlBranch(WORK / "xgboost", config["url"])
    OUT.mkdir(parents=True, exist_ok=True)

    messages = pd.read_parquet(ROOT / "data" / "clean" / "text.parquet")
    links = pd.read_parquet(ROOT / "data" / "clean" / "urls.parquet")
    val, link_val = messages[messages.split == "val"], links[links.split == "val"]
    e.unlock_test(version)
    test = messages[messages.split == "test"].reset_index(drop=True)
    link_test = links[links.split == "test"].reset_index(drop=True)
    newest = links[links.split == "temporal"].reset_index(drop=True)
    y, yu = test.label.to_numpy(), link_test.label.to_numpy()
    report = {"version": version, "threshold": threshold}

    # Text branch, with every other trained text model for comparison.
    text_scores = np.round(text.scores(test.text), 4)
    text_threshold = threshold_on_validation(val.label.to_numpy(), text.scores(val.text))
    report["text"] = {"selected": config["text"]["kind"], "models": {
        "majority class": e.metrics(y, np.zeros(len(y)), 0.5, resamples=0),
        config["text"]["kind"]: e.metrics(y, text_scores, text_threshold)}}
    for kind in ("naive_bayes", "tfidf_lr", "textcnn"):
        folder = WORK / kind
        if kind != config["text"]["kind"] and (folder / "val.npy").exists():
            p = TEXT_MODELS[kind](folder).probabilities(test.text)
            report["text"]["models"][kind] = e.metrics(
                y, p, threshold_on_validation(val.label.to_numpy(), np.load(folder / "val.npy")))
    report["text"]["calibration"] = e.reliability(y, text_scores)

    # URL branch.
    base = read_json(WORK / "xgboost" / "baseline.json")

    def baseline(urls):
        x = np.array([features(u, frozenset()) for u in urls], dtype=float)[:, [NAMES.index(n) for n in base["features"]]]
        return 1 / (1 + np.exp(-((x - base["mean"]) / base["scale"] @ np.array(base["coef"]) + base["intercept"])))

    url_scores = np.round(url.scores(link_test.url), 4)
    url_threshold = threshold_on_validation(link_val.label.to_numpy(), url.scores(link_val.url))
    base_threshold = threshold_on_validation(link_val.label.to_numpy(), np.load(WORK / "xgboost" / "val_baseline.npy"))
    report["url"] = {"selected": "xgboost", "models": {
        "majority class": e.metrics(yu, np.zeros(len(yu)), 0.5, resamples=0),
        "logistic_regression": e.metrics(yu, baseline(link_test.url), base_threshold),
        "xgboost": e.metrics(yu, url_scores, url_threshold)},
        "calibration": e.reliability(yu, url_scores),
        "false_positive_rate_by_safe_source": {
            s: round(float((url_scores > url_threshold)[(link_test.source == s) & (yu == 0)].mean()), 4)
            for s in link_test[yu == 0].source.unique()}}
    newest_scores = np.round(url.scores(newest.url), 4)
    known = newest.group.isin(set(links[links.split.isin(["train", "val"])].group)).to_numpy()
    ones = np.ones(len(newest), dtype=int)
    report["newest_links"] = {
        "note": "OpenPhish has no safe links, so only recall is reported.",
        "all": e.metrics(ones, newest_scores, url_threshold),
        "domains_never_seen": e.metrics(ones[~known], newest_scores[~known], url_threshold)}

    # The verdict the user sees: both branches together, links taken from the message.
    per_message = [url.score(collect_urls(t)[0])["score"] for t in test.text]
    final = np.round(composite(text_scores, per_message), 4)
    report["composite"] = e.metrics(y, final, threshold)
    report["composite"]["suspicious_or_worse_recall"] = round(float((final >= config["thresholds"]["suspicious"])[y == 1].mean()), 4)
    report["composite"]["safe_messages_marked_suspicious_or_worse"] = round(
        float((final >= config["thresholds"]["suspicious"])[y == 0].mean()), 4)
    report["by_language"] = {g: e.metrics(y[i], final[i], threshold)
                             for g, i in ((g, (test.lang == g).to_numpy()) for g in LANGUAGES)}
    report["by_source"] = {s: {"n": int(i.sum()), "label": int(y[i][0]) if len(set(y[i])) == 1 else "both",
                               "flagged": round(float((final > threshold)[i].mean()), 4)}
                           for s, i in ((s, (test.source == s).to_numpy()) for s in test.source.unique())}
    scored = test.assign(score=final)
    report["errors"] = {"false_positives": error_groups(scored, (final > threshold) & (y == 0)),
                        "false_negatives": error_groups(scored, (final <= threshold) & (y == 1))}

    # Real messages collected by the team, never used for training.
    real = pd.read_csv(raw("real_roman_urdu.csv"))
    if len(real):
        real_final = np.round(composite(text.scores(real.text), [url.score(collect_urls(t)[0])["score"] for t in real.text]), 4)
        report["real_roman_urdu"] = e.metrics(real.label.to_numpy(), real_final, threshold)
    else:
        report["real_roman_urdu"] = {"n": 0, "note": "No real Roman Urdu messages were available for this version."}

    # Language detector.
    detector = LanguageDetector(WORK, config["langid"])
    d = pd.concat([papluca("test"), roman("test"), test[["text", "lang"]].assign(origin="messages")], ignore_index=True)
    d = pd.concat([d, snippets(d, np.random.default_rng(1))], ignore_index=True)
    p = detector.probabilities(d.text)
    guess, top = detector.model.classes_[p.argmax(1)], p.max(1)
    unsure = (guess == "other") | (top < detector.limit)
    short = d.origin.str.contains("short").to_numpy()
    report["language_detector"] = {
        "n": len(d), "accuracy_full_text": round(float((guess == d.lang)[~short].mean()), 4),
        "accuracy_3_to_12_words": round(float((guess == d.lang)[short].mean()), 4),
        "recall_by_language": {g: round(float((guess == g)[d.lang == g].mean()), 4) for g in [*LANGUAGES, "other"]},
        "supported_flagged_unsure": round(float(unsure[d.lang != "other"].mean()), 4),
        "other_languages_flagged_unsure": round(float(unsure[d.lang == "other"].mean()), 4)}

    pd.DataFrame({"hash": test.hash, "lang": test.lang, "label": y, "text": text_scores,
                  "url": pd.Series(per_message, dtype=float), "composite": final}).to_parquet(OUT / f"{version}_messages.parquet")
    pd.DataFrame({"hash": link_test.hash, "label": yu, "score": url_scores}).to_parquet(OUT / f"{version}_links.parquet")
    pd.DataFrame({"hash": newest.hash, "score": newest_scores, "known_domain": known}).to_parquet(OUT / f"{version}_newest.parquet")
    (ROOT / "reports" / f"evaluation_{version}.json").write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding="utf-8")
    c = report["composite"]
    print({k: c[k] for k in ("accuracy", "balanced_accuracy", "precision", "recall", "fpr", "pr_auc", "ece")})
    print({g: (m["recall"], m["fpr"], m["pr_auc"]) for g, m in report["by_language"].items()})


if __name__ == "__main__":
    main(sys.argv[1])
