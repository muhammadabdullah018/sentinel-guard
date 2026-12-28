import math

import pytest

import urlfeat as u


def f(url, keywords=()):
    return dict(zip(u.NAMES, u.features(url, frozenset(keywords))))


def test_ip_login_example_from_the_srs():
    x = f("http://192.168.1.10/login")
    assert x["ip_host"] == 1 and x["https"] == 0


def test_entropy_matches_the_shannon_formula():
    assert u.entropy("aabb") == 1.0
    assert u.entropy("abcd") == 2.0
    assert math.isclose(u.entropy("aab"), -(2 / 3) * math.log2(2 / 3) - (1 / 3) * math.log2(1 / 3))


@pytest.mark.parametrize("host", ["3232235777", "0xC0A80101", "0300.0250.1.1", "[::1]", "192.168.1.1"])
def test_every_ip_spelling_is_found(host):
    assert f(f"http://{host}/login")["ip_host"] == 1


@pytest.mark.parametrize("host", ["1234.example.com", "999.999.999.999.com", "example.com"])
def test_ordinary_hosts_are_not_ips(host):
    assert f(f"http://{host}/")["ip_host"] == 0


def test_at_sign_before_host_uses_the_real_host():
    x = f("http://bank.example@login.test/a")
    assert x["at_sign"] == 1
    assert u.split_url("http://bank.example@login.test/a").host == "login.test"
    assert f("http://login.test/a@b")["at_sign"] == 0


def test_backslash_ends_the_host_like_in_a_browser():
    assert u.split_url("http://good.example\\@evil.test/").host == "good.example"


def test_international_host_becomes_punycode():
    assert u.split_url("http://bücher.example/x").host == "xn--bcher-kva.example"
    assert f("http://xn--pple-43d.example/login")["punycode"] == 1


def test_subdomain_levels_use_the_public_suffix_list():
    assert f("http://a.b.example.co.uk/")["subdomains"] == 2
    assert f("https://www.example.com/")["subdomains"] == 0


def test_same_page_written_differently_has_the_same_features():
    base = f("https://example.com/login")
    for same in ("HTTPS://WWW.Example.com/login", "https://example.com/%6C%6F%67%69%6E", "https://exam\u200bple.com/login"):
        assert f(same) == base
    assert f("https://www.example.com/") == f("https://example.com")


def test_path_query_port_and_shortener():
    x = f("http://bit.ly:8080/a/b?x=1&y=2")
    assert (x["path_segments"], x["query_params"], x["port"], x["shortener"]) == (2, 2, 1, 1)


def test_keywords_count_whole_tokens_only():
    assert f("http://x.test/login-verify/loginpage", ["login", "verify"])["keywords"] == 2


def test_registered_domain_groups_urls():
    assert u.registered_domain("http://a.b.example.co.uk/x") == "example.co.uk"
    assert u.registered_domain("http://10.0.0.1/x") == "10.0.0.1"


@pytest.mark.parametrize("url", ["https://example.com", "http://169.254.169.254/latest/", "www.site.test/x", "http://3232235777/a",
                                 "example.com/path", "http://bücher.example", "http://localhost:3000/"])
def test_valid_urls(url):
    assert u.is_valid(url)


@pytest.mark.parametrize("url", ["ht!tp:/bad", "", "hello", "http://", "http:///x", "ftp://x.test/a", "javascript:alert(1)",
                                 "http://a b.test/", "http://x.test:99999/", "http://exa<mple.com", "http://...",
                                 "my.site_x://evil", "http://%ff.com/", "http://a%00b.com/"])
def test_invalid_urls(url):
    assert not u.is_valid(url)


@pytest.mark.parametrize("url", ["http://[::1", "http://" + "a" * 2000, "http://%%%", "http://xn--\u0000/", "http://a..b/", "http://" + "é" * 300])
def test_strange_input_never_raises(url):
    assert all(math.isfinite(v) for v in u.features(url, frozenset()))


def test_a_link_inside_a_link_without_a_scheme():
    url = "www.example.com/r?url=https://evil.test"
    assert u.is_valid(url) and u.split_url(url).host == "example.com"


def test_trailing_dot_and_encoded_letters_in_the_host_change_nothing():
    base = f("http://bit.ly/a")
    assert base["shortener"] == 1
    assert f("http://bit.ly./a") == base and f("http://%62it.ly/a") == base
    assert u.is_valid("http://%62it.ly/a")
    assert u.registered_domain("http://10.0.0.1./x") == "10.0.0.1"


def test_a_huge_foreign_host_is_quick():
    import time
    import inference
    url = "http://" + "".join(chr(0x4E00 + i % 20_000) for i in range(45_000))
    start = time.perf_counter()
    assert not u.is_valid(url[:2048])
    found, _ = inference.collect_urls(url)
    u.features(found[0], frozenset())
    assert time.perf_counter() - start < 1
