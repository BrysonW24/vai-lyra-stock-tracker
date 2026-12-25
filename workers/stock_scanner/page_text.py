"""Open one web page and keep its readable text - the part of the research a model used to do.

The free briefing (free_evening_briefing.py) opens every page itself, so the guard can hold a model
to exactly what was on the page. This module is that opening: one GET with a plain user agent, the
final URL after redirects (the page actually read), the title, and the article's text with the
chrome - scripts, styles, navigation, footers, forms - left out. Standard library only; a page that
yields no readable text (a paywall, a script-only shell, a non-HTML answer) is None, never a guess.

Nothing here logs a URL or any page text: this repository's Actions logs are public.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from html.parser import HTMLParser
from typing import Any

import requests

USER_AGENT = "LyraBriefing/1.0 (+https://lyra.vivacityai.com.au)"
TIMEOUT_SECONDS = 20
MAX_BYTES = 2_000_000
# Below this many characters of article text the page was not really read (a paywall stub, a
# cookie wall, an index page) and the model must not write from it.
MIN_TEXT_CHARS = 400
MAX_TITLE_CHARS = 300

# Elements whose text is never part of the article.
_SKIP = frozenset({"script", "style", "noscript", "svg", "template", "iframe", "nav", "footer", "header", "aside", "form", "button", "select", "option", "figure"})
# Elements whose text is a block of its own.
_BLOCKS = frozenset({"p", "h1", "h2", "h3", "h4", "li", "blockquote", "td", "th", "dd", "dt", "pre", "summary"})
# Containers a <p> cannot hold: HTML closes an open paragraph where one of these begins or ends.
_BREAKS = frozenset({"div", "section", "article", "main", "ul", "ol", "dl", "table", "tr", "hr", "body"})
_SPACE_RE = re.compile(r"[ \t\r\f\v ]+")


@dataclass(frozen=True)
class PageText:
    final_url: str
    title: str
    text: str  # paragraphs separated by blank lines


class _Extractor(HTMLParser):
    """Collects the page title and its block-level paragraphs. Blocks do not nest: HTML lets a <p>
    end where the next block begins, so every block start closes the paragraph before it."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.title = ""
        self.og_title = ""
        self.paragraphs: list[str] = []
        self._skip_depth = 0
        self._in_title = False
        self._in_block = False
        self._buffer: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "meta":
            attributes = dict(attrs)
            if (attributes.get("property") or attributes.get("name")) == "og:title" and attributes.get("content"):
                self.og_title = str(attributes["content"]).strip()
            return
        if tag in _SKIP:
            self._flush()
            self._skip_depth += 1
            return
        if self._skip_depth:
            return
        if tag == "title":
            self._in_title = True
        elif tag in _BLOCKS:
            self._flush()
            self._in_block = True
        elif tag in _BREAKS:
            self._flush()
        elif tag == "br" and self._in_block:
            self._buffer.append(" ")

    def handle_endtag(self, tag: str) -> None:
        if tag in _SKIP:
            self._skip_depth = max(0, self._skip_depth - 1)
            return
        if self._skip_depth:
            return
        if tag == "title":
            self._in_title = False
        elif tag in _BLOCKS or tag in _BREAKS:
            self._flush()

    def handle_data(self, data: str) -> None:
        if self._skip_depth:
            return
        if self._in_title:
            self.title += data
        elif self._in_block:
            self._buffer.append(data)

    def finish(self) -> None:
        self._flush()

    def _flush(self) -> None:
        text = _SPACE_RE.sub(" ", "".join(self._buffer)).strip()
        self._buffer = []
        self._in_block = False
        # A block of one or two words is a label or a menu entry, not a sentence of the article.
        if len(text.split()) >= 3:
            self.paragraphs.append(text)


def one_line(title: str) -> str:
    """A title as a title: one line, single spaces, and no longer than a headline can be."""
    return " ".join(title.split())[:MAX_TITLE_CHARS].rstrip()


def extract_text(markup: str) -> tuple[str, str]:
    """(title, text) for one HTML document. The title prefers og:title (the article's own) over
    the window title (which sites suffix with their name)."""
    parser = _Extractor()
    try:
        parser.feed(markup)
        parser.close()
    except Exception:  # noqa: BLE001 - a malformed page keeps what was parsed before the fault
        pass
    parser.finish()
    title = one_line(parser.og_title or parser.title)
    seen: set[str] = set()
    paragraphs = []
    for paragraph in parser.paragraphs:
        if paragraph in seen:  # a teaser repeated in the body, a caption repeated under two images
            continue
        seen.add(paragraph)
        paragraphs.append(paragraph)
    return title, "\n\n".join(paragraphs)


_CHARSET_RE = re.compile(r"charset=([A-Za-z0-9_.:-]+)")


def decode_page(raw: bytes, content_type: str) -> str:
    """The page as text. A charset the server names is used; otherwise UTF-8 (what nearly every
    page is), and Latin-1 only when the bytes are not UTF-8 - never `requests`' own default for
    text/html, ISO-8859-1, which garbles a UTF-8 page that does not name its charset."""
    named = _CHARSET_RE.search(content_type)
    if named:
        try:
            return raw.decode(named.group(1), errors="replace")
        except LookupError:
            pass
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("latin-1")


def fetch_page(url: str, *, get: Any = requests.get) -> PageText | None:
    """The page's readable text, or None when it could not be read as an article."""
    try:
        response = get(url, timeout=TIMEOUT_SECONDS, headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml"}, allow_redirects=True, stream=True)
    except requests.RequestException:
        return None
    try:
        if response.status_code != 200:
            return None
        content_type = str(response.headers.get("content-type") or "").lower()
        if "html" not in content_type:
            return None
        raw = response.raw.read(MAX_BYTES + 1, decode_content=True) if getattr(response, "raw", None) is not None else response.content
        if raw is None:
            return None
        if len(raw) > MAX_BYTES:
            raw = raw[:MAX_BYTES]
        markup = decode_page(raw, content_type)
    except Exception:  # noqa: BLE001
        return None
    finally:
        close = getattr(response, "close", None)
        if callable(close):
            close()
    title, text = extract_text(markup)
    if len(text) < MIN_TEXT_CHARS:
        return None
    final_url = str(getattr(response, "url", "") or url)
    return PageText(final_url=final_url, title=title, text=text)
