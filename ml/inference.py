"""Load trained models and score with them. Used by the training scripts and by the API."""
import json
from pathlib import Path

import joblib
import numpy as np
import scipy.sparse as sp
import xgboost as xgb

from common import extract_urls, letters_only, prepare
from evaluation import calibrate
from urlfeat import NAMES, features, split_url

MAX_URLS = 20


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


class LinearText:
    """TF-IDF (or word counts) with a linear model: logistic regression or Naive Bayes."""

    def __init__(self, folder):
        # joblib can run code, so callers must check the file hash first (FR-58).
        saved = joblib.load(Path(folder) / "text.joblib")
        self.vectorizers, self.coef, self.intercept = saved["vectorizers"], saved["coef"], saved["intercept"]
        self.vocabulary = saved["vocabulary"]
        self.names = np.concatenate([v.get_feature_names_out() for v in self.vectorizers])

    def _matrix(self, texts):
        ready = [prepare(t) for t in texts]
        return sp.hstack([v.transform(ready) for v in self.vectorizers], format="csr")

    def probabilities(self, texts):
        return 1 / (1 + np.exp(-np.clip(self._matrix(texts) @ self.coef + self.intercept, -500, 500)))

    def reasons(self, text, count=3):
        """n-grams that pushed the score up most: coefficient times value (FR-56)."""
        row = self._matrix([text])
        push = row.data * self.coef[row.indices]
        found = []
        for i in np.argsort(-push):
            name = " ".join(self.names[row.indices[i]].split())
            if push[i] <= 0 or len(found) == count:
                break
            # Skip fragments of something already listed.
            if len(name) > 2 and not any(name in f or f in name for f in found):
                found.append(name)
        return found


class TextCNNText:
    def __init__(self, folder):
        from textcnn import load  # torch is slow to import, so only when this model is used
        self.net, self.index, self.config = load(folder)
        self.vocabulary = frozenset(self.index)

    def probabilities(self, texts):
        from textcnn import window_scores
        return np.array([max(window_scores(self.net, self.index, prepare(t))) for t in texts])

    def reasons(self, text, count=3):
        from textcnn import top_ngrams
        return top_ngrams(self.net, self.index, prepare(text), count)


TEXT_MODELS = {"tfidf_lr": LinearText, "naive_bayes": LinearText, "textcnn": TextCNNText}


class TextBranch:
    def __init__(self, folder, config):
        self.model = TEXT_MODELS[config["kind"]](folder)
        self.config = config

    def known(self, text):
        """Unknown-word rate and number of known words (FR-54)."""
        words = [t for t in prepare(text).split() if t[0] != "<"]
        known = sum(w in self.model.vocabulary for w in words)
        return 1 - known / len(words) if words else 1.0, known

    def scores(self, texts):
        return calibrate(self.config["calibrator"], self.model.probabilities(texts))

    def score(self, text):
        unknown, known = self.known(text)
        return {"score": round(float(self.scores([text])[0]), 4), "reasons": self.model.reasons(text),
                "low_confidence": unknown > self.config["oov_limit"] or known < self.config["min_known_words"]}


class UrlBranch:
    def __init__(self, folder, config):
        self.config = config
        self.columns = [NAMES.index(n) for n in config["features"]]
        self.keywords = frozenset(config["keywords"])
        self.booster = xgb.Booster()
        self.booster.load_model(str(Path(folder) / "url.json"))
        self.booster.set_param({"nthread": 1})

    def matrix(self, urls):
        rows = np.array([features(u, self.keywords) for u in urls], dtype=float)[:, self.columns]
        return xgb.DMatrix(rows, feature_names=self.config["features"])

    def scores(self, urls):
        if not len(urls):
            return np.array([])
        return calibrate(self.config["calibrator"], self.booster.predict(self.matrix(urls)))

    def score(self, urls):
        """Highest single-link score and the features behind it (FR-38, FR-56)."""
        if not urls:
            return {"score": None, "reasons": []}
        matrix = self.matrix(urls)
        each = calibrate(self.config["calibrator"], self.booster.predict(matrix))
        worst = int(np.argmax(each))
        push = self.booster.predict(matrix.slice([worst]), pred_contribs=True)[0][:-1]
        reasons = [self.config["features"][i] for i in np.argsort(-push)[:3] if push[i] > 0.05]
        return {"score": round(float(each[worst]), 4), "reasons": reasons}


class LanguageDetector:
    def __init__(self, folder, config):
        saved = joblib.load(Path(folder) / "langid.joblib")
        self.vectorizer, self.model, self.limit = saved["vectorizer"], saved["model"], config["limit"]

    def probabilities(self, texts):
        return self.model.predict_proba(self.vectorizer.transform([letters_only(t) for t in texts]))

    def score(self, text):
        if not letters_only(text):
            return {"language": "other", "confidence": 0.0, "low_confidence": True}
        p = self.probabilities([text])[0]
        best = int(p.argmax())
        language = str(self.model.classes_[best])
        return {"language": language, "confidence": round(float(p[best]), 4),
                "low_confidence": language == "other" or p[best] < self.limit}


def collect_urls(message, urls=()):
    """Submitted links plus those in the message, without repeats, first 20 (BR-14, FR-26)."""
    found = dict.fromkeys(urls)
    for url in extract_urls(message):
        if len(found) > MAX_URLS:
            break
        # A bare "http://" in the text is not a link. Anything with a host is scored, however odd.
        if url not in found and any(c.isalnum() for c in split_url(url).host):
            found[url] = None
    return list(found)[:MAX_URLS], len(found) > MAX_URLS


def composite(text_scores, url_scores, w_nlp=0.5, w_url=0.5):
    """BR-01. url_scores holds None or NaN where a message has no link."""
    t = np.asarray(text_scores, dtype=float)
    u = np.array([np.nan if s is None else s for s in url_scores], dtype=float)
    return np.where(np.isnan(u), t, w_nlp * t + w_url * np.nan_to_num(u))
