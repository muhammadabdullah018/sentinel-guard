"""Compare v1 with the v2 candidates on validation rows only. The test rows are never loaded.

Usage: python ml/compare_versions.py       every ml/data/work/textcnn_* with every ml/data/work/xgboost_*
Each pair is calibrated and gets its link weight and limits by the rules in s8_select.py. The result is
optimistic: the same rows calibrate, choose the setting and measure it.
"""
import json

import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score

import evaluation as e
from evasion import TEXT_TRICKS, TRICKS, apply
from inference import TextBranch, UrlBranch, collect_urls, composite, read_json
from s1_manifest import ROOT
from s8_select import LINK_WEIGHTS, WORK, bare_link_scores, choose_limits, fit_calibrator, limit_table


def validation(name):
    return pd.read_parquet(ROOT / "data" / "clean" / name, filters=[("split", "==", "val")]).reset_index(drop=True)


def allowed(table, name):
    try:
        return {name: choose_limits(table)}
    except SystemExit:
        return {}


def main():
    released = read_json(WORK / "selection_v1.json")
    val, links = validation("text.parquet"), validation("urls.parquet")
    y, yu = val.label.to_numpy(), links.label.to_numpy()
    bad = val[y == 1].reset_index(drop=True)
    changed = {t: [apply(t, m) for m in bad.text] for t in TRICKS}
    urls_of = lambda texts: [collect_urls(t)[0] for t in texts]  # noqa: E731
    has_link = np.array([bool(u) for u in urls_of(bad.text)])
    # A text trick is measured on all malicious messages, a link trick only on those with a link.
    rows_of = {t: np.ones(len(bad), dtype=bool) if t in TEXT_TRICKS else has_link for t in TRICKS}
    mail = links.url[(links.source == "safe mail").to_numpy()]

    texts, webs = {}, {}
    for folder in sorted(WORK.glob("textcnn_*")):
        calibrator, quality = fit_calibrator(y, np.load(folder / "val.npy"))
        branch = TextBranch(folder, released["text"] | {"calibrator": calibrator})
        texts[folder.name] = {"branch": branch, "val": np.round(branch.scores(val.text), 4), "quality": quality,
                              "pr_auc": round(float(average_precision_score(y, np.load(folder / "val.npy"))), 4),
                              "tricks": {t: np.round(branch.scores(m), 4) for t, m in changed.items()}}
        print(folder.name, "scored", flush=True)
    for folder in sorted(WORK.glob("xgboost_*")):
        calibrator, quality = fit_calibrator(yu, np.load(folder / "val.npy"))
        branch = UrlBranch(folder, released["url"] | {"calibrator": calibrator})
        webs[folder.name] = {"branch": branch, "val": branch.highest(urls_of(val.text)), "quality": quality,
                             "pr_auc": round(float(average_precision_score(yu, np.load(folder / "val.npy"))), 4),
                             "tricks": {t: branch.highest(urls_of(m)) for t, m in changed.items()}}
        print(folder.name, "scored", flush=True)

    report = {"rows": "val", "note": __doc__.split("\n\n")[1], "text": {k: {"pr_auc": t["pr_auc"], "calibration": {
        s: {m: t["quality"][s][m] for m in ("brier", "ece")} for s in ("before", t["quality"]["chosen"])}} for k, t in texts.items()},
        "url": {k: {"pr_auc": u["pr_auc"], "calibration": {
            s: {m: u["quality"][s][m] for m in ("brier", "ece")} for s in ("before", u["quality"]["chosen"])}} for k, u in webs.items()},
        "versions": {}}
    for text_name, t in texts.items():
        for url_name, u in webs.items():
            bare = bare_link_scores(links.url[yu == 1], t["branch"], u["branch"])
            safe_bare, mail_bare = (bare_link_scores(x, t["branch"], u["branch"]) for x in (links.url[yu == 0], mail))
            table = limit_table(y, (t["val"], u["val"]), bare)
            settings = {}
            if text_name == "textcnn_v1" and url_name == "xgboost_v1":
                settings = {"released": released["thresholds"], "REPORT.md": {"w_url": 0.2, "malicious": 0.222}}
                for w in LINK_WEIGHTS:  # the best allowed limit of every weight, to show what the rule passes over
                    settings |= allowed([r for r in table if r["w_url"] == w], f"best at link weight {w}")
            settings |= allowed(table, "rule")
            if "rule" not in settings:
                report["versions"][f"{text_name} + {url_name} (rule)"] = "no setting meets the rule"
                print(text_name, url_name, "no setting meets the rule", flush=True)
            for how, s in settings.items():
                limit, weights = s["malicious"], (round(1 - s["w_url"], 2), s["w_url"])
                final = composite(t["val"], u["val"], *weights)
                m = e.metrics(y, final, limit, resamples=0)
                flagged = {k: composite(t["tricks"][k], u["tricks"][k], *weights) > limit for k in TRICKS}
                before = final[y == 1] > limit
                drops = {k: round(float(before[i].mean() - flagged[k][i].mean()), 4) for k, i in rows_of.items()}
                row = {"w_url": s["w_url"], "malicious": limit, "suspicious": min(e.suspicious_threshold(y, final), round(limit - 0.0001, 4)),
                       **{k: m[k] for k in ("accuracy", "precision", "recall", "f1", "fpr", "pr_auc", "ece", "brier")},
                       "false_alarms": m["confusion"]["fp"],
                       "phishing_link_alone": round(float((composite(*bare, *weights) > limit).mean()), 4),
                       "safe_link_alone": round(float((composite(*safe_bare, *weights) > limit).mean()), 4),
                       "safe_mail_link_alone": round(float((composite(*mail_bare, *weights) > limit).mean()), 4),
                       "drops": drops, "worst_drop": max(drops.values()),
                       "robust_recall": round(float(np.concatenate([flagged[k][i] for k, i in rows_of.items()]).mean()), 4),
                       "by_language": {g: {k: v for k, v in e.metrics(y[i], final[i], limit, resamples=0).items()
                                           if k in ("n", "accuracy", "precision", "recall", "fpr", "pr_auc")}
                                       for g, i in ((g, (val.lang == g).to_numpy()) for g in sorted(val.lang.unique()))}}
                report["versions"][f"{text_name} + {url_name} ({how})"] = row
                print(text_name, url_name, how, {k: v for k, v in row.items() if k != "by_language"}, flush=True)
    (ROOT / "reports" / "comparison_v2.json").write_text(json.dumps(report, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
