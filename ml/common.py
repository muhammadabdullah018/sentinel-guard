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

# Every pattern below runs in linear time: each start either consumes its match or is
# blocked by a look-behind, so hostile input cannot make it slow (FR-35).
_URL = re.compile(r"(?:https?://|(?<![\w.@/-])www\.)[^\s<>\"`{}|\\^]+", re.I)
_EMAIL = re.compile(r"(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_NUMBER = re.compile(r"(?<!\w)\d+(?:[.,:]\d+)*")  # \d covers Arabic-Indic and Urdu digits
_TOKEN = re.compile(r"<URL>|<EMAIL>|<NUM>|[\w\u0300-\u036f\u064b-\u065f\u0670]+")
_TAG = re.compile(
    r"</?(?:html|head|body|p|br|div|a|table|tr|td|font|span|b|i|u|style|script|img|center|h[1-6]|li|ul|strong)\b[^<>]*>",
    re.I,
)


def normalise(text):
    text = unicodedata.normalize("NFKC", text).translate(_HIDDEN)
    # Removing a hidden character can bring a letter and its accent together.
    return " ".join(unicodedata.normalize("NFKC", text).split())


def _trim(url):
    url = url.rstrip(".,;:!?'\u060c\u06d4")
    for opening, closing in ("()", "[]"):
        if url.endswith(closing) and opening not in url:
            url = url.rstrip(closing + ".,;:!?'")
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


class _Text(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts, self.skip = [], None

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.skip = tag
        self.parts.append(" ")
        self.href = dict(attrs).get("href") if tag == "a" else getattr(self, "href", None)

    def handle_endtag(self, tag):
        if tag == self.skip:
            self.skip = None
        if tag == "a" and getattr(self, "href", None):
            self.parts.append(f" {self.href} ")
            self.href = None
        self.parts.append(" ")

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
