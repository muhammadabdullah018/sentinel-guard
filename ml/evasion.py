"""Tricks attackers use to avoid detection (SRS Table 6.12). Used by the robustness test and Evasion Lab."""
import hashlib
import re

from common import _URL
from urlfeat import split_url

_LOOK_ALIKE = str.maketrans({"a": "а", "e": "е", "o": "о", "p": "р", "c": "с", "x": "х", "y": "у", "i": "і", "s": "ѕ",
                             "A": "А", "E": "Е", "O": "О", "P": "Р", "C": "С", "H": "Н", "T": "Т", "B": "В", "M": "М",
                             "ی": "ي", "ک": "ك", "ي": "ی", "ك": "ک"})
_NUMBER_LETTERS = str.maketrans("aeiostAEIOST", "431057431057")
# Filler written for this test. It is a disguise, not training or test data.
_FILLER = (
    "This month the library is open until eight on weekdays. The reading group meets on the second floor and new members "
    "are welcome. The garden project finished its first season and the team thanks everyone who helped with planting. "
    "The next issue will cover the autumn programme, the photo exhibition and the updated bus timetable. The weather was "
    "mild and most outdoor events took place as planned. The kitchen on the ground floor has been repaired. Staff will "
    "share the seminar schedule after the holidays. The notes from the last meeting are kept in the shared folder. "
)
_WORD = re.compile(r"\w{4,}")


def _outside_links(change, text):
    out, last = [], 0
    for link in _URL.finditer(text):
        out += [change(text[last:link.start()]), link.group()]
        last = link.end()
    return "".join(out) + change(text[last:])


def _links(change, text):
    return _URL.sub(lambda m: change(m.group()), text)


def _some_words(change, text):
    """Change every second longer word, as an attacker would, so the text stays readable."""
    seen = iter(range(len(text) + 1))
    return _WORD.sub(lambda m: change(m.group()) if next(seen) % 2 == 0 else m.group(), text)


def _padding(text):
    return text + "\n\n" + _FILLER * (2000 // len(_FILLER.split()) + 1)


def _rebuild(host_change):
    def change(url):
        p = split_url(url)
        return f"{p.scheme}://{host_change(p.host)}{p.rest}"
    return change


def _encode(url):
    p = split_url(url)
    # A link without a path has nothing to encode and stays as it is.
    return f"{p.scheme}://{p.host}" + re.sub("[a-z]", lambda m: f"%{ord(m.group()):02X}", p.rest)


def _look_alike_host(host):
    """Swap the first letter that has a double, outside the ending of the site name."""
    name, dot, ending = host.rpartition(".")
    for i, letter in enumerate(name):
        if letter in "aeopcxyis":
            return name[:i] + letter.translate(_LOOK_ALIKE) + name[i + 1:] + dot + ending
    return host


def _shorten(url):
    return "https://bit.ly/" + hashlib.sha256(url.encode()).hexdigest()[:7]


TEXT_TRICKS = {
    "look_alike": ("Look-alike letters", lambda t: _outside_links(lambda s: _some_words(lambda w: w.translate(_LOOK_ALIKE), s), t)),
    "zero_width": ("Invisible characters", lambda t: _outside_links(lambda s: _some_words(lambda w: "\u200b".join(w), s), t)),
    "number_letters": ("Numbers as letters", lambda t: _outside_links(lambda s: _some_words(lambda w: w[0] + w[1:].translate(_NUMBER_LETTERS), s), t)),
    "padding": ("Harmless padding", _padding),
}
URL_TRICKS = {
    "look_alike_host": ("Look-alike site name", lambda t: _links(_rebuild(_look_alike_host), t)),
    "at_sign": ("@ before the real site", lambda t: _links(_rebuild(lambda h: "account.example@" + h), t)),
    "ip_host": ("Number instead of a name", lambda t: _links(_rebuild(lambda h: "3232235777"), t)),
    "subdomains": ("Extra subdomains", lambda t: _links(_rebuild(lambda h: "login.secure.account." + h), t)),
    "shortener": ("Link shortener", lambda t: _links(_shorten, t)),
    "percent_encoding": ("Percent codes", lambda t: _links(_encode, t)),
}
TRICKS = TEXT_TRICKS | URL_TRICKS


def apply(trick, text):
    return TRICKS[trick][1](text)
