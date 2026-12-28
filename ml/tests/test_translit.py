import s2_translit as t

LETTERS = {"بابا": "baba", "با": "ba", "ماما": "mama", "ما": "ma", "کام": "kam", "یہ": "yeh", "ہم": "hum",
           "یم": "yam", "کب": "kab", "کم": "kam", "ہما": "huma", "یاما": "yama"}


def test_unequal_pairs_are_ignored():
    forms = t.count_forms([("کیا حال", "kya haal"), ("کیا ہے", "zzz")])
    assert forms["حال"] == {"haal": 1} and "ہے" not in forms


def test_unknown_word_uses_learned_characters():
    chars = t.best_letters(t.learn_letters(LETTERS))
    assert t.romanise("بام", {}, chars) == "bam"


def test_impossible_spelling_loses_to_a_rarer_possible_one():
    letters = t.learn_letters(LETTERS)
    forms = t.count_forms([("یہ", "kab")] * 50 + [("یہ", "yeh")] * 3 + [("کب", "kab")] * 40)
    assert t.choose_words(forms, letters)["یہ"] == "yeh"


def test_spelling_that_belongs_to_another_word_is_dropped():
    letters = t.learn_letters(LETTERS)
    forms = t.count_forms([("یہ", "kab")] * 50 + [("کب", "kab")] * 40)
    assert t.choose_words(forms, letters) == {"کب": "kab"}


def test_latin_numbers_and_urdu_punctuation_survive():
    assert t.romanise("کیا free 50؟ ہاں۔", {"کیا": "kya", "ہاں": "haan"}, {}) == "kya free 50? haan."


def test_odd_spelling_is_kept_when_no_other_word_owns_it():
    letters = t.learn_letters(LETTERS)
    assert t.choose_words(t.count_forms([("کب", "phzz")] * 5), letters)["کب"] == "phzz"
