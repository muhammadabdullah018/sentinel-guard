"""Text handling shared by training and the API. Change it here only, then retrain."""
import re
import sys
import unicodedata
from html.parser import HTMLParser

SEED = 231154

# Format and control characters, plus blank-looking letters and marks that are not category Cf.
_BLANK = [0x034F, 0x115F, 0x1160, 0x3164, 0xFFA0, *range(0xFE00, 0xFE10), *range(0xE0100, 0xE01F0)]
_HIDDEN = dict.fromkeys(
    c for c in range(sys.maxunicode + 1)
    if unicodedata.category(chr(c)) == "Cf"
    or (unicodedata.category(chr(c)) == "Cc" and not chr(c).isspace())
) | dict.fromkeys(_BLANK)

# Accents, including characters that only turn into accents when they are normalised.
# Above U+2FFFF there are no accents of this kind; stopping there keeps the import fast.
_MARKS = "".join(chr(c) for c in range(0x30000)
                 if all(unicodedata.combining(d) for d in unicodedata.normalize("NFKD", chr(c))))
# Unicode reordering is slow on long runs of accents, and no real word has 30 on one letter.
_ACCENT_RUN = re.compile(f"([{_MARKS}]{{30}})[{_MARKS}]+")

# Every pattern below runs in linear time: each start either consumes its match or is
# blocked by a look-behind, so hostile input cannot make it slow (FR-35).
_URL = re.compile(r"(?:https?://|(?<![\w.@/-])www\.)[^\s<>\"`{}|\\^]+", re.I)
_EMAIL = re.compile(r"(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_NUMBER = re.compile(r"(?<!\w)\d+(?:[.,:]\d+)*")  # \d covers Arabic-Indic and Urdu digits
_TOKEN = re.compile(r"<URL>|<EMAIL>|<NUM>|[\w\u0300-\u036f\u064b-\u065f\u0670]+")
_TAG = re.compile(
    r"</?(?:html|head|body|p|br|div|a|table|tr|td|font|span|b|i|u|style|script|img|center|h[1-6]|li|ul|strong)(?:[\s/][^<>]*)?>",
    re.I,
)


def normalise(text):
    # Hidden characters go first as well, or they could break up a long run of accents.
    text = _ACCENT_RUN.sub(r"\1", text.translate(_HIDDEN))
    text = unicodedata.normalize("NFKC", text).translate(_HIDDEN)
    # Removing a hidden character can bring a letter and its accent together.
    return " ".join(unicodedata.normalize("NFKC", text).split())


_CLOSERS = ".,;:!?'\u060c\u06d4\u061f\u061b"


def _trim(url):
    url = url.rstrip(_CLOSERS)
    for opening, closing in ("()", "[]"):
        if url.endswith(closing) and opening not in url:
            url = url.rstrip(closing + _CLOSERS)
    return url


def extract_urls(text):
    return [_trim(m.group()) for m in _URL.finditer(text)]


def mask(text):
    def url_token(match):
        return " <URL> " + match.group()[len(_trim(match.group())):]

    text = _URL.sub(url_token, text)
    text = _EMAIL.sub(" <EMAIL> ", text)
    return _NUMBER.sub(" <NUM> ", text)


def tokens(text):
    return [t if t[0] == "<" else t.lower() for t in _TOKEN.findall(text)]


_REPEATED_NUMBER = re.compile(r"<NUM>(?: <NUM>)+")


def prepare(text):
    """The exact string every text model sees. Punctuation is dropped, because old mail
    corpora space it differently and a model could learn the corpus instead of the message."""
    return _REPEATED_NUMBER.sub("<NUM>", " ".join(tokens(mask(normalise(text)))))


def letters_only(text):
    """Input of the language detector: words without links, addresses and numbers.
    The start of a long message is enough to tell its language, and keeps this quick."""
    return " ".join(t for t in prepare(text[:2000]).split() if t[0] != "<" and not t.isdigit())


class _Text(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts, self.skip, self.href = [], None, None

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.skip = tag
        self.parts.append(" ")
        if tag == "a":
            self._flush_link()
            self.href = dict(attrs).get("href")

    def handle_endtag(self, tag):
        if tag == self.skip:
            self.skip = None
        if tag == "a":
            self._flush_link()
        self.parts.append(" ")

    def _flush_link(self):
        if self.href:
            self.parts.append(f" {self.href} ")
        self.href = None

    def close(self):
        super().close()
        self._flush_link()

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)


def html_to_text(text):
    """Plain text of an HTML mail body, keeping link targets. Used to build datasets."""
    if not _TAG.search(text):
        return text
    parser = _Text()
    try:
        parser.feed(text)
        parser.close()
    except (AssertionError, ValueError):  # broken markup in old spam
        return _TAG.sub(" ", text)
    return "".join(parser.parts)


_THREAD = re.compile(r"\s*-{2,}\s*(?:Original Message|Forwarded by)\b", re.I)
_QUOTED = re.compile(r"\s*(?:>|On .{5,120} wrote:\s*$)", re.I)


def strip_reply(body):
    """Drop quoted replies and signatures where they can be recognised (R-12)."""
    kept = []
    for line in body.splitlines():
        if line.rstrip("\r") in ("-- ", "--") or _THREAD.match(line):
            break
        if not _QUOTED.match(line):
            kept.append(line)
    return "\n".join(kept)
