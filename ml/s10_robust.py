"""Recall on malicious test items after each evasion trick (FR-75, SRS Table 6.12).

Usage: python ml/s10_robust.py rehearsal | v1     after s9_evaluate.py for the same version
"""
import json
import sys

import numpy as np
import pandas as pd

from common import SEED
from evasion import TEXT_TRICKS, TRICKS, URL_TRICKS, apply
from inference import LanguageDetector, TextBranch, UrlBranch, collect_urls, read_json, verdicts
from s1_manifest import ROOT
from s8_select import WORK, fingerprint
from s9_evaluate import OUT, REHEARSAL


def main(version):
    folder = OUT if version == REHEARSAL else ROOT / "reports"
    evaluation = read_json(folder / f"evaluation_{version}.json")  # stops here if the version was not evaluated
    config = read_json(WORK / "selection.json")
    if evaluation["fingerprint"] != fingerprint(config):
        raise SystemExit("The models or settings changed after the evaluation.")
    limits = config["thresholds"]
    text = TextBranch(WORK / config["text"]["kind"], config["text"])
    url = UrlBranch(WORK / "xgboost", config["url"])
    detector = LanguageDetector(WORK, config["langid"])
    messages = pd.read_parquet(ROOT / "data" / "clean" / "text.parquet")
    messages = messages[(messages.split == evaluation["rows"]) & (messages.label == 1)].reset_index(drop=True)
    links = pd.read_parquet(ROOT / "data" / "clean" / "urls.parquet")
    links = links[(links.split == evaluation["rows"]) & (links.label == 1)].sample(3000, random_state=SEED)
    url_threshold = evaluation["url"]["models"]["xgboost"]["threshold"]
    caught = {"text": [], "link": []}

    def message_recall(texts):
        answers = verdicts(texts, text, url, detector, limits)
        flagged = (answers.composite > limits["malicious"]).to_numpy()
        return flagged, {"malicious": round(float(flagged.mean()), 4),
                         "suspicious_or_worse": round(float((answers.verdict != "Safe").mean()), 4)}

    def link_recall(urls):
        return round(float((np.round(url.scores(urls), 4) > url_threshold).mean()), 4)

    has_link = np.array([bool(collect_urls(t)[0]) for t in messages.text])
    with_link = messages[has_link]
    original = {"messages": message_recall(messages.text)[1], "messages_with_links": message_recall(with_link.text)[1],
                "links": link_recall(links.url)}
    report = {"version": version, "fingerprint": evaluation["fingerprint"], "messages": len(messages),
              "messages_with_links": len(with_link), "links": len(links), "original": original, "tricks": {}}
    for trick, (name, _) in TRICKS.items():
        row = {"name": name, "changes": "text" if trick in TEXT_TRICKS else "link"}
        if trick in URL_TRICKS:
            row["links"] = link_recall([apply(trick, u) for u in links.url])
            row["links_drop"] = round(original["links"] - row["links"], 4)
        flagged, row["messages"] = message_recall([apply(trick, t) for t in (messages if trick in TEXT_TRICKS else with_link).text])
        caught[row["changes"]].append(flagged)
        before = original["messages" if trick in TEXT_TRICKS else "messages_with_links"]
        row["messages_drop"] = round(before["malicious"] - row["messages"]["malicious"], 4)
        report["tricks"][trick] = row
        print(trick, row, flush=True)
    report["overall_recall"] = round(float(np.concatenate(caught["text"] + caught["link"]).mean()), 4)
    report["worst_drop"] = max(max(r["messages_drop"], r.get("links_drop", 0)) for r in report["tricks"].values())
    (folder / f"robustness_{version}.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    print("overall", report["overall_recall"], "worst drop", report["worst_drop"])


if __name__ == "__main__":
    main(sys.argv[1])
