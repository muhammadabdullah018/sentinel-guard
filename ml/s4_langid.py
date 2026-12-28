"""Train the language detector: character n-grams with logistic regression (SPEC 4.2)."""
import json

import joblib
import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report

from common import SEED, letters_only
from evaluation import development, log
from s1_manifest import ROOT, raw
from s2_translit import read_pairs

WORK = ROOT / "data" / "work"
LANGUAGES = ["en", "ur", "roman_ur", "ar"]
PER_CLASS = {"train": 5000, "val": 700}


def papluca(split):
    d = pd.read_csv(raw({"train": "langid_train.csv", "val": "langid_valid.csv", "test": "langid_test.csv"}[split]))
    d["lang"] = d.labels.where(d.labels.isin(["en", "ur", "ar"]), "other")
    return d[["text", "lang"]].assign(origin="papluca")


def roman(split):
    if split == "test":
        rows = [r for _, r in read_pairs("rup_test.csv")]
    else:
        rows = [r for _, r in read_pairs("rup_train_part.csv")]
        rows = rows[-20_000:] if split == "val" else rows[:-20_000]
    d = pd.DataFrame({"text": pd.Series(rows).drop_duplicates()})
    d = d[d.text.str.split().str.len() >= 3]
    return d.sample(min(len(d), 5000), random_state=SEED).assign(lang="roman_ur", origin="roman-urdu-parl")


def messages(split, text):
    return text[text.split == split][["text", "lang"]].assign(origin="messages")


def snippets(d, rng):
    """Short pieces of 3 to 12 words, because scanned messages are often short."""
    out = []
    for t in d.text:
        words = t.split()
        size = int(rng.integers(3, 13))
        start = int(rng.integers(0, max(1, len(words) - size + 1)))
        out.append(" ".join(words[start:start + size]))
    return d.assign(text=out, origin=d.origin + " (short)")


def build(split, text):
    rng = np.random.default_rng(SEED)
    parts = []
    for d in (papluca(split), roman(split), messages(split, text)):
        for lang, rows in d.groupby("lang"):
            cap = PER_CLASS["train" if split == "train" else "val"] * (3 if lang == "other" else 1)
            parts.append(rows.sample(min(len(rows), cap), random_state=SEED))
    d = pd.concat(parts, ignore_index=True)
    d = pd.concat([d, snippets(d, rng)], ignore_index=True)
    d["text"] = d.text.map(letters_only)
    return d[d.text != ""].drop_duplicates(["text", "lang"])


def main():
    WORK.mkdir(parents=True, exist_ok=True)
    text = development(pd.read_parquet(ROOT / "data" / "clean" / "text.parquet"))
    train, val = build("train", text), build("val", text)
    val = val[~val.text.isin(set(train.text))]
    vectorizer = TfidfVectorizer(analyzer="char_wb", ngram_range=(1, 4), max_features=100_000, min_df=2,
                                 sublinear_tf=True, lowercase=False, dtype=np.float32)
    x, xv = vectorizer.fit_transform(train.text), vectorizer.transform(val.text)
    best = None
    for c in (1, 10):
        model = LogisticRegression(C=c, class_weight="balanced", max_iter=300).fit(x, train.lang)
        p = model.predict_proba(xv)
        macro = classification_report(val.lang, model.classes_[p.argmax(1)], output_dict=True)["macro avg"]["f1-score"]
        log(model="langid", params={"C": c}, val_macro_f1=round(macro, 4))
        if best is None or macro > best[0]:
            best = (macro, c, model, p)
    macro, c, model, p = best
    guess, top = model.classes_[p.argmax(1)], p.max(1)
    supported = val.lang.isin(LANGUAGES).to_numpy()
    # Flag at most 2% of the messages it already reads correctly.
    limit = float(np.quantile(top[supported & (guess == val.lang)], 0.02))
    short = val.origin.str.contains("short").to_numpy()
    table = classification_report(val.lang, guess, output_dict=True)
    report = {
        "C": c, "features": len(vectorizer.vocabulary_), "train_rows": len(train), "val_rows": len(val),
        "val_macro_f1": round(macro, 4), "limit": round(limit, 4),
        "val_by_language": {k: {m: round(table[k][m], 4) for m in ("precision", "recall", "f1-score", "support")}
                            for k in model.classes_},
        "val_accuracy_short_text": round(float((guess == val.lang)[short].mean()), 4),
        "val_accuracy_full_text": round(float((guess == val.lang)[~short].mean()), 4),
        "val_accuracy_by_origin": {o: round(float(v), 4) for o, v in (guess == val.lang).groupby(val.origin).mean().items()},
        "val_other_flagged_low_confidence": round(float(((guess == "other") | (top < limit))[(val.lang == "other").to_numpy()].mean()), 4),
    }
    joblib.dump({"vectorizer": vectorizer, "model": model}, WORK / "langid.joblib", compress=3)
    (ROOT / "reports" / "langid.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
