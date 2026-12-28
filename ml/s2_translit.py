"""Learn Urdu to Roman Urdu spelling from Roman-Urdu-Parl. Used to build data, not at run time."""
import csv
import json
import math
import re
from collections import Counter, defaultdict

from s1_manifest import ROOT, raw

OUT = ROOT / "data" / "clean" / "translit.json"
_WORD = re.compile(r"[\u0600-\u06ff]*[\u0621-\u06d3][\u0600-\u06ff]*")
_PUNCT = str.maketrans({"۔": ".", "،": ",", "؟": "?", "؛": ";"} | {chr(0x6F0 + i): str(i) for i in range(10)}
                       | {chr(0x660 + i): str(i) for i in range(10)})


MAX_COST = 2.3  # mean -log(share) per letter


def count_forms(pairs):
    """Align sentences with equal word counts by position and count each word's Roman forms."""
    seen = defaultdict(Counter)
    for urdu, roman in pairs:
        u, r = urdu.split(), roman.lower().split()
        if len(u) == len(r):
            for a, b in zip(u, r):
                seen[a][b] += 1
    return {w: forms for w, forms in seen.items() if _WORD.fullmatch(w)}


def _align(word, roman, cost):
    """Cheapest way to give each Urdu letter 0 to 3 Roman letters, in order."""
    best = {0: (0.0, [])}
    for i, letter in enumerate(word):
        left, following = len(word) - i - 1, {}
        for start, (total, path) in best.items():
            for size in range(4):
                end = start + size
                if end > len(roman) or len(roman) - end > 3 * left:
                    continue
                piece = roman[start:end]
                score = total + cost(letter, piece)
                if end not in following or score < following[end][0]:
                    following[end] = (score, path + [piece])
        best = following
    return best.get(len(roman), (0, None))[1]


def learn_letters(words, rounds=4):
    """For each Urdu letter, how often it produces each Roman piece. Every word counts once."""
    counts = {}

    def cost(letter, piece):
        seen = counts.get(letter)
        # Before the first round, prefer one letter for one letter.
        return abs(len(piece) - 1) if not seen else -math.log(_share(seen, piece))

    for _ in range(rounds):
        fresh = defaultdict(Counter)
        for word, roman in words.items():
            for letter, piece in zip(word, _align(word, roman, cost) or []):
                fresh[letter][piece] += 1
        counts = fresh
    return counts


def _share(seen, piece):
    return max(seen[piece] / seen.total(), 0.001)


def best_letters(letters):
    return {letter: pieces.most_common(1)[0][0] for letter, pieces in letters.items()}


def plausible(word, roman, letters):
    """Can this spelling come from these letters? The corpus writes some common words wrongly,
    for example "ki" for the word pronounced "yeh"."""
    def cost(letter, piece):
        return -math.log(_share(letters[letter], piece)) if letter in letters else 0

    pieces = _align(word, roman, cost)
    return bool(pieces) and sum(map(cost, word, pieces)) / len(word) < MAX_COST


def choose_words(forms, letters):
    """The commonest form of each word that is plausible, or odd but not borrowed.

    A form is borrowed when it fits the letters of another word that is common enough to be
    its real owner. "phone" fits no Urdu word better than its own, so it stays."""
    options = {w: [(f, n, plausible(w, f, letters)) for f, n in seen.most_common(8) if f.isascii()]
               for w, seen in forms.items()}
    owner = Counter()
    for seen in options.values():
        for form, count, fits in seen:
            if fits:
                owner[form] = max(owner[form], count)
    chosen = {}
    for word, seen in options.items():
        form = next((f for f, n, fits in seen if fits or owner[f] < 0.05 * n), None)
        if form:
            chosen[word] = form
    return chosen


def romanise(text, words, chars):
    def one(match):
        word = match.group()
        return words.get(word) or "".join(chars.get(c, "") for c in word)

    return _WORD.sub(one, text.translate(_PUNCT))


def load():
    data = json.loads(OUT.read_text(encoding="utf-8"))
    return data["words"], data["chars"]


def read_pairs(name, limit=None):
    with open(raw(name), encoding="utf-8", errors="ignore", newline="") as f:
        rows = csv.reader(f)
        next(rows)
        pairs = [(r[0], r[1]) for r in rows if len(r) == 2]
    return pairs[:-1] if name == "rup_train_part.csv" else pairs  # its last line is cut off


def main():
    train = read_pairs("rup_train_part.csv")
    forms = count_forms(train)
    common = sorted(forms, key=lambda w: -forms[w].total())[:12_000]
    top = {w: forms[w].most_common(1)[0][0] for w in common if len(w) > 1}
    letters = learn_letters({w: r for w, r in top.items() if r.isascii()})
    words, chars = choose_words(forms, letters), best_letters(letters)
    replaced = sum(words.get(w) != f.most_common(1)[0][0] for w, f in forms.items())
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"words": words, "chars": chars}, ensure_ascii=False), encoding="utf-8")

    train_sentences = {u for u, _ in train}
    right = total = unknown = unknown_right = sound = sound_right = 0
    samples = []
    for urdu, roman in read_pairs("rup_test.csv"):
        u, r = urdu.split(), roman.lower().split()
        if len(u) != len(r) or urdu in train_sentences:
            continue
        for a, b in zip(u, r):
            if _WORD.fullmatch(a):
                hit = romanise(a, words, chars) == b
                total += 1
                right += hit
                if plausible(a, b, letters):
                    sound += 1
                    sound_right += hit
                if a not in words:
                    unknown += 1
                    unknown_right += hit
        samples.append((urdu, romanise(urdu, words, chars), roman))
    report = {"training_pairs": len(train), "words_learned": len(words), "letters_learned": len(chars),
              "corpus_spellings_rejected": replaced,
              "test_words": total, "word_accuracy": round(right / total, 4), 
              "plausible_reference_words": sound, "accuracy_on_plausible_references": round(sound_right / sound, 4),
              "unknown_words": unknown,
              "unknown_word_accuracy": round(unknown_right / max(unknown, 1), 4)}
    (ROOT / "reports" / "translit.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    with open(ROOT / "data" / "clean" / "translit_samples.txt", "w", encoding="utf-8") as f:
        for s in samples[:: max(1, len(samples) // 30)][:30]:
            f.write("\n".join(s) + "\n\n")
    print(report)


if __name__ == "__main__":
    main()
