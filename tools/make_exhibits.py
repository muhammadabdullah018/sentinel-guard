"""Score the four sample messages of the public website with the released models.

Run it after every release, so the website never shows scores of an older version.

Usage: .venv/Scripts/python tools/make_exhibits.py
"""
import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from api.scoring import Scorer, composite_score, decide  # noqa: E402

FILE = ROOT / "web" / "lib" / "exhibits.json"


def score(scorer, sample):
    limits = scorer.manifest["thresholds"]
    r = scorer.score(sample["message"], [])
    composite = composite_score(r["nlp_score"], r["url_score"], limits["w_nlp"], limits["w_url"])
    return {"language": sample["language"], "name": sample["name"], "message": sample["message"],
            "nlp_score": r["nlp_score"], "url_score": r["url_score"], "composite_score": composite,
            "verdict": decide(composite, limits["malicious"], limits["suspicious"], r["low_confidence"], r["urls_truncated"]),
            "low_confidence": r["low_confidence"], "detected": r["language"], "language_confidence": r["language_confidence"],
            "indicators": r["indicators"]}


def main():
    scorer, old = Scorer(), json.loads(FILE.read_text(encoding="utf-8"))
    limits = scorer.manifest["thresholds"]
    new = {"scored_with": scorer.versions, "release": scorer.manifest["version"],
           "thresholds": {k: limits[k] for k in ("malicious", "suspicious", "w_nlp", "w_url")},
           "messages": [score(scorer, s) for s in old["messages"]]}
    FILE.write_text(json.dumps(new, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    # What a higher or lower Malicious line would do, on validation data, at the released link weight.
    with open(ROOT / "ml" / "reports" / "limit_table.csv", encoding="utf-8", newline="") as table:
        lines = [[float(r[k]) for k in ("malicious", "recall", "fpr")] for r in csv.DictReader(table) if float(r["w_url"]) == limits["w_url"]]
    (ROOT / "web" / "lib" / "limits.json").write_text(json.dumps({"release": new["release"], "lines": lines}) + "\n", encoding="utf-8", newline="\n")
    for m in new["messages"]:
        print(m["name"], m["verdict"], m["composite_score"])


if __name__ == "__main__":
    main()
