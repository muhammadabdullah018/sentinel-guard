"""Writes the queue of the Mail Guard test sender to ml/data/work/test_mails.json (docs/MAIL-GUARD.md).

Texts are real messages from the 'stream' set, which was kept out of training and testing. They are drawn at random with a
fixed seed. The models are not asked, so the queue also holds messages they get wrong. Links come from the OpenPhish list:
only the list is downloaded, never a site on it.

With --panel the messages are the ones listed in PANEL below: picked by a person because an audience can follow them. They are
real messages from the same set, but no longer a random sample, so what the models get right on them is not a measurement.

Usage: .venv/Scripts/python tools/make_test_mails.py [--offline] [--panel]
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
PHISHING, SAFE, LINKS = 60, 60, 40
SHORTEST, LONGEST = 40, 2000  # characters, so it can be read on the screen
# Real mail. Enron is left out: its text has a space around every sign and looks broken. The other languages exist as SMS only.
MAILS = ("ceas", "spamassassin", "nazario", "nigerian")
# Signed blocks, quoted replies and unfilled forms are hard to read aloud. Again about the text, never about a score.
UNREADABLE = re.compile(r"-----|[}>|]{2}|(?:^|\s)[}>|]\s|%\w|={3}|_{3}|\bwrote:|writes:|In a message dated|- - -|unsubscribe|mailing list|working class|skrev|schrieb|followup|"
                        # talk between programmers, which an audience cannot follow
                        r"patch|kernel|spamd|spamassas|postfix|postmap|perl|cpan|python|bayes|compil|config|--\w|linux|suse|\bbug|driver|server|threads?::", re.I)

# Some of the real messages are sexual, abusive or make jokes about religion. They stay in the data, but are not shown to an
# audience. This looks at words only, never at a score, so it does not favour messages the models get right.
NOT_SHOWN = re.compile(r"sex|seks|xxx|porn|shag|nude|naked|nanga|horny|fuck|\bdick|\bcum|wank|slut|bitch|erotic|lesbian|\bgay\b|\badult|"
                       r"\bdating|\bdate\b.{0,40}girl|babe|\bkiss|flirt|18\+|\bsingles\b|"
                       "سیکس|سکس|جنس|دردشة|چیٹ|عورت|السيدات|blond|\\bjins\\b|\\bcheat\\b|\\bchat|auratein|ننگ|عریاں|بالغ|عاري|إباح|مواعدة|ڈیٹنگ|فلرٹ|"
                       # jokes about God, self-harm and love messages
                       r"\bgod\b|allah|khuda|خدا|الله|اللَّه|suicid|qatal|خودکش|انتحار|darlin|princess|الأميرة|شیرینی|بہت خوبصورت|مجنون", re.I)

# The first 8 signs of each message's hash. Picked by reading them, before the models were asked about any.
PANEL = """edd551c0 fec27c1f 8e5a2589 36fdd8bd 9fa316dc 59812eb9 4c6e702d 4f7a3d54 7334c1ba c2e94d17 fd8f7b84 c61daf1b 2944a380
a47ab75c 0d8c2b46 2038bd1b 00649804 374116d0 a9eee31a 47b568d6 6b5f6d1c 86a68458 acd12147 878c3218
58c3b6fa e72404d2 06af478c 1ed667e2 86d49c56 fd9625cb 48a87e01 c5711fd2 f7c4314e
65f06470 5ecea940 5accd822 1c1f3d15 ea79e309 3bfaccf5 4cc5c2e0 a098f5b1 5f53ddb6 e75f1f35 f93f6c22""".split()
BRANDS = ("paypal", "citibank", "facebook", "instagram", "dhl", "fedex", "aramex", "coinbase", "iclou", "yahoo", "netflix", "bybit", "wallet",
          "shopee", "whatsapp", "microsoft", "office", "amazon", "roblox")


def picked(table):
    """The messages of PANEL. Only 'stream' counts, so none of them was used for training or testing."""
    rows = table[(table.split == "stream") & table.hash.str[:8].isin(PANEL)]
    if len(rows) != len(PANEL):
        raise SystemExit(f"Only {len(rows)} of the {len(PANEL)} picked messages are in the 'stream' set.")
    return [{"text": m.text, "malicious": bool(m.label), "lang": m.lang} for m in rows.itertuples()]


def readable_links(links):
    """At most two short links for each well-known name, in the order of the list."""
    short = [u for u in links if len(u) <= 60 and "?" not in u]
    return list(dict.fromkeys(u for brand in BRANDS for u in [u for u in short if brand in u.lower()][:2]))


def choose(table, seed=SEED):
    """An equal share for every language, and English fills what the others do not have."""
    rows = table[(table.split == "stream") & table.text.str.len().between(SHORTEST, LONGEST)]
    rows = rows[[not NOT_SHOWN.search(t) for t in rows.text]]
    if "source" in rows:
        english = rows.source.isin(MAILS) & (rows.text.str.len() >= 120) & ~rows.text.str.contains(UNREADABLE) & rows.text.str[0].str.isalpha()
        rows = rows[english | (rows.lang != "en")]
    # No two begin alike, so the list does not look like one mail sent again and again.
    rows = rows[~rows.text.str.lower().str.replace(r"[\d\W_]+", " ", regex=True).str[:24].duplicated()]
    chosen = []
    for label, total in ((1, PHISHING), (0, SAFE)):
        group = rows[rows.label == label].sample(frac=1, random_state=seed)
        share = group[group.lang != "en"].groupby("lang").head(6)
        chosen.append(pd.concat([share, group.drop(share.index).query("lang == 'en'")]).head(total))
    return [{"text": m.text, "malicious": bool(m.label), "lang": m.lang} for m in pd.concat(chosen).itertuples()]


def fresh(feed, known_hashes):
    return [u for u in dict.fromkeys(feed) if is_valid(u) and digest(canonical(split_url(u))) not in known_hashes]


def main():
    options = argparse.ArgumentParser()
    options.add_argument("--offline", action="store_true")
    options.add_argument("--panel", action="store_true")
    options = options.parse_args()
    clean = ROOT / "ml" / "data" / "clean"
    feed, source = fetch_feed(options.offline)
    links = fresh(feed, off_limits(pd.read_parquet(clean / "urls.parquet", columns=["hash", "split"])))
    links = readable_links(links) if options.panel else random.Random(SEED).sample(links, min(LINKS, len(links)))
    messages = (picked if options.panel else choose)(pd.read_parquet(clean / "text.parquet"))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"messages": messages, "links": links}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{sum(m['malicious'] for m in messages)} phishing and {sum(not m['malicious'] for m in messages)} safe messages, "
          f"{len(links)} links from {source}.\nWritten to {OUT.relative_to(ROOT)}.")


if __name__ == "__main__":
    main()
