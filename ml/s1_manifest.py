"""Record every dataset file with source, licence and hash (FR-63).

Other scripts open raw files only through raw(), which refuses files that are not
listed or whose content has changed.
"""
import hashlib
import json
import stat
import sys
from pathlib import Path

ROOT = Path(__file__).parent
RAW = ROOT / "data" / "raw"
MANIFEST = ROOT / "data" / "manifest.json"

HF = "https://huggingface.co/datasets/"
ZENODO = ("https://zenodo.org/records/8339691", "CC BY 4.0")
SOURCES = {
    "sms": ("SMS Spam Multilingual Collection", HF + "dbarbedillo/SMS_Spam_Multilingual_Collection_Dataset",
            "GPL (tag on the dataset page)", ["sms_multilingual.csv"]),
    "langid": ("papluca language-identification", HF + "papluca/language-identification",
               "No licence stated on the dataset page",
               ["langid_train.csv", "langid_valid.csv", "langid_test.csv"]),
    "rup": ("Roman-Urdu-Parl-split (first 120 MB of the training file)", HF + "Mavkif/Roman-Urdu-Parl-split",
            "Apache-2.0", ["rup_train_part.csv", "rup_test.csv"]),
    "nazario": ("Nazario phishing mail, curated by Champa et al.", *ZENODO, ["Nazario.csv"]),
    "nigerian": ("Nigerian fraud mail, curated by Champa et al.", *ZENODO, ["Nigerian_Fraud.csv"]),
    "spamassassin": ("SpamAssassin, curated by Champa et al.", *ZENODO, ["SpamAssasin.csv"]),
    "enron": ("Enron, curated by Champa et al.", *ZENODO, ["Enron.csv"]),
    "ling": ("Ling-Spam, curated by Champa et al.", *ZENODO, ["Ling.csv"]),
    "ceas": ("CEAS 2008, curated by Champa et al.", *ZENODO, ["CEAS_08.csv"]),
    "phiusiil": ("PhiUSIIL phishing URLs, from the it4lia mirror. UCI's server was too slow; the "
                 "comparison with the official file is in ml/reports/mirror_check.json",
                 HF + "it4lia/PhiUSIIL_cleaned", "CC BY 4.0", ["phiusiil_mirror.parquet"]),
    "openphish": ("OpenPhish community feed", "https://openphish.com/feed.txt",
                  "Free for non-commercial academic use", ["openphish_2026-12-28.txt"]),
    "commoncrawl": ("Common Crawl CC-MAIN-2026-51, page addresses from 2 WET files",
                    "https://data.commoncrawl.org/crawl-data/CC-MAIN-2026-51/",
                    "Common Crawl terms of use", ["cc_wet_00000.warc.wet.gz", "cc_wet_00999.warc.wet.gz"]),
    "real_roman_urdu": ("Real Roman Urdu messages collected by the team (test only)", "collected by the team",
                        "Private, not shared", ["real_roman_urdu.csv"]),
}


def sha256(path):
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def read():
    return json.loads(MANIFEST.read_text(encoding="utf-8"))


def write(manifest):
    MANIFEST.write_text(json.dumps(manifest, indent=1, ensure_ascii=False), encoding="utf-8")


def raw(name):
    """Path of a raw file, only if it is listed and unchanged."""
    for source in read()["sources"].values():
        for file in source["files"]:
            if file["name"] == name:
                if sha256(RAW / name) != file["sha256"]:
                    raise ValueError(f"{name} changed since it was registered")
                return RAW / name
    raise ValueError(f"{name} is not in the dataset manifest")


def main():
    old = read()["sources"] if MANIFEST.exists() else {}
    known = {f["name"]: f["sha256"] for s in old.values() for f in s["files"]}
    for name in (n for *_, names in SOURCES.values() for n in names):
        # The team fills real_roman_urdu.csv by hand, so only that file may change.
        if name == "real_roman_urdu.csv":
            continue
        if known.get(name, sha256(RAW / name)) != sha256(RAW / name) and "--accept-changes" not in sys.argv:
            raise SystemExit(f"{name} changed since it was registered. Check it, then use --accept-changes")
        (RAW / name).chmod(stat.S_IREAD)
    sources = {}
    for key, (title, url, licence, names) in SOURCES.items():
        counts = {k: v for k, v in old.get(key, {}).items() if k.startswith("rows_")}
        sources[key] = {
            "id": key, "title": title, "source_url": url, "licence": licence, "access_date": "2026-12-28",
            "files": [{"name": n, "sha256": sha256(RAW / n), "bytes": (RAW / n).stat().st_size} for n in names],
        } | counts
    write({"sources": sources})
    print(len(sources), "sources,", sum(len(s["files"]) for s in sources.values()), "files registered")


if __name__ == "__main__":
    main()
