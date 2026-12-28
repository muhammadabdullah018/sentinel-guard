"""URL features (SRS Table 4.19). String operations only: nothing here touches the network (FR-57)."""
import math
import re
from collections import Counter
from typing import NamedTuple
from urllib.parse import unquote

import idna
import tldextract

from common import normalise

# suffix_list_urls=() keeps tldextract on its bundled list, so it never downloads one.
_psl = tldextract.TLDExtract(suffix_list_urls=(), cache_dir=None)

NAMES = ["entropy", "length", "special_count", "special_ratio", "ip_host", "subdomains", "tld_risk", "https",
         "domain_age", "host_dots", "host_hyphens", "digit_ratio", "path_length", "path_segments", "query_params",
         "at_sign", "punycode", "port", "keywords", "shortener"]
SCOPE = NAMES[:9]  # features 1 to 9, required by the scope
EXTRA_GROUPS = {  # features 10 to 17, kept only if they help on validation data
    "host dots and hyphens": ["host_dots", "host_hyphens"], "digit ratio": ["digit_ratio"],
    "path and query": ["path_length", "path_segments", "query_params"], "@ before host": ["at_sign"],
    "punycode": ["punycode"], "port": ["port"], "keywords": ["keywords"], "shortener": ["shortener"],
}

# Team-defined lists (SRS TBD-16): design choices, not learned from data.
_OLD_TLDS = set("com org net edu gov mil int".split())
_ABUSED_TLDS = set("tk ml ga cf gq top xyz icu club online site live buzz rest cam click link shop store vip work fit "
                   "cyou monster cfd sbs lol zip mov bond quest beauty hair skin makeup autos boats homes".split())
_SHORTENERS = set("bit.ly t.co goo.gl tinyurl.com ow.ly is.gd buff.ly cutt.ly rebrand.ly shorturl.at t.ly rb.gy "
                  "tiny.cc bl.ink v.gd s.id qrco.de shorturl.asia lnkd.in x.gd".split())
_UNRESERVED = re.compile(r"%(2[dDeE]|3[0-9]|4[1-9a-fA-F]|5[0-9aA]|5[fF]|6[1-9a-fA-F]|7[0-9aA]|7[eE])")
_NUMBER = re.compile(r"0x[0-9a-f]+|\d+")
_HOST_OK = re.compile(r"[a-z0-9_-]+(?:\.[a-z0-9_-]+)*\.?|\[[0-9a-f:.]+\]")


class Parts(NamedTuple):
    scheme: str
    at_sign: bool
    host: str
    port: str
    rest: str  # path, query and fragment


_SCHEME = re.compile(r"([a-z][a-z0-9+.-]*)://", re.I)


def _ascii_host(host):
    host = host.lower()
    # Converting takes quadratic time, and no real host has more than 253 characters.
    if host.isascii() or len(host) > 253:
        return host
    try:
        return idna.encode(host, uts46=True, transitional=False).decode()
    except (idna.IDNAError, UnicodeError):
        return ".".join(p if p.isascii() else "xn--" + p.encode("punycode").decode() for p in host.split("."))


def split_url(url):
    """One canonical spelling per page: lower-case Punycode host, no "www.", plain letters decoded."""
    url = normalise(url).replace(" ", "")
    found = _SCHEME.match(url)
    scheme, rest = (found.group(1), url[found.end():]) if found else ("http", url)
    end = re.search(r"[/?#\\]", rest)
    authority, rest = (rest[:end.start()], rest[end.start():]) if end else (rest, "")
    at_sign = "@" in authority
    host = authority.rsplit("@", 1)[-1]
    port = ""
    if not host.endswith("]") and ":" in host:
        host, _, port = host.rpartition(":")
    host = _ascii_host(normalise(unquote(host))).rstrip(".")
    if host.startswith("www.") and "." in host[4:]:
        host = host[4:]
    rest = _UNRESERVED.sub(lambda m: chr(int(m.group(1), 16)), rest)
    return Parts(scheme.lower(), at_sign, host, port, "" if rest == "/" else rest)


def is_ip(host):
    """IPv4 in any spelling a browser accepts (dotted, decimal, hex, octal) or IPv6."""
    if host.startswith("["):
        return True
    parts = host.rstrip(".").split(".")
    return len(parts) <= 4 and all(_NUMBER.fullmatch(p) for p in parts)


def registered_domain(url):
    host = split_url(url).host
    return host if is_ip(host) else _psl(host).top_domain_under_public_suffix or host


def canonical(parts):
    return f"{parts.scheme}://{'@' if parts.at_sign else ''}{parts.host}{':' + parts.port if parts.port else ''}{parts.rest}"


def entropy(text):
    counts = Counter(text)
    return -sum(n / len(text) * math.log2(n / len(text)) for n in counts.values()) if text else 0.0


def tld_risk(suffix):
    last = suffix.rsplit(".", 1)[-1]
    if last in _ABUSED_TLDS:
        return 2
    return 0 if last in _OLD_TLDS or len(last) == 2 else 1  # two letters: country codes


def _estimated_age(name, risk):
    """Rough years since registration, guessed from the name alone. Weak on purpose (risk R-06)."""
    age = 10 - 3 * risk - 2 * any(c.isdigit() for c in name) - 2 * ("-" in name) - max(0, len(name) - 10) / 4
    return max(0.0, age)


def url_tokens(url):
    return [t for t in re.split(r"[^a-z0-9]+", canonical(split_url(url)).lower()) if t]


def features(url, keywords):
    p = split_url(url)
    text = canonical(p)
    ip = is_ip(p.host)
    found = None if ip else _psl(p.host)
    risk = 2 if ip else tld_risk(found.suffix)
    special = sum(not c.isalnum() for c in text)
    path, _, query = p.rest.partition("#")[0].partition("?")
    return [
        entropy(text), len(text), special, special / len(text), int(ip),
        len(found.subdomain.split(".")) if found and found.subdomain else 0,
        risk, int(p.scheme == "https"), 0.0 if ip else _estimated_age(found.domain, risk),
        p.host.count("."), p.host.count("-"), sum(c.isdigit() for c in text) / len(text),
        len(path), sum(bool(s) for s in path.split("/")), sum(bool(s) for s in query.split("&")),
        int(p.at_sign), int(any(label.startswith("xn--") for label in p.host.split("."))), int(bool(p.port)),
        sum(t in keywords for t in url_tokens(url)) if keywords else 0,
        int(p.host in _SHORTENERS),
    ]


def is_valid(url):
    """Syntax check for submitted URLs (FR-27). "www.x.com" and "x.com/a" are accepted as http."""
    text = normalise(url)
    if not text or " " in text or re.search(r"[<>\"`{}|^]", text):
        return False
    scheme = _SCHEME.match(text)
    if scheme and scheme.group(1).lower() not in ("http", "https"):
        return False
    before_path = re.split(r"[/?#]", text, maxsplit=1)[0]
    if not scheme and before_path.endswith(":") and "://" in text:
        return False  # looks like a scheme but is not one
    if re.search(r"[\x00-\x1f\ufffd]", unquote(before_path if not scheme else re.split(r"[/?#\\]", text[scheme.end():])[0])):
        return False
    p = split_url(text)
    if not p.host or len(p.host) > 253 or not _HOST_OK.fullmatch(p.host):
        return False
    if p.port and not (p.port.isascii() and p.port.isdigit() and int(p.port) < 65536):
        return False
    return bool(scheme) or "." in p.host
