"""Writes the queue of the Mail Guard test sender to ml/data/work/test_mails.json (docs/MAIL-GUARD.md).

Texts are real messages from the 'stream' set, which was kept out of training and testing. They are drawn at random with a
fixed seed. The models are not asked, so the queue also holds messages they get wrong. Links come from the OpenPhish list:
only the list is downloaded, never a site on it.

Usage: .venv/Scripts/python tools/make_test_mails.py [--offline]
"""
import argparse
import json
import random
import re

import pandas as pd

from live_stream import ROOT, fetch_feed, off_limits
from common import SEED  # noqa: E402  (ml/ is on the path after live_stream is imported)
from s3_clean_split import digest  # noqa: E402
from urlfeat import canonical, is_valid, split_url  # noqa: E402

OUT = ROOT / "ml" / "data" / "work" / "test_mails.json"
PHISHING, SAFE, LINKS = 60, 40, 40
SHORTEST, LONGEST = 40, 1500  # characters, so it looks like a mail and can be read on the screen

# Some of the real messages are sexual, abusive or make jokes about religion. They stay in the data, but are not shown to an
# audience. This looks at words only, never at a score, so it does not favour messages the models get right.
NOT_SHOWN = re.compile(r"sex|seks|xxx|porn|shag|nude|naked|nanga|horny|fuck|\bdick|\bcum|wank|slut|bitch|erotic|lesbian|\bgay\b|\badult|"
                       r"\bdating|\bdate\b.{0,40}girl|babe|\bkiss|flirt|18\+|\bsingles\b|"
                       "سیکس|سکس|جنس|دردشة|چیٹ|عورت|السيدات|blond|\\bjins\\b|\\bcheat\\b|\\bchat|auratein|ننگ|عریاں|بالغ|عاري|إباح|مواعدة|ڈیٹنگ|فلرٹ|"
                       # jokes about God, self-harm and love messages
                       r"\bgod\b|allah|khuda|خدا|الله|اللَّه|suicid|qatal|خودکش|انتحار|darlin|princess|الأميرة|شیرینی|بہت خوبصورت|مجنون", re.I)


def choose(table, seed=SEED):
    """An equal share for every language, and English fills what the others do not have."""
    rows = table[(table.split == "stream") & table.text.str.len().between(SHORTEST, LONGEST)]
    rows = rows[[not NOT_SHOWN.search(t) for t in rows.text]]
    chosen = []
    for label, total in ((1, PHISHING), (0, SAFE)):
        group = rows[rows.label == label].sample(frac=1, random_state=seed)
        share = group.groupby("lang").head(total // rows.lang.nunique())
        chosen.append(pd.concat([share, group.drop(share.index).query("lang == 'en'")]).head(total))
    return [{"text": m.text, "malicious": bool(m.label), "lang": m.lang} for m in pd.concat(chosen).itertuples()]


def fresh(feed, known_hashes):
    return [u for u in dict.fromkeys(feed) if is_valid(u) and digest(canonical(split_url(u))) not in known_hashes]


def main():
    options = argparse.ArgumentParser()
    options.add_argument("--offline", action="store_true")
    clean = ROOT / "ml" / "data" / "clean"
    feed, source = fetch_feed(options.parse_args().offline)
    links = fresh(feed, off_limits(pd.read_parquet(clean / "urls.parquet", columns=["hash", "split"])))
    links = random.Random(SEED).sample(links, min(LINKS, len(links)))
    messages = choose(pd.read_parquet(clean / "text.parquet"))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"messages": messages, "links": links}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{sum(m['malicious'] for m in messages)} phishing and {sum(not m['malicious'] for m in messages)} safe messages, "
          f"{len(links)} links from {source}.\nWritten to {OUT.relative_to(ROOT)}.")


if __name__ == "__main__":
    main()
