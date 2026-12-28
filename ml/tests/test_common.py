import time

import common


def test_composed_and_decomposed_text_normalise_the_same():
    assert common.normalise("cafe\u0301") == common.normalise("caf\u00e9")


def test_hidden_characters_are_removed():
    assert common.normalise("ver\u200bify\u200d acc\u200count") == "verify account"


def test_whitespace_is_collapsed_and_trimmed():
    assert common.normalise("  a \n\t b  ") == "a b"


def test_arabic_and_urdu_yeh_stay_different():
    assert common.normalise("\u064a") != common.normalise("\u06cc")


def test_extract_urls_finds_http_https_and_www():
    text = "see https://example.com/inv and http://192.168.1.10/pay or www.site.test/x."
    assert common.extract_urls(text) == [
        "https://example.com/inv",
        "http://192.168.1.10/pay",
        "www.site.test/x",
    ]


def test_extract_urls_drops_wrapping_punctuation():
    assert common.extract_urls("(http://a.test/b), <http://c.test>") == [
        "http://a.test/b",
        "http://c.test",
    ]


def test_extract_urls_is_fast_on_hostile_input():
    for unit in ("http://", "www.", "http://a.", "a", "http://" + "(" * 20):
        hostile = (unit * 50_000)[:50_000]
        start = time.perf_counter()
        common.extract_urls(hostile)
        assert time.perf_counter() - start < 0.1, unit


def test_mask_replaces_urls_emails_and_numbers():
    masked = common.mask("mail bob@site.test or http://x.test/1 code 12,345")
    assert masked.split() == ["mail", "<EMAIL>", "or", "<URL>", "code", "<NUM>"]


def test_mask_counts_arabic_and_urdu_digits_as_numbers():
    assert common.mask("\u0661\u0662 \u06f4\u06f5").split() == ["<NUM>", "<NUM>"]


def test_tokens_lower_case_and_keep_mask_tokens():
    assert common.tokens("Verify NOW <URL> <NUM>!") == ["verify", "now", "<URL>", "<NUM>"]


def test_tokens_keep_urdu_words_whole():
    assert common.tokens("آپ کا اکاؤنٹ") == ["آپ", "کا", "اکاؤنٹ"]


def test_html_becomes_plain_text_without_scripts():
    html = "<style>p{}</style><p>Dear&nbsp;user</p><script>x()</script><a href='http://a.test'>Click</a>"
    assert common.normalise(common.html_to_text(html)) == "Dear user Click http://a.test"


def test_plain_text_with_angle_brackets_is_not_treated_as_html():
    assert common.html_to_text("if a < b and c > d") == "if a < b and c > d"


def test_strip_reply_drops_quotes_and_signature():
    body = "Please send it.\n> old text\n-- \nBob\nSales"
    assert common.strip_reply(body).strip() == "Please send it."


def test_strip_reply_drops_quoted_thread_after_original_message():
    body = "New text\n-----Original Message-----\nFrom: x\nold"
    assert common.strip_reply(body).strip() == "New text"


def test_strip_reply_keeps_an_answer_written_below_the_quote():
    body = "On Mon, 3 Jan 2005, Bob Smith wrote:\n> old question\n\nMy answer."
    assert common.strip_reply(body).strip() == "My answer."


def test_prepare_joins_neighbouring_numbers_and_ignores_punctuation_style():
    assert common.prepare("Win $ 400 , 000 now!") == common.prepare("win $400,000 now") == "win <NUM> now"


def test_letters_only_leaves_no_links_or_numbers():
    assert common.letters_only("Pay 500 at http://a.test/x or a@b.test") == "pay at or"


def test_normalise_is_fast_on_long_runs_of_accents():
    # U+0F73 counts as a base character but turns into two accents.
    for unit in ("\u0301\u0316", "\u0f73", "\u0301\u200b\u0316"):
        start = time.perf_counter()
        common.normalise("a" + (unit * 50_000)[:50_000])
        assert time.perf_counter() - start < 0.5, ascii(unit)


def test_arabic_question_mark_is_not_part_of_a_link():
    assert common.extract_urls("دیکھیں http://x.test/a؟ اور www.y.test؛") == ["http://x.test/a", "www.y.test"]


def test_html_keeps_the_target_of_an_unclosed_link():
    assert "http://a.test" in common.html_to_text("<p>Go <a href='http://a.test'>here")


def test_mail_address_in_angle_brackets_is_not_html():
    assert "a@site.test" in common.html_to_text("From <a@site.test> to <b@site.test>")
