"""Train the text baselines and TF-IDF with logistic regression (SPEC 4.3, Table 4.17)."""
import json
import sys
import time
from itertools import product

import joblib
import numpy as np
import pandas as pd
import scipy.sparse as sp
from joblib import Parallel, delayed
from joblib.externals.loky import get_reusable_executor
from sklearn.feature_extraction.text import CountVectorizer, TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score
from sklearn.naive_bayes import MultinomialNB

from common import prepare
from evaluation import development, log
from inference import LinearText
from s1_manifest import ROOT

WORK = ROOT / "data" / "work"
WORDS = 50_000
WINDOW = 128
REPORT = ROOT / "reports" / "text.json"


def cell_weights(d):
    """Every language and label pair counts the same in total, so English does not dominate."""
    size = d.groupby(["lang", "label"]).label.transform("size")
    return (len(d) / (d.groupby(["lang", "label"]).ngroups * size)).to_numpy()


def word_vectorizer(top_n, kind=TfidfVectorizer, **options):
    return kind(token_pattern=r"\S+", lowercase=False, ngram_range=(1, top_n), min_df=2, max_features=WORDS, **options)


def char_vectorizer(size):
    return TfidfVectorizer(analyzer="char_wb", lowercase=False, ngram_range=(3, 5), min_df=2, max_features=size,
                           sublinear_tf=True, dtype=np.float32)


def fit(vectorizer, train, val):
    return vectorizer, vectorizer.fit_transform(train), vectorizer.transform(val)


def by_language(val, p):
    return {lang: round(float(average_precision_score(val.label[i], p[i])), 4)
            for lang, i in ((g, (val.lang == g).to_numpy()) for g in sorted(val.lang.unique()))}


def save(name, vectorizers, coef, intercept, vocabulary, p):
    folder = WORK / name
    folder.mkdir(parents=True, exist_ok=True)
    joblib.dump({"vectorizers": vectorizers, "coef": coef, "intercept": float(intercept), "vocabulary": vocabulary},
                folder / "text.joblib", compress=3)
    np.save(folder / "val.npy", p)


def rescore():
    """Give the released TF-IDF model its window and store the validation scores it then has.

    128 words was chosen on validation data. Without windows, 2,000 harmless words after a phishing
    message cut recall from 94% to 48%; with 128 it stays at 82%. The cost is about 0.006 PR-AUC."""
    file = WORK / "tfidf_lr" / "text.joblib"
    joblib.dump(joblib.load(file) | {"window": WINDOW}, file, compress=3)
    d = development(pd.read_parquet(ROOT / "data" / "clean" / "text.parquet"))
    val = d[d.split == "val"].reset_index(drop=True)
    p = LinearText(file.parent).probabilities(val.text)
    np.save(file.parent / "val.npy", p)
    score = round(float(average_precision_score(val.label, p)), 4)
    report = json.loads(REPORT.read_text(encoding="utf-8"))
    report |= {"window": WINDOW, "val_pr_auc": score, "by_language": by_language(val, p),
               "val_pr_auc_without_window": report.get("val_pr_auc_without_window", report["val_pr_auc"])}
    REPORT.write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding="utf-8")
    log(model="tfidf_lr", params=report["params"] | {"window": WINDOW}, val_pr_auc=score, by_language=by_language(val, p))
    print("with windows of", WINDOW, "words:", score, by_language(val, p))


def main():
    d = development(pd.read_parquet(ROOT / "data" / "clean" / "text.parquet"))
    train, val = d[d.split == "train"], d[d.split == "val"].reset_index(drop=True)
    weight = cell_weights(train)
    start = time.time()
    ready = Parallel(4)(delayed(prepare)(t) for t in pd.concat([train.text, val.text]))
    x, xv = ready[:len(train)], ready[len(train):]
    seen = CountVectorizer(token_pattern=r"\S+", lowercase=False, min_df=2, binary=True).fit(x)
    vocabulary = frozenset(t for t in seen.vocabulary_ if t[0] != "<")
    y, yv = train.label.to_numpy(), val.label.to_numpy()

    log(model="majority", params={}, val_pr_auc=round(float(yv.mean()), 4))
    counts, c, cv = fit(word_vectorizer(1, CountVectorizer), x, xv)
    best = None
    for alpha in (0.01, 0.1, 0.5, 1.0):
        model = MultinomialNB(alpha=alpha).fit(c, y, sample_weight=weight)
        p = model.predict_proba(cv)[:, 1]
        score = average_precision_score(yv, p)
        log(model="naive_bayes", params={"alpha": alpha}, val_pr_auc=round(score, 4), by_language=by_language(val, p))
        if best is None or score > best[0]:
            best = (score, alpha, model, p)
    nb = best[2]
    save("naive_bayes", [counts], nb.feature_log_prob_[1] - nb.feature_log_prob_[0],
         nb.class_log_prior_[1] - nb.class_log_prior_[0], vocabulary, best[3])
    print("naive bayes", best[1], round(best[0], 4), by_language(val, best[3]), flush=True)

    options = [word_vectorizer(1, sublinear_tf=True, dtype=np.float32), word_vectorizer(2, sublinear_tf=True, dtype=np.float32),
               char_vectorizer(50_000), char_vectorizer(100_000)]
    cache = WORK / "text_features.joblib"  # lets a stopped run continue; removed at the end
    if not cache.exists() or cache.stat().st_mtime < (ROOT / "data" / "clean" / "text.parquet").stat().st_mtime:
        joblib.dump(Parallel(2)(delayed(fit)(v, x, xv) for v in options), cache)
        get_reusable_executor().shutdown()  # the workers hold several GB
    w1, w2, c50, c100 = joblib.load(cache)
    print("features ready", round(time.time() - start), "s", flush=True)
    grids = {(n, size): (w, ch) for (n, w), (size, ch) in product([(1, w1), (2, w2)], [(50_000, c50), (100_000, c100)])}
    best = None
    for (n, size), (w, ch) in grids.items():
        a, av = sp.hstack([w[1], ch[1]], format="csr"), sp.hstack([w[2], ch[2]], format="csr")

        def one(strength):
            # lbfgs reads the matrix in place. liblinear copies it for every fit and ran out of memory.
            model = LogisticRegression(C=strength, solver="lbfgs", max_iter=1000)
            model.fit(a, y, sample_weight=weight)
            return strength, model, model.predict_proba(av)[:, 1]

        for strength, model, p in Parallel(2, prefer="threads")(delayed(one)(s) for s in (0.01, 0.1, 1, 10)):
            score = average_precision_score(yv, p)
            params = {"C": strength, "word_ngrams": n, "char_features": size}
            log(model="tfidf_lr", params=params, val_pr_auc=round(score, 4), by_language=by_language(val, p))
            print(params, round(score, 4), by_language(val, p), round(time.time() - start), "s", flush=True)
            if best is None or score > best[0]:
                best = (score, params, model, p, [w[0], ch[0]])
    score, params, model, p, vectorizers = best
    save("tfidf_lr", vectorizers, model.coef_[0], model.intercept_[0], vocabulary, p)
    names = np.concatenate([v.get_feature_names_out() for v in vectorizers])
    order = np.argsort(model.coef_[0])
    report = {"params": params, "naive_bayes_params": {"alpha": nb.alpha}, "val_pr_auc": round(score, 4), "by_language": by_language(val, p),
              "vocabulary": len(vocabulary), "seconds": round(time.time() - start),
              "strongest_malicious": [str(names[i]) for i in order[::-1][:80]],
              "strongest_legitimate": [str(names[i]) for i in order[:80]]}
    REPORT.write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding="utf-8")
    rescore()
    cache.unlink()


if __name__ == "__main__":
    rescore() if "--rescore" in sys.argv else main()
