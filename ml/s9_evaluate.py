"""Open the test sets once for a version and report every metric (FR-74).

Usage: python ml/s9_evaluate.py rehearsal     the same steps on validation rows; the test stays closed
       python ml/s9_evaluate.py v1            the real evaluation, allowed once per version
Everything is loaded and checked before the test sets are unlocked, so a mistake cannot use up the one try.
"""
import json
import sys

import numpy as np
import pandas as pd

import evaluation as e
from common import letters_only, prepare
from inference import TEXT_MODELS, LanguageDetector, TextBranch, UrlBranch, read_json, verdicts
from s1_manifest import ROOT, raw
from s4_langid import LANGUAGES, papluca, roman, snippets
from s8_select import WORK, fingerprint
from urlfeat import NAMES, features

OUT = WORK / "test_scores"
REHEARSAL = "rehearsal"


def real_messages():
    """Messages collected by the team. Run s1_manifest.py again after filling the file."""
    d = pd.read_csv(raw("real_roman_urdu.csv"))
    if list(d.columns) != ["text", "label", "source_type"]:
        raise SystemExit("real_roman_urdu.csv needs the columns text,label,source_type")
    if len(d) and (d.text.isna().any() or (d.text.astype(str).str.strip() == "").any() or not d.label.isin([0, 1]).all()):
        raise SystemExit("real_roman_urdu.csv has an empty text, or a label that is not 0 or 1")
    return d


def language_rows(split, messages, seen):
    """Full texts and 3 to 12 word pieces, without anything the detector was trained on."""
    d = pd.concat([papluca(split), roman(split), messages[["text", "lang"]].assign(origin="messages")], ignore_index=True)
    d["text"] = d.text.fillna("").astype(str)
    d = pd.concat([d, snippets(d, np.random.default_rng(1))], ignore_index=True)
    ready = d.text.map(letters_only)
    return d[(ready != "") & ~ready.isin(seen)].reset_index(drop=True)


def error_groups(rows, wrong):
    d = rows[wrong]
    length = pd.cut(d.message.str.split().str.len(), [0, 5, 20, 100, 1e9], labels=["1-5 words", "6-20", "21-100", "over 100"])
    return {"count": int(wrong.sum()), "by_source": d.source.value_counts().to_dict(),
            "by_language": d.lang.value_counts().to_dict(),
            "by_length": {str(k): int(v) for k, v in length.value_counts().items()},
            # Only the public SMS corpus is quoted, already masked, so no private mail is shown.
            "examples": [{"language": r.lang, "text": " ".join(prepare(r.message).split()[:30]), "score": float(r.composite)}
                         for r in d[d.source == "sms"].head(12).itertuples()]}


def main(version):
    rehearsal = version == REHEARSAL
    config = read_json(WORK / "selection.json")
    limits, kind = config["thresholds"], config["text"]["kind"]
    text = TextBranch(WORK / kind, config["text"])
    url = UrlBranch(WORK / "xgboost", config["url"])
    detector = LanguageDetector(WORK, config["langid"])
    base = read_json(WORK / "xgboost" / "baseline.json")
    base_columns = [NAMES.index(n) for n in base["features"]]

    def url_baseline(urls):
        x = np.array([features(u, frozenset()) for u in urls], dtype=float)[:, base_columns]
        return 1 / (1 + np.exp(-((x - base["mean"]) / base["scale"] @ np.array(base["coef"]) + base["intercept"])))

    messages = pd.read_parquet(ROOT / "data" / "clean" / "text.parquet")
    links = pd.read_parquet(ROOT / "data" / "clean" / "urls.parquet")
    val, link_val = messages[messages.split == "val"], links[links.split == "val"]
    yv, yuv = val.label.to_numpy(), link_val.label.to_numpy()
    others = {k: (TEXT_MODELS[k](WORK / k), np.load(WORK / k / "val.npy")) for k in ("naive_bayes", "tfidf_lr", "textcnn")
              if k != kind and (WORK / k / "val.npy").exists()}
    base_val = np.load(WORK / "xgboost" / "val_baseline.npy")
    if any(len(p) != len(val) for _, p in others.values()) or len(base_val) != len(link_val):
        raise SystemExit("saved validation scores do not match the validation rows")
    real = real_messages()
    learned = pd.concat([papluca("train"), roman("train"), messages[messages.split == "train"][["text"]]]).text
    seen = set(learned.map(letters_only))
    # Every model gets the same rule: the lowest threshold with at most 10% false alarms on validation.
    text_threshold = e.malicious_threshold(yv, text.scores(val.text))
    other_thresholds = {k: e.malicious_threshold(yv, p) for k, (_, p) in others.items()}
    url_threshold = e.malicious_threshold(yuv, url.scores(link_val.url))
    base_threshold = e.malicious_threshold(yuv, base_val)
    OUT.mkdir(parents=True, exist_ok=True)

    split = "val" if rehearsal else "test"
    test = messages[messages.split == split].reset_index(drop=True)
    # Reads the language test files too, so a broken file is found now. No model sees a row yet.
    language_test = language_rows(split, test, seen)
    if not rehearsal:
        e.unlock_test(version)
    link_test = links[links.split == split].reset_index(drop=True)
    newest = link_test[link_test.label == 1].head(200) if rehearsal else links[links.split == "temporal"].reset_index(drop=True)
    y, yu = test.label.to_numpy(), link_test.label.to_numpy()
    report = {"version": version, "rows": split, "fingerprint": fingerprint(config), "threshold": limits["malicious"]}

    answers = verdicts(test.text, text, url, detector, limits)
    text_scores = answers.text.to_numpy()
    measure = lambda p, t: e.metrics(y, p, t, groups=test.group)  # noqa: E731
    report["text"] = {"selected": kind, "calibration": e.reliability(y, text_scores), "models": {
        "majority class": e.metrics(y, np.zeros(len(y)), 0.5, resamples=0),
        **{k: measure(model.probabilities(test.text), other_thresholds[k]) for k, (model, _) in others.items()},
        kind: measure(text_scores, text_threshold)}}

    url_scores = np.round(url.scores(link_test.url), 4)
    measure_link = lambda p, t: e.metrics(yu, p, t, groups=link_test.group)  # noqa: E731
    report["url"] = {"selected": "xgboost", "calibration": e.reliability(yu, url_scores), "models": {
        "majority class": e.metrics(yu, np.zeros(len(yu)), 0.5, resamples=0),
        "logistic_regression": measure_link(url_baseline(link_test.url), base_threshold),
        "xgboost": measure_link(url_scores, url_threshold)},
        "false_positive_rate_by_safe_source": {
            s: round(float((url_scores > url_threshold)[(link_test.source == s) & (yu == 0)].mean()), 4)
            for s in link_test[yu == 0].source.unique()}}

    newest_scores = np.round(url.scores(newest.url), 4)
    known = newest.group.isin(set(links[links.split.isin(["train", "val"])].group)).to_numpy()

    def recall_only(chosen):
        """OpenPhish has no safe links, so recall is the only metric that means something."""
        if not chosen.any():
            return {"n": 0, "recall": None}
        m = e.metrics(np.ones(chosen.sum(), dtype=int), newest_scores[chosen], url_threshold, groups=newest.group[chosen])
        return {"n": m["n"], "recall": m["recall"], "ci95": {"recall": m["ci95"]["recall"]}}

    report["newest_links"] = {"note": recall_only.__doc__, "all": recall_only(np.ones(len(newest), dtype=bool)),
                              "domains_never_seen": recall_only(~known)}

    # The verdict the user sees: both branches, the low-confidence rule and the link limit together.
    final, not_safe = answers.composite.to_numpy(), (answers.verdict != "Safe").to_numpy()
    report["composite"] = measure(final, limits["malicious"]) | {
        "suspicious_or_worse_recall": round(float(not_safe[y == 1].mean()), 4),
        "safe_messages_marked_suspicious_or_worse": round(float(not_safe[y == 0].mean()), 4),
        "low_confidence_share": round(float(answers.low_confidence.mean()), 4)}
    report["by_language"] = {g: e.metrics(y[i], final[i], limits["malicious"], groups=test.group[i])
                             for g, i in ((g, (test.lang == g).to_numpy()) for g in LANGUAGES)}
    report["by_source"] = {s: {"n": int(i.sum()), "label": int(y[i][0]) if len(set(y[i])) == 1 else "both",
                               "flagged": round(float((final > limits["malicious"])[i].mean()), 4)}
                           for s, i in ((s, (test.source == s).to_numpy()) for s in test.source.unique())}
    scored = test.rename(columns={"text": "message"}).assign(composite=final)
    report["errors"] = {"false_positives": error_groups(scored, (final > limits["malicious"]) & (y == 0)),
                        "false_negatives": error_groups(scored, (final <= limits["malicious"]) & (y == 1))}

    if len(real) and not rehearsal:
        real_answers = verdicts(real.text, text, url, detector, limits)
        report["real_roman_urdu"] = e.metrics(real.label.to_numpy(), real_answers.composite, limits["malicious"])
    else:
        report["real_roman_urdu"] = {"n": 0, "note": "No real Roman Urdu messages were available for this version."}

    d = language_test
    p = detector.probabilities(d.text)
    guess, top = detector.model.classes_[p.argmax(1)], p.max(1)
    unsure, short = (guess == "other") | (top < detector.limit), d.origin.str.contains("short").to_numpy()
    report["language_detector"] = {
        "n": len(d), "accuracy_full_text": round(float((guess == d.lang)[~short].mean()), 4),
        "accuracy_3_to_12_words": round(float((guess == d.lang)[short].mean()), 4),
        "recall_by_language": {g: round(float((guess == g)[d.lang == g].mean()), 4) for g in [*LANGUAGES, "other"]},
        "supported_flagged_unsure": round(float(unsure[d.lang != "other"].mean()), 4),
        "other_languages_flagged_unsure": round(float(unsure[d.lang == "other"].mean()), 4)}

    answers.assign(hash=test.hash, lang=test.lang, label=y).to_parquet(OUT / f"{version}_messages.parquet")
    pd.DataFrame({"hash": link_test.hash, "label": yu, "score": url_scores}).to_parquet(OUT / f"{version}_links.parquet")
    pd.DataFrame({"hash": newest.hash, "score": newest_scores, "known_domain": known}).to_parquet(OUT / f"{version}_newest.parquet")
    folder = OUT if rehearsal else ROOT / "reports"
    (folder / f"evaluation_{version}.json").write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding="utf-8")
    c = report["composite"]
    print(split, {k: c[k] for k in ("accuracy", "balanced_accuracy", "precision", "recall", "fpr", "pr_auc", "ece")})
    print({g: (m["recall"], m["fpr"], m["pr_auc"]) for g, m in report["by_language"].items()})


if __name__ == "__main__":
    main(sys.argv[1])
