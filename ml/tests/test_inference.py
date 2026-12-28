from pathlib import Path

import pytest

import inference as i


def test_submitted_links_come_first_and_repeats_are_dropped():
    assert i.collect_urls("see http://b.test and http://a.test", ["http://a.test"]) == (["http://a.test", "http://b.test"], False)


def test_text_that_only_looks_like_a_link_is_skipped():
    assert i.collect_urls("go to http:// or http://)/ now") == ([], False)


@pytest.mark.parametrize("written", ["ht\u200btp://bad.test/login", "h\u00adttp://bad.test/login", "\uff48\uff54\uff54\uff50://bad.test/login",
                                     "http:/\u2060/bad.test/login", "ww\u200dw.bad.test/login",
                                     "ht\u2800tp://bad.test/login", "ht\u17b4tp://bad.test/login", "ht\u180btp://bad.test/login",
                                     "ht\ufff0tp://bad.test/login", "ht\U000e0002tp://bad.test/login"])
def test_a_link_cannot_hide_behind_invisible_or_wide_letters(written):
    found, _ = i.collect_urls(f"open {written} today")
    assert len(found) == 1 and "bad.test/login" in found[0]


def test_exactly_twenty_links_are_not_truncated():
    text = " ".join(f"http://s{n}.test" for n in range(20))
    assert i.collect_urls(text)[1] is False
    assert i.collect_urls(text + " http://more.test")[1] is True


def test_composite_uses_the_text_score_alone_without_links():
    assert i.composite([0.8, 0.8], [None, 0.2]).tolist() == [0.8, 0.5]


def test_many_messages_at_once_score_like_one_at_a_time():
    folder = Path(__file__).parents[2] / "models"
    if not (folder / "manifest.json").exists():
        pytest.skip("no released models")
    config = i.read_json(folder / "manifest.json")
    url = i.UrlBranch(folder, config["url"])
    groups = [["http://a.test/login", "https://www.example.com"], [], ["http://10.0.0.1/x"]]
    assert url.highest(groups) == [url.score(g)["score"] for g in groups]


@pytest.fixture
def small_model(tmp_path):
    """A tiny real TF-IDF model, trained here on made-up words."""
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    import joblib
    texts = ["win cash prize now", "claim cash prize", "lunch at noon", "notes from the meeting"] * 5
    v = TfidfVectorizer(token_pattern=r"\S+", lowercase=False).fit(texts)
    m = LogisticRegression(C=100).fit(v.transform(texts), [1, 1, 0, 0] * 5)
    joblib.dump({"vectorizers": [v], "coef": m.coef_[0], "intercept": float(m.intercept_[0]), "window": 10,
                 "vocabulary": frozenset(v.vocabulary_)}, tmp_path / "text.joblib")
    return i.LinearText(tmp_path), v, m


def test_short_text_scores_like_scikit_learn(small_model):
    model, v, m = small_model
    assert model.probabilities(["Win CASH now"])[0] == pytest.approx(m.predict_proba(v.transform(["win cash now"]))[0, 1])


def test_padding_cannot_hide_a_phishing_part(small_model):
    model, *_ = small_model
    model.window = 4
    phishing, filler = "win cash prize now", " notes from the meeting" * 50
    whole = model.probabilities([phishing])[0]
    assert model.probabilities([phishing + filler])[0] == pytest.approx(whole) and whole > 0.5
    assert model.probabilities([filler + " " + phishing])[0] == pytest.approx(whole)  # the last window reaches the end
    padded = phishing + filler
    assert set(model.reasons(padded)) <= {"win", "cash", "prize", "now"} and model.reasons(padded)


def test_reasons_are_the_largest_coefficient_times_value(small_model):
    model, v, m = small_model
    row = v.transform(["claim cash prize"]).toarray()[0] * m.coef_[0]
    names = list(v.get_feature_names_out())
    pushes = [row[names.index(r)] for r in model.reasons("claim cash prize")]
    assert len(pushes) == 3 and pushes == sorted(pushes, reverse=True) and pushes[0] == row.max()


def test_empty_text_has_a_score_and_no_reasons(small_model):
    model, *_ = small_model
    assert 0 <= model.probabilities([""])[0] <= 1 and model.reasons("") == []
