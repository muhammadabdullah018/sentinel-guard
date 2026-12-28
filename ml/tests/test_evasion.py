import re

import pytest

import common
import evasion as v
from urlfeat import split_url

PHISH = "Verify your account now at http://login.test/verify or lose access"


@pytest.mark.parametrize("trick", v.TRICKS)
def test_every_trick_changes_the_message_and_is_repeatable(trick):
    assert v.apply(trick, PHISH) != PHISH
    assert v.apply(trick, PHISH) == v.apply(trick, PHISH)


def test_zero_width_trick_is_undone_by_cleaning():
    assert common.prepare(v.apply("zero_width", PHISH)) == common.prepare(PHISH)


def test_percent_encoding_is_undone_by_cleaning():
    url = common.extract_urls(v.apply("percent_encoding", PHISH))[0]
    assert "%" in url and split_url(url) == split_url("http://login.test/verify")


def test_text_tricks_leave_links_alone():
    for trick in ("look_alike", "zero_width", "number_letters", "padding"):
        assert "http://login.test/verify" in v.apply(trick, PHISH)


def test_url_tricks_change_only_the_link():
    for trick in v.URL_TRICKS:
        assert re.sub(r"http\S+", "", v.apply(trick, PHISH)) == re.sub(r"http\S+", "", PHISH)


def test_percent_encoding_leaves_a_bare_site_alone():
    assert v.apply("percent_encoding", "http://bad.example") == "http://bad.example"


def test_look_alike_site_name_becomes_punycode():
    url = common.extract_urls(v.apply("look_alike_host", "see http://paypal.test/x"))[0]
    assert split_url(url).host.startswith("xn--") and split_url(url).rest == "/x"


def test_url_trick_without_a_link_returns_the_same_text():
    assert v.apply("at_sign", "no link here") == "no link here"
