"""Label, clean, deduplicate and split the data without leaks (FR-64, FR-66)."""
import gzip
import hashlib
import html
import json
import re
from collections import Counter

import numpy as np
import pandas as pd

import s2_translit
from common import _URL, SEED, extract_urls, html_to_text, normalise, prepare, strip_reply
from s1_manifest import ROOT, raw, read, write
from urlfeat import canonical, is_valid, registered_domain, split_url

CLEAN = ROOT / "data" / "clean"
MAX_CHARS = 10_000  # longer mails are cut for training
SAFE_HOMEPAGES = 50_000  # PhiUSIIL has 134,850 safe links and every one is a bare homepage

MAIL = {  # source: (file, labels kept). Spam rows are not phishing, so they are left out.
    "nazario": ("Nazario.csv", 1), "nigerian": ("Nigerian_Fraud.csv", 1),
    "enron": ("Enron.csv", 0), "spamassassin": ("SpamAssasin.csv", 0),
    "ling": ("Ling.csv", 0), "ceas": ("CEAS_08.csv", 0),
}
_SPACED_URL = re.compile(
    r"\bhttp : / / ((?:[\w-]+ \. )+?(?:com?(?: \. (?:uk|in|jp|au|nz|za|br))?|net|org|edu|gov|mil|info|biz|[a-z]{2})(?!\S)"
    r"(?: / [^\s.]+(?: \. (?:html?|aspx?|php|pdf|cfm|jsp|gif|jpg))?(?!\S))*(?: /(?!\S))?)")
_LINK, _NUMBER = re.compile(r"<\s*(?:url|link)\s*>", re.I), re.compile(r"<\s*(?:#|decimal|time|long|name)\s*>", re.I)
_MAIL = re.compile(r"<\s*email\s*>", re.I)


# Words that name the collection or its mailbox owners. They say where a mail came from, not
# whether it is phishing, and were among the strongest features before they were removed.
_MARKERS = {
    "enron": re.compile(r"\b(?:enron|ect|hou|hpl|ena|vince|kaminski|louise|kitchen|shirley|daren|hourahead|westdesk)\b", re.I),
    "nazario": re.compile(r"\b(?:jose|monkey\.org|monkey|fredericksburg)\b", re.I),
    "spamassassin": re.compile(r"\bURL: |\bDate: (?=\d{4}|Not)"),
}


def digest(text):
    return hashlib.sha256(text.encode("utf-8", "replace")).hexdigest()


def is_degenerate(text):
    """Machine translation sometimes repeats one word many times."""
    words = text.split()
    return len(words) >= 8 and len(set(words)) / len(words) < 0.3


def join_spaced_urls(text):
    return _SPACED_URL.sub(lambda m: "http://" + m.group(1).replace(" ", ""), text)


def remove_markers(text, source):
    if source not in _MARKERS:
        return text
    out, last = [], 0
    for link in _URL.finditer(text):
        out += [_MARKERS[source].sub("", text[last:link.start()]), link.group()]
        last = link.end()
    return normalise("".join(out) + _MARKERS[source].sub("", text[last:]))


def fill_placeholders(text):
    """The SMS corpus hides values as <#> or <DECIMAL>. Use our own mask tokens for them."""
    return _MAIL.sub("<EMAIL>", _NUMBER.sub("<NUM>", _LINK.sub("<URL>", html.unescape(text))))


def opening_key(prepared, row):
    """Long messages with the same first 30 words are copies of one template."""
    words = prepared.split()
    return " ".join(words[:30]) if len(words) >= 30 else f"row {row}"


def copies_outside_first_split(d, column):
    """Rows whose value also appears in a more protected split (test, then val, stream, train)."""
    order = d.split.map({"test": 0, "val": 1, "stream": 2, "train": 3})
    return order != order.groupby(d[column]).transform("min")


def link_groups(groups, *keys):
    """Merge groups that share any key, so near-identical messages end up in one split."""
    parent = {}

    def find(x):
        while parent.setdefault(x, x) != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for column in keys:
        for group, key in zip(groups, column):
            parent[find(("key", key))] = find(("group", group))
    return [str(find(("group", g))[1]) for g in groups]


def assign_splits(data, stream=0.02, seed=SEED):
    """70/15/15 per stratum, whole groups only, after setting aside the live-sender share."""
    rng = np.random.default_rng(seed)
    names = ["stream", "train", "val", "test"]
    share = np.array([stream, *(np.array([0.70, 0.15, 0.15]) * (1 - stream))])
    sizes = data.groupby("group", sort=True).size()
    # A group's stratum is the one most of its rows belong to.
    pairs = data.groupby(["group", "stratum"], sort=True).size().sort_values(ascending=False, kind="stable")
    first = pairs.reset_index().drop_duplicates("group").set_index("group").stratum.sort_index()
    chosen = {}
    for _, members in first.groupby(first, sort=True):
        order = members.index[rng.permutation(len(members))]
        size = sizes[order].to_numpy()
        room = share * size.sum()
        big = size > 0.002 * size.sum()
        # Place big groups one by one where most room is left, then fill up with the small ones.
        for i in np.flatnonzero(big)[np.argsort(-size[big], kind="stable")]:
            split = int(room.argmax())
            chosen[order[i]] = names[split]
            room[split] -= size[i]
        room = room.clip(min=0)
        small, size = order[~big], size[~big]
        middle = (np.cumsum(size) - size / 2) / max(size.sum(), 1)
        edges = np.cumsum(room / max(room.sum(), 1))[:-1]
        chosen |= dict(zip(small, np.array(names)[np.searchsorted(edges, middle, side="right")]))
    return data.group.map(chosen)


def check_no_leak(data, columns):
    """Count the values found in more than one split; any at all stops the run (NFR-09)."""
    shared = {column: int((data.groupby(column).split.nunique() > 1).sum()) for column in columns}
    if any(shared.values()):
        raise ValueError(f"values in more than one split: {shared}")
    return shared


def latin_share(text):
    letters = [c for c in text[:2000] if c.isalpha()]
    return sum(c.isascii() for c in letters) / len(letters) if letters else 0


def arabic_share(text):
    letters = [c for c in re.sub("<[A-Z]+>", "", text) if c.isalpha()]
    return sum("\u0600" <= c <= "\u06ff" for c in letters) / len(letters) if letters else 0


class Counts:
    """Rows in, removed per rule, and out, for each source (FR-64)."""

    def __init__(self):
        self.data = {}

    def start(self, source, rows):
        self.data.setdefault(source, {"rows_in": 0, "rows_removed_by_rule": Counter()})["rows_in"] += int(rows)

    def drop(self, source, rule, rows):
        if rows:
            self.data[source]["rows_removed_by_rule"][rule] += int(rows)

    def finish(self, kept):
        manifest = read()
        for source, entry in self.data.items():
            manifest["sources"][source] |= {
                "rows_in": entry["rows_in"], "rows_removed_by_rule": dict(entry["rows_removed_by_rule"]),
                "rows_out": int(kept.get(source, 0))}
        write(manifest)


def load_mail(counts):
    frames = []
    for source, (name, label) in MAIL.items():
        d = pd.read_csv(raw(name))
        counts.start(source, len(d))
        counts.drop(source, "spam row, not phishing", (d.label != label).sum())
        d = d[d.label == label]
        body = d.body.fillna("").astype(str)
        if source in ("enron", "ling"):  # these two corpora put spaces around punctuation
            body = body.map(join_spaced_urls)
        text = body.map(lambda b: normalise(strip_reply(html_to_text(b)))[:MAX_CHARS])
        rows = pd.DataFrame({"text": text, "label": label, "lang": "en", "source": source,
                             "group": [f"{source}:{i}" for i in d.index]})
        bad = rows.text.map(latin_share) < 0.8
        counts.drop(source, "empty or not Latin script", bad.sum())
        frames.append(rows[~bad])
    return frames


def load_sms(counts):
    d = pd.read_csv(raw("sms_multilingual.csv"))
    words, letters = s2_translit.load()
    label = d.labels.map({"spam": 1, "ham": 0})
    if label.isna().any():
        raise ValueError("unexpected SMS label")
    group = [f"sms:{i}" for i in d.index]
    frames = []
    for lang, column in (("en", "text"), ("ur", "text_ur"), ("ar", "text_ar"), ("roman_ur", "text_ur")):
        text = d[column].fillna("").astype(str).map(fill_placeholders)
        counts.start("sms", len(d))
        bad = text.map(is_degenerate) if lang != "en" else pd.Series(False, index=d.index)
        counts.drop("sms", f"{lang}: translation repeats itself", bad.sum())
        if lang != "en":
            wrong = ~bad & (text.map(arabic_share) < 0.5)
            counts.drop("sms", f"{lang}: not translated", wrong.sum())
            bad |= wrong
        if lang == "roman_ur":
            text = text.map(lambda t: s2_translit.romanise(t, words, letters))
        rows = pd.DataFrame({"text": text.map(normalise), "label": label, "lang": lang, "source": "sms",
                             "group": group})
        empty = ~bad & (rows.text == "")
        counts.drop("sms", f"{lang}: empty", empty.sum())
        frames.append(rows[~bad & ~empty])
    return frames


def build_text(counts):
    d = pd.concat(load_mail(counts) + load_sms(counts), ignore_index=True)
    d["hash"] = d.text.map(digest)
    labels = d.groupby("hash").label.transform("nunique")
    conflict = labels > 1
    for source, n in d[conflict].source.value_counts().items():
        counts.drop(source, "same text with both labels", n)
    d = d[~conflict]
    # Link before removing duplicates, so translations of duplicate messages stay together.
    d["masked"] = d.text.map(prepare)
    d["opening"] = [opening_key(t, i) for i, t in enumerate(d.masked)]
    d["group"] = link_groups(d.group, d.masked, d.opening)
    repeated = d.duplicated("hash")
    for source, n in d[repeated].source.value_counts().items():
        counts.drop(source, "exact duplicate", n)
    d = d[~repeated].reset_index(drop=True)
    d["stratum"] = d.source + ":" + d.label.astype(str)
    d["split"] = assign_splits(d)
    check_no_leak(d, ["hash", "group", "masked", "opening"])

    # After the split, so that the splits do not depend on the marker list.
    d["text"] = [remove_markers(t, s) for t, s in zip(d.text, d.source)]
    d["hash"], d["masked"] = d.text.map(digest), d.text.map(prepare)
    d["opening"] = [opening_key(t, i) for i, t in enumerate(d.masked)]
    # A few messages are copies of each other now. They stay only in the most protected split.
    again = (d.text == "") | copies_outside_first_split(d, "masked") | copies_outside_first_split(d, "opening")
    for source, n in d[again].source.value_counts().items():
        counts.drop(source, "empty or a copy once corpus names are removed", n)
    d = d[~again].reset_index(drop=True)
    check_no_leak(d, ["hash", "group", "masked", "opening"])
    return d.drop(columns=["masked", "opening", "stratum"])


def common_crawl_urls():
    found = []
    for name in ("cc_wet_00000.warc.wet.gz", "cc_wet_00999.warc.wet.gz"):
        with gzip.open(raw(name)) as f:
            found += [line[17:].strip().decode("utf-8", "ignore") for line in f if line.startswith(b"WARC-Target-URI: ")]
    return found


def build_urls(counts, text):
    p = pd.read_parquet(raw("phiusiil_mirror.parquet"), columns=["phiusiil_url", "label_int"])
    counts.start("phiusiil", len(p))
    phishing = p[p.label_int == 0].phiusiil_url  # in PhiUSIIL 1 means legitimate, so it is inverted here
    homes = p[p.label_int == 1].phiusiil_url
    counts.drop("phiusiil", "safe homepages above the cap", max(0, len(homes) - SAFE_HOMEPAGES))
    homes = homes.sample(min(SAFE_HOMEPAGES, len(homes)), random_state=SEED)
    crawl = common_crawl_urls()
    counts.start("commoncrawl", len(crawl))
    safe_mail = text[(text.split == "train") & (text.label == 0) & (text.source != "sms")]
    mail = [u for t in safe_mail.text for u in extract_urls(t)]
    feed = raw("openphish_2026-12-28.txt").read_text(encoding="utf-8").split()
    counts.start("openphish", len(feed))
    d = pd.concat([
        pd.DataFrame({"url": phishing, "label": 1, "source": "phiusiil"}),
        pd.DataFrame({"url": homes, "label": 0, "source": "phiusiil"}),
        pd.DataFrame({"url": crawl, "label": 0, "source": "commoncrawl"}),
        pd.DataFrame({"url": mail, "label": 0, "source": "safe mail"}),
        pd.DataFrame({"url": feed, "label": 1, "source": "openphish"}),
    ], ignore_index=True)

    def drop(rows, rule):
        for source, n in d[rows].source.value_counts().items():
            if source in counts.data:
                counts.drop(source, rule, n)
        return d[~rows]

    d["url"] = d.url.astype(str).map(normalise)
    d = drop(~d.url.map(is_valid), "not a valid URL")
    d["hash"] = d.url.map(lambda u: digest(canonical(split_url(u))))
    d = drop(d.groupby("hash").label.transform("nunique") > 1, "same URL with both labels")
    locked = {digest(canonical(split_url(u))) for t in text[text.split != "train"].text for u in extract_urls(t)}
    d = drop(d.hash.isin(locked) & (d.source != "openphish"), "appears in a held-out message")
    d = drop(d.duplicated("hash"), "exact duplicate")
    d["group"] = d.url.map(registered_domain)
    recent = d.source == "openphish"
    old = d[~recent].reset_index(drop=True)
    old["stratum"] = old.label.astype(str) + ":" + old.source
    old["split"] = assign_splits(old, stream=0.0)
    check_no_leak(old, ["hash", "group"])
    return pd.concat([old.drop(columns="stratum"), d[recent].assign(split="temporal")], ignore_index=True)


def url_shapes(urls):
    """Share of links with a path, with www. and with https, to expose shortcuts (SPEC 4.4)."""
    d = urls.assign(path=urls.url.map(lambda u: split_url(u).rest != ""), www=urls.url.str.contains(r"://www\.", case=False),
                    https=urls.url.str.lower().str.startswith("https"), length=urls.url.str.len())
    table = d.groupby(["label", "source"])[["path", "www", "https", "length"]].mean()
    return {f"{label} {source}": {k: round(float(v), 3) for k, v in row.items()}
            for (label, source), row in table.iterrows()}


def main():
    counts = Counts()
    text = build_text(counts)
    urls = build_urls(counts, text)
    counts.finish(pd.concat([text.source, urls.source]).value_counts().to_dict())
    CLEAN.mkdir(exist_ok=True)
    text.to_parquet(CLEAN / "text.parquet")
    urls.to_parquet(CLEAN / "urls.parquet")

    text_table = text.groupby(["lang", "label", "split"]).size().unstack(fill_value=0)
    if (text_table[["train", "val", "test"]] == 0).any().any():
        raise ValueError("a language is missing a class in some split")
    report = {
        "text": {f"{lang}/{label}": {k: int(v) for k, v in row.items()} for (lang, label), row in text_table.iterrows()},
        "urls": {f"{label}": {k: int(v) for k, v in row.items()}
                 for label, row in urls.groupby(["label", "split"]).size().unstack(fill_value=0).iterrows()},
        "url_sources": {s: int(n) for s, n in urls.source.value_counts().items()},
        "shared_text": check_no_leak(text, ["hash", "group"]),
        "shared_urls": check_no_leak(urls[urls.split != "temporal"], ["hash", "group"]), "seed": SEED,
        # The newest links are kept apart by date, not by domain, so some use a domain seen in training.
        "temporal_links": int((urls.split == "temporal").sum()),
        "temporal_links_on_a_training_domain": int(
            urls[urls.split == "temporal"].group.isin(set(urls[urls.split == "train"].group)).sum()),
        "url_shape_by_source": url_shapes(urls),
    }
    (ROOT / "reports" / "data.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    print(text_table, urls.groupby(["label", "source", "split"]).size().unstack(fill_value=0), sep="\n\n")
    for name, s in read()["sources"].items():
        if "rows_in" in s:
            print(name, s["rows_in"], s["rows_removed_by_rule"], s["rows_out"])


if __name__ == "__main__":
    main()
