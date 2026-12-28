"""Write vault/Models.md from the released report. No number is typed by hand.

Usage: .venv/Scripts/python tools/write_results.py
"""
import json
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NAMES = {"majority class": "Always say safe", "naive_bayes": "Naive Bayes (baseline)", "tfidf_lr": "TF-IDF with logistic regression",
         "textcnn": "TextCNN", "logistic_regression": "Logistic regression (baseline)", "xgboost": "XGBoost"}
LANGUAGES = {"en": "English", "roman_ur": "Roman Urdu", "ur": "Urdu", "ar": "Arabic"}


def pct(v):
    return "–" if v is None else f"{v * 100:.1f}%"


def ci(m, key):
    """The value with its 95% interval. A set with one class has no false-alarm rate, so it shows "–"."""
    if key not in m.get("ci95", {}):
        return pct(m.get(key))
    low, high = m["ci95"][key]
    return f"{pct(m[key])} ({pct(low)} to {pct(high)})"


def met(ok):
    return "Met" if ok else "**Missed**"


def main():
    lab = json.loads((ROOT / "models" / "report.json").read_text(encoding="utf-8"))
    manifest = json.loads((ROOT / "models" / "manifest.json").read_text(encoding="utf-8"))
    service = ROOT / "ml" / "reports" / "service.json"
    e, r, s = lab["evaluation"], lab["robustness"], lab["reports"]["selection"]
    if not e or not r:
        raise SystemExit("The released models have no test results yet.")
    c, text, url = e["composite"], e["text"]["models"][e["text"]["selected"]], e["url"]["models"]["xgboost"]
    targets = [
        ("Accuracy, complete verdict", ci(c, "accuracy"), "at least 80%", c["accuracy"] >= 0.8, "NFR-05"),
        ("False alarms at the Malicious line", ci(c, "fpr"), "at most 10%", c["fpr"] <= 0.1, "NFR-07"),
        ("Recall, malicious", ci(c, "recall"), "at least 75%", c["recall"] >= 0.75, "NFR-28"),
        ("Calibration error, text", f"{text['ece']:.4f}", "at most 0.10", text["ece"] <= 0.1, "NFR-31"),
        ("Calibration error, links", f"{url['ece']:.4f}", "at most 0.10", url["ece"] <= 0.1, "NFR-31"),
        ("Largest recall loss from a trick", f"{r['worst_drop'] * 100:.1f} points", "at most 10 points", r["worst_drop"] <= 0.1, "NFR-30"),
    ]
    if service.exists():
        m = json.loads(service.read_text(encoding="utf-8"))
        targets += [(f"Scan time, 95th percentile ({m['database']}, {m['scans']} scans)", f"{m['p95_seconds']} s", "at most 5 s", m["p95_seconds"] <= 5, "NFR-01"),
                    (f"Server errors at the rate limit ({m['scans']} scans in 5 minutes)", str(m["errors"]), "0", m["errors"] == 0, "NFR-02"),
                    ("API memory, highest", f"{m['api_memory_mb']} MB", "at most 1,000 MB", m["api_memory_mb"] <= 1000, "NFR-33")]
        if "feed" in m:
            f = m["feed"]
            targets.append((f"New event on the Live Dashboard ({f['arrived']} of {f['trials']} arrived)", f"90% within {f['p90_seconds']} s", "90% within 5 s", f["arrived"] == f["trials"] and f["p90_seconds"] <= 5, "NFR-03"))
        if "audit_log" in m:
            a = m["audit_log"]
            slowest = max(a["page_shown_seconds"])
            targets.append((f"Audit Log page with {a['rows']:,} stored scans", f"{slowest} s", "at most 3 s", slowest <= 3, "NFR-04"))
    log = ROOT / "ml" / "reports" / "experiments.jsonl"
    runs = [json.loads(line) for line in log.read_text(encoding="utf-8").splitlines() if line.strip()] if log.exists() else []
    # The first complete run. Later versions use its models and were made with long breaks, which are not training time.
    end = next((x["time"] for x in runs if x.get("released", "v0") != "v0"), None)
    if end:  # without the run log there is no measured training time, so the row is left out
        hours = (datetime.fromisoformat(end) - datetime.fromisoformat(runs[0]["time"])).total_seconds() / 3600
        targets.append(("One full training and evaluation run (the one of `v1`)", f"{hours:.1f} hours", "at most 12 hours", hours <= 12, "NFR-38"))

    def scores(models, chosen):
        rows = ["| Model | Recall | Precision | False alarms | Accuracy | PR-AUC |", "|---|---|---|---|---|---|"]
        for k, m in models.items():
            name = f"**{NAMES[k]}** (used)" if k == chosen else NAMES[k]
            flagged = m["confusion"]["tp"] + m["confusion"]["fp"]
            rows.append(f"| {name} | {pct(m['recall'])} | {pct(m['precision']) if flagged else '–'} | {pct(m.get('fpr'))} | {pct(m['accuracy'])} | {m['pr_auc']:.4f} |")
        return "\n".join(rows)

    newest, detector, real = e["newest_links"], e["language_detector"], e["real_roman_urdu"]
    validation = "\n".join(f"| {NAMES[k]} | {v['val_pr_auc']:.4f} | {v['p95_ms']} ms |" for k, v in s["text_candidates"].items())
    page = f"""---
tags:
  - sentinel-guard
---

# Models

Released version: **{lab['version']}**. The test sets were opened once for it. This page is written by `tools/write_results.py` from the released report. Do not edit the numbers by hand.

## Targets

| Measure | Measured on the test set (95% interval) | Target | Result | SRS |
|---|---|---|---|---|
{chr(10).join(f"| {n} | {v} | {t} | {met(ok)} | {srs} |" for n, v, t, ok, srs in targets)}

Speed, feed, page and memory figures come from this laptop with the local stand-in database. They were **not** measured on Supabase or on a public server, as the SRS asks, so they are early figures.

**Not measured:** real Roman Urdu messages, the user test with five people (NFR-21), other browsers than Chrome (NFR-22), HTTPS on every page (NFR-10, nothing is hosted), and the API and database inside Supabase.

The test set has {c['n']:,} messages, {c['positives']:,} of them malicious. Balanced accuracy is {pct(c['balanced_accuracy'])} and precision is {pct(c['precision'])}.

## Complete verdict by language

| Language | Messages | Recall (95% interval) | False alarms (95% interval) | PR-AUC |
|---|---|---|---|---|
{chr(10).join(f"| {n} | {e['by_language'][k]['n']:,} | {ci(e['by_language'][k], 'recall')} | {ci(e['by_language'][k], 'fpr')} | {e['by_language'][k]['pr_auc']:.4f} |" for k, n in LANGUAGES.items())}

## Text models on the test messages

{scores(e['text']['models'], e['text']['selected'])}

How the model was chosen, on validation data. Best PR-AUC wins, a tie within 0.01 goes to the faster one:

| Model | Validation PR-AUC | Time, 95th percentile |
|---|---|---|
{validation}

## Link models on the test links

{scores(e['url']['models'], 'xgboost')}

- Newest phishing links (OpenPhish, 2026-12-28): caught {pct(newest['all']['recall'])} of {newest['all']['n']}. On sites never seen before: {pct(newest['domains_never_seen']['recall'])} of {newest['domains_never_seen']['n']}.
- To disclose: a trial run had scored 43 of these links with an earlier version before the evaluation. Nothing was changed because of it. See [[Decisions]].
- False alarms by kind of safe link: {', '.join(f"{k} {pct(v)}" for k, v in e['url']['false_positive_rate_by_safe_source'].items())}.

## Language detector

Right on {pct(detector['accuracy_full_text'])} of full texts and {pct(detector['accuracy_3_to_12_words'])} of pieces with 3 to 12 words. Languages we do not support were marked unsure {pct(detector['other_languages_flagged_unsure'])} of the time.

## Evasion tricks

Recall on malicious messages is {pct(r['original']['messages']['malicious'])} without a trick, and {pct(r['original']['messages_with_links']['malicious'])} on the {r['messages_with_links']} that have a link.

| Trick | Changes | Recall after it | Change in points |
|---|---|---|---|
{chr(10).join(f"| {t['name']} | {t['changes']} | {pct(t['messages']['malicious'])} | {-t['messages_drop'] * 100:+.1f} |" for t in r['tricks'].values())}

## Real Roman Urdu messages

{f"Recall {ci(real, 'recall')} and false alarms {ci(real, 'fpr')} on {real['n']} messages collected by the team." if real['n'] else "**Not measured.** No real messages were available for this version. They can be tested later as a new, separate test set."}

## Settings

- Malicious above {s['thresholds']['malicious']}, Suspicious from {s['thresholds']['suspicious']}, text weight {s['thresholds']['w_nlp']}, link weight {s['thresholds']['w_url']}.
- Text model settings: `{json.dumps(manifest['hyperparameters']['text'])}`
- Link model settings: `{json.dumps(manifest['hyperparameters']['url'])}`
- Approval by the second team member (FR-77): {manifest['second_member_approval']}

Related: [[Datasets]], [[Viva prep]], [[Decisions]]
"""
    (ROOT / "vault" / "Models.md").write_text(page, encoding="utf-8", newline="\n")
    print("vault/Models.md written for", lab["version"])


if __name__ == "__main__":
    main()
