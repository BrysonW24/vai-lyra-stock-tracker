"""Opening one page for the free briefing: the article's own words, nothing of the site around it,
and no page at all when there is nothing to read - never a guess."""
from __future__ import annotations

import requests

import workers.stock_scanner.page_text as pt

ARTICLE = """<!doctype html><html><head>
<title>Lumen Foundry raises $1.2 billion | Example Wire</title>
<meta property="og:title" content="Lumen Foundry raises $1.2 billion for photonic AI chips">
<script>window.tracking = "a script with plenty of words in it";</script>
</head><body>
<nav><ul><li>Home and markets and more</li><li>Technology news section</li></ul></nav>
<header><p>Subscribe for the morning newsletter today</p></header>
<article>
<h1>Lumen Foundry raises $1.2 billion</h1>
<p>Lumen Foundry said on Tuesday it had raised $1.2 billion in a Series D round that values it at $9.8 billion.
<p>The money funds its second chip, L2, and reserves packaging capacity for 2 years.</p>
<p>The round was led by a sovereign fund and joined by 3 data-centre operators, the company said in a statement.</p>
<p>Its first chip, L1, has shipped to customers since March and draws 70 percent less power per query than the graphics chips it replaces, by its own tests.</p>
<figure><img src="x.jpg"><figcaption>A caption that should never be read as the article</figcaption></figure>
<p>Lumen Foundry said on Tuesday it had raised $1.2 billion in a Series D round that values it at $9.8 billion.</p>
<blockquote>We are building the photonic layer for <b>AI inference</b>,<br>said the chief executive.</blockquote>
<p>Share</p>
</article>
<aside><p>Related stories you might also like to read</p></aside>
<footer><p>Copyright Example Wire, all rights reserved</p></footer>
</body></html>"""


class FakeRaw:
    def __init__(self, data: bytes):
        self.data = data

    def read(self, amount=None, decode_content=False):
        return self.data if amount is None else self.data[:amount]


class FakeResponse:
    def __init__(self, body: bytes, *, status=200, content_type="text/html; charset=utf-8", url="https://example.com/final"):
        self.status_code, self.headers, self.url, self.raw, self.closed = status, {"content-type": content_type}, url, FakeRaw(body), False

    def close(self):
        self.closed = True


def _get(response):
    calls = []

    def get(url, **kwargs):
        calls.append((url, kwargs))
        if isinstance(response, Exception):
            raise response
        return response

    get.calls = calls
    return get


def test_the_article_is_its_own_paragraphs_and_nothing_of_the_site_around_it():
    title, text = pt.extract_text(ARTICLE)
    assert title == "Lumen Foundry raises $1.2 billion for photonic AI chips", "og:title wins over the window title"
    paragraphs = text.split("\n\n")
    assert paragraphs == [
        "Lumen Foundry raises $1.2 billion",
        "Lumen Foundry said on Tuesday it had raised $1.2 billion in a Series D round that values it at $9.8 billion.",
        "The money funds its second chip, L2, and reserves packaging capacity for 2 years.",
        "The round was led by a sovereign fund and joined by 3 data-centre operators, the company said in a statement.",
        "Its first chip, L1, has shipped to customers since March and draws 70 percent less power per query than the graphics chips it replaces, by its own tests.",
        "We are building the photonic layer for AI inference, said the chief executive.",
    ]
    for chrome in ("script", "Home and markets", "Subscribe", "caption", "Related stories", "Copyright", "Share"):
        assert chrome not in text


def test_a_paragraph_html_never_closed_still_ends_where_the_next_block_begins():
    _title, text = pt.extract_text("<p>One paragraph that is never closed<p>And a second that is not either<div>trailing words that sit outside any block</div>")
    assert text.split("\n\n") == ["One paragraph that is never closed", "And a second that is not either"]


def test_a_malformed_page_keeps_what_was_read_before_the_fault():
    _title, text = pt.extract_text("<p>A first complete paragraph of words.</p><p>A second paragraph cut off mid")
    assert text.startswith("A first complete paragraph of words.")


def test_fetch_page_reads_the_final_url_after_redirects_with_a_plain_user_agent():
    response = FakeResponse(ARTICLE.encode("utf-8"), url="https://example.com/2026/lumen-foundry")
    get = _get(response)
    page = pt.fetch_page("https://feed.example/redirect?id=1", get=get)
    assert page is not None and page.final_url == "https://example.com/2026/lumen-foundry"
    assert page.title.startswith("Lumen Foundry raises")
    assert "Series D" in page.text and response.closed
    (url, kwargs), = get.calls
    assert url == "https://feed.example/redirect?id=1"
    assert kwargs["headers"]["User-Agent"] == pt.USER_AGENT and kwargs["timeout"] == pt.TIMEOUT_SECONDS and kwargs["allow_redirects"] is True


def test_a_page_that_cannot_be_read_as_an_article_is_none_never_a_guess():
    stub = "<html><body><p>Subscribe to keep reading this story today.</p></body></html>"
    assert pt.fetch_page("https://x.example/a", get=_get(FakeResponse(stub.encode()))) is None, "a paywall stub is too short to be the article"
    assert pt.fetch_page("https://x.example/a", get=_get(FakeResponse(ARTICLE.encode(), status=403))) is None
    assert pt.fetch_page("https://x.example/a", get=_get(FakeResponse(b"%PDF-1.7", content_type="application/pdf"))) is None
    assert pt.fetch_page("https://x.example/a", get=_get(requests.ConnectionError("refused"))) is None
    assert pt.fetch_page("https://x.example/a", get=_get(requests.Timeout("slow"))) is None


def test_a_page_larger_than_the_cap_is_read_up_to_the_cap():
    body = ("<p>" + "words in a long paragraph " * 40 + "</p>") * 4000
    page = pt.fetch_page("https://x.example/a", get=_get(FakeResponse(body.encode())))
    assert page is not None and len(page.text) <= pt.MAX_BYTES


def test_decoding_uses_the_named_charset_then_utf8_then_latin1():
    assert pt.decode_page("Café".encode("latin-1"), "text/html; charset=iso-8859-1") == "Café"
    assert pt.decode_page("Café — résumé".encode("utf-8"), "text/html") == "Café — résumé", "an unnamed charset is read as UTF-8, not ISO-8859-1"
    assert pt.decode_page("Café".encode("latin-1"), "text/html") == "Café", "bytes that are not UTF-8 fall back to Latin-1"
    assert pt.decode_page("Café".encode("utf-8"), "text/html; charset=no-such-codec") == "Café"
