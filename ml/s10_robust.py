"""Recall on malicious test items after each evasion trick (FR-75, SRS Table 6.12).

Usage: python ml/s10_robust.py v1   (after s9_evaluate.py; it reuses the test items opened there)
"""
import json
import sys

import numpy as np
import pandas as pd

from evasion import TEXT_TRICKS, TRICKS, URL_TRICKS, apply
from inference import TextBranch, UrlBranch, collect_urls, composite, read_json
from s1_manifest import ROOT
from s8_select import WORK


def main(version):
    evaluation = read_json(ROOT / "reports" / f"evaluation_{version}.json")  # fails if the version was not evaluated
    config = read_json(WORK / "selection.json")
    limits = config["thresholds"]
    text = TextBranch(WORK / config["text"]["kind"], config["text"])
    url = UrlBranch(WORK / "xgboost", config["url"])
    messages = pd.read_parquet(ROOT / "data" / "clean" / "text.parquet")
    messages = messages[(messages.split == "test") & (messages.label == 1)]
    links = pd.read_parquet(ROOT / "data" / "clean" / "urls.parquet")
    links = links[(links.split == "test") & (links.label == 1)].sample(3000, random_state=231154)
    url_threshold = evaluation["url"]["models"]["xgboost"]["threshold"]

    def message_recall(texts):
        nlp = np.round(text.scores(texts), 4)
        final = np.round(composite(nlp, [url.score(collect_urls(t)[0])["score"] for t in texts]), 4)
        return {"malicious": round(float((final > limits["malicious"]).mean()), 4),
                "suspicious_or_worse": round(float((final >= limits["suspicious"]).mean()), 4)}

    def link_recall(urls):
        return round(float((url.scores(urls) > url_threshold).mean()), 4)

    with_link = messages[[bool(collect_urls(t)[0]) for t in messages.text]]
    report = {"version": version, "messages": len(messages), "messages_with_links": len(with_link), "links": len(links),
              "original": {"messages": message_recall(messages.text), "messages_with_links": message_recall(with_link.text),
                           "links": link_recall(links.url)}, "tricks": {}}
    for trick, (name, _) in TRICKS.items():
        row = {"name": name, "changes": "text" if trick in TEXT_TRICKS else "link"}
        if trick in URL_TRICKS:
            row["links"] = link_recall([apply(trick, u) for u in links.url])
            row["links_drop"] = round(report["original"]["links"] - row["links"], 4)
        base = messages if trick in TEXT_TRICKS else with_link
        before = report["original"]["messages" if trick in TEXT_TRICKS else "messages_with_links"]
        row["messages"] = message_recall([apply(trick, t) for t in base.text])
        row["messages_drop"] = round(before["malicious"] - row["messages"]["malicious"], 4)
        report["tricks"][trick] = row
        print(trick, row, flush=True)
    report["worst_drop"] = max(max(r["messages_drop"], r.get("links_drop", 0)) for r in report["tricks"].values())
    (ROOT / "reports" / f"robustness_{version}.json").write_text(json.dumps(report, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1])
