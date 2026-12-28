"""Load trained models and score with them. Used by the training scripts and by the API."""
import json
from pathlib import Path

import joblib
import numpy as np
import scipy.sparse as sp
import xgboost as xgb

import textcnn_numpy
from common import extract_urls, letters_only, normalise, prepare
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
        self.vocabulary, self.window = saved["vocabulary"], saved.get("window")
        self.names = np.concatenate([v.get_feature_names_out() for v in self.vectorizers])

    def _parts(self, text):
        """The whole message, or overlapping windows if it is long. The highest window counts, so
        harmless padding cannot dilute a phishing part (FR-34, BR-06)."""
        words = prepare(text).split()
        if not self.window or len(words) <= self.window:
            return [" ".join(words)]
        last = len(words) - self.window
        return [" ".join(words[s: s + self.window]) for s in [*range(0, last, self.window * 7 // 8), last]]

    def _matrix(self, ready):
        return sp.hstack([v.transform(ready) for v in self.vectorizers], format="csr")

    def probabilities(self, texts):
        parts = [self._parts(t) for t in texts]
        owner = np.repeat(np.arange(len(parts)), [len(p) for p in parts])
        logit = self._matrix([w for p in parts for w in p]) @ self.coef + self.intercept
        best = np.full(len(parts), -np.inf)
        np.maximum.at(best, owner, logit)
        return 1 / (1 + np.exp(-np.clip(best, -500, 500)))

    def reasons(self, text, count=3):
        """n-grams that pushed the score up most: coefficient times value (FR-56)."""
        rows = self._matrix(self._parts(text))
        row = rows[int(np.argmax(rows @ self.coef))]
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
        self.net, self.index, self.config = textcnn_numpy.load(folder)
        self.vocabulary = frozenset(self.index)

    def probabilities(self, texts):
        return np.array([max(textcnn_numpy.window_scores(self.net, self.index, prepare(t))) for t in texts])

    def reasons(self, text, count=3):
        return textcnn_numpy.top_ngrams(self.net, self.index, prepare(text), count)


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

    def unsure(self, text):
        unknown, known = self.known(text)
        return unknown > self.config["oov_limit"] or known < self.config["min_known_words"]

    def score(self, text):
        return {"score": round(float(self.scores([text])[0]), 4), "reasons": self.model.reasons(text),
                "low_confidence": self.unsure(text)}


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

    def highest(self, groups):
        """score()["score"] for many messages at once; None where a message has no link."""
        flat = np.round(self.scores([u for group in groups for u in group]), 4).tolist()
        out, start = [], 0
        for group in groups:
            out.append(max(flat[start: start + len(group)]) if group else None)
            start += len(group)
        return out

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


# More characters that show nothing, which normalise() keeps. They are only dropped here, to find links, so the
# text model still reads what it was trained on. None of the 61,881 dataset messages has one: no result changes.
_UNSEEN = dict.fromkeys([0x17B4, 0x17B5, *range(0x180B, 0x1810), 0x2065, 0x2800, *range(0xFFF0, 0xFFF9), *range(0xE0000, 0xE1000)])


def collect_urls(message, urls=()):
    """Submitted links plus those in the message, without repeats, first 20 (BR-14, FR-26)."""
    found = dict.fromkeys(urls)
    # Cleaned first, or one invisible character inside "http" hides the link and the message can come out as Safe.
    for url in extract_urls(normalise(message.translate(_UNSEEN))):
        if len(found) > MAX_URLS:
            break
        # A bare "http://" in the text is not a link. Anything with a host is scored, however odd.
        if url not in found and any(c.isalnum() for c in split_url(url).host):
            found[url] = None
    return list(found)[:MAX_URLS], len(found) > MAX_URLS


def decide(composite, malicious, suspicious, low_confidence, urls_truncated):
    """BR-02, BR-03 and BR-19. A score equal to the Malicious threshold is not Malicious."""
    if composite > malicious:
        return "Malicious"
    if composite >= suspicious or low_confidence or urls_truncated:
        return "Suspicious"
    return "Safe"


def verdicts(texts, text, url, detector, limits):
    """What the app would answer for each message, from the same parts and rules as the API."""
    import pandas as pd  # not installed with the API
    nlp, links = np.round(text.scores(texts), 4), [collect_urls(t) for t in texts]
    url_scores = url.highest([found for found, _ in links])
    final = composite(nlp, url_scores, limits["w_nlp"], limits["w_url"])
    p = detector.probabilities(texts)
    unsure = (detector.model.classes_[p.argmax(1)] == "other") | (p.max(1) < detector.limit)
    low = [bool(u) or text.unsure(t) or not letters_only(t) for t, u in zip(texts, unsure)]
    words = [decide(c, limits["malicious"], limits["suspicious"], lo, more) for c, lo, (_, more) in zip(final, low, links)]
    return pd.DataFrame({"text": nlp, "url": pd.Series(url_scores, dtype=float), "composite": final, "low_confidence": low, "verdict": words})


def composite(text_scores, url_scores, w_nlp=0.5, w_url=0.5):
    """BR-01, to 4 decimals. url_scores holds None or NaN where a message has no link."""
    t = np.asarray(text_scores, dtype=float)
    u = np.array([np.nan if s is None else s for s in url_scores], dtype=float)
    return np.round(np.where(np.isnan(u), t, w_nlp * t + w_url * np.nan_to_num(u)), 4)
