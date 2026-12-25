"""
Deterministic theme attachment - the engine half of "noticing".

Every scout item is matched against each theme's own phrases (theme_phrases.py) and the
names of its companies (src/lib/generated/theme-companies.json). No AI here: it is whole
names and phrases, so the result is reproducible and `why()` says which words did it.
A story with no label is `unmapped`; one that touches nothing on
the map even by a single word is `uncovered` - the raw material for the cluster engine.

Ticker matching is deliberately conservative: symbols only count when written as $SYM,
or as a standalone uppercase word of 4-5 letters - two-letter tickers like EU or PL are
ordinary words far too often to trust bare.
"""

from __future__ import annotations

import html
import json
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from workers.scout.theme_phrases import BROAD_COMPANIES, HEADLINE_NAMES, ORDINARY_PHRASES, THEME_PHRASES, WHOLE_NAME_ONLY

REPO_ROOT = Path(__file__).resolve().parents[2]
GENERATED = REPO_ROOT / "src" / "lib" / "generated"

# Goes up when a change to the rule or its phrases makes the counts unlike the ones before it. Stored with each
# night's counts, so the screen adds up like with like.
LABEL_RULE = 2


@dataclass(frozen=True)
class Attachment:
    matched_themes: tuple[str, ...]
    symbols: tuple[str, ...]
    # Touches nothing on the map at all: what the ideas board looks for a missing vertical in, and what the
    # screen calls "no theme yet". A story can have no label and still not be this.
    uncovered: bool = False

    @property
    def unmapped(self) -> bool:
        return not self.matched_themes


def _load(name: str) -> list[dict]:
    path = GENERATED / name
    if not path.exists():
        return []
    return json.loads(path.read_text())


_LEGAL_ENDINGS = re.compile(r"(,? (inc|corp|corporation|plc|holding|holdings|group))+\.?$", re.IGNORECASE)


def headline_name(company: dict) -> str:
    """What a headline calls a company on our list: the first word of its name, or all of it where that word means
    something else. No "(Euronext Paris)" and no "Inc" either way."""
    if company["symbol"] in HEADLINE_NAMES:
        return HEADLINE_NAMES[company["symbol"]]
    name = _LEGAL_ENDINGS.sub("", re.sub(r"\s*\(.*\)$", "", company["name"])).strip()
    return name if company["symbol"] in WHOLE_NAME_ONLY else name.split()[0]


@lru_cache(maxsize=1)
def build_index() -> dict[str, frozenset[str]]:
    """term -> theme slugs: the phrases in theme_phrases.py, and the companies that are the theme's own."""
    index: dict[str, set[str]] = {}
    for slug, phrases in THEME_PHRASES.items():
        for phrase in phrases:
            index.setdefault(phrase, set()).add(slug)
    for company in _load("theme-companies.json"):
        if company["symbol"] not in BROAD_COMPANIES:
            index.setdefault(headline_name(company), set()).add(company["theme"])
    return {term: frozenset(slugs) for term, slugs in index.items()}


@lru_cache(maxsize=None)
def _pattern(term: str) -> re.Pattern[str]:
    """A whole-word match. A term with a capital is matched as written; any other in any case, one or many. "#" is a four-figure model number ending in 0."""
    body = r"[\s-]+".join(r"\d{3}0" if word == "#" else re.escape(word) for word in re.split(r"[\s-]+", term))
    if term != term.lower():
        return re.compile(rf"(?<![\w-]){body}(?!\w)")
    plural = f"{body[:-1]}(?:y|ies)" if body.endswith("y") else f"{body}s?"
    return re.compile(rf"(?<!\w){plural}(?!\w)", re.IGNORECASE)


@lru_cache(maxsize=1)
def symbol_theme_map() -> dict[str, str]:
    """UPPER symbol -> primary theme slug."""
    return {c["symbol"].upper(): c["theme"] for c in _load("theme-companies.json")}


_DOLLAR_SYM = re.compile(r"\$([A-Z]{1,5})\b")
_BARE_SYM = re.compile(r"\b([A-Z]{4,5})\b")


def detect_symbols(text: str) -> tuple[str, ...]:
    """Known tickers in raw text: $SYM always counts; bare only for 4-5 letter symbols."""
    known = symbol_theme_map()
    found: list[str] = []
    for m in _DOLLAR_SYM.finditer(text):
        if m.group(1) in known and m.group(1) not in found:
            found.append(m.group(1))
    for m in _BARE_SYM.finditer(text):
        if m.group(1) in known and m.group(1) not in found:
            found.append(m.group(1))
    return tuple(found)


def _plain(text: str) -> str:
    """The words a reader sees: feeds send HTML, and an address in a tag is not what the story says."""
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]*>", " ", text)))


def _without_ordinary_phrases(text: str) -> str:
    for phrase in ORDINARY_PHRASES:
        text = _pattern(phrase).sub(" / ", text)
    return text


# Law firms' adverts for shareholder claims name a company but report nothing about its business.
_CLAIM_ADVERT = re.compile(
    r"class action|securities fraud|law (?:firm|offices)|shareholder (?:alert|rights)|investor(?:s)? (?:alert|rights)|lead plaintiff",
    re.IGNORECASE,
)
# A summary can run to a page and name anything in passing, so only its opening is read.
SUMMARY_CHARS = 220


def why(title: str, summary: str, exceptions: frozenset[tuple[str, str]] | None = None) -> dict[str, tuple[str, ...]]:
    """theme -> the terms that filed the story there. Empty when nothing did.

    One term in the title is enough. Without one, the opening of the summary needs two different terms:
    a story that is about the theme says so twice, and one that only mentions it does not."""
    headline = _plain(title)
    if _CLAIM_ADVERT.search(headline):
        return {}
    opening = _without_ordinary_phrases(_plain(summary).replace(headline, " ").strip()[:SUMMARY_CHARS])
    headline = _without_ordinary_phrases(headline)
    ruled_out = {(slug, term.lower()) for slug, term in exceptions or ()}
    in_title: dict[str, list[str]] = {}
    in_opening: dict[str, list[str]] = {}
    for term, slugs in build_index().items():
        pattern = _pattern(term)
        found = in_title if pattern.search(headline) else in_opening if pattern.search(opening) else None
        if found is None:
            continue
        for slug in slugs:
            if (slug, term.lower()) not in ruled_out:
                found.setdefault(slug, []).append(term)
    for symbol in detect_symbols(headline):
        if symbol not in BROAD_COMPANIES:
            in_title.setdefault(symbol_theme_map()[symbol], []).append(symbol)
    return {
        slug: tuple(in_title.get(slug, []) + in_opening.get(slug, []))
        for slug in sorted({*in_title, *in_opening})
        if slug in in_title or len(in_opening[slug]) >= 2
    }


def attach(title: str, summary: str, exceptions: frozenset[tuple[str, str]] | None = None) -> Attachment:
    """Match one item against the vertical map.

    `exceptions` holds accumulated human corrections as (theme, term) pairs (v3 attach
    learning, scout_attach_exceptions): a term a maintainer ruled must NOT attach to a
    theme (tritium wastewater cleanup is not fusion energy). Corrections are enforced
    here - once recorded, the same mis-attach can never recur."""
    themes = tuple(why(title, summary, exceptions))
    return Attachment(
        matched_themes=themes,
        symbols=detect_symbols(f"{title} {summary}"),
        uncovered=not themes and attach_loosely(title, summary, exceptions).unmapped,
    )


# --- the wide net, for the ideas board only ---------------------------------------------

# Generic words that appear in theme/node names but carry no attachment signal alone.
STOP_TERMS = {
    "infrastructure", "economy", "computing", "automation", "minerals", "energy",
    "systems", "technologies", "technology", "solutions", "resources", "group",
    "holdings", "corp", "corporation", "inc", "company", "industries", "platforms",
    "the", "and", "of",
}


def _terms_for_phrase(phrase: str) -> list[str]:
    """Meaningful lowercase terms from a name - multi-word phrases kept whole first."""
    phrase = phrase.lower().strip()
    words = [w for w in re.split(r"[^a-z0-9&-]+", phrase) if w and w not in STOP_TERMS and len(w) > 3]
    terms = []
    if len(phrase.split()) > 1 and len(phrase) > 8:
        terms.append(phrase)  # full phrase match is the strongest signal
    terms.extend(words)
    return terms


@lru_cache(maxsize=1)
def build_word_index() -> dict[str, frozenset[str]]:
    """word -> theme slugs, from every word of the generated map's names."""
    index: dict[str, set[str]] = {}

    def add(term: str, slug: str) -> None:
        if len(term) < 4:
            return
        index.setdefault(term, set()).add(slug)

    for t in _load("themes.json"):
        for term in _terms_for_phrase(t["name"]):
            add(term, t["slug"])
    for n in _load("supply-chain-nodes.json"):
        for term in _terms_for_phrase(n["name"]):
            add(term, n["theme"])
        for c in n.get("commodities", []):
            if c.lower() not in ("water", "steel", "electricity"):  # too generic to attach on
                add(c.lower(), n["theme"])
    for c in _load("theme-companies.json"):
        for term in _terms_for_phrase(c["name"]):
            add(term, c["theme"])

    return {k: frozenset(v) for k, v in index.items()}


def attach_loosely(title: str, summary: str, exceptions: frozenset[tuple[str, str]] | None = None) -> Attachment:
    """Could the vertical map already have a place for this? Any single word of a theme, node or company name counts.

    Far too wide to be a label ("stock" files a casino under Fusion Energy), so nothing shows its themes. It keeps
    the ideas board quiet: a missing vertical is looked for only in stories that touch nothing on the map, and with
    the exact labels in its place the board would also propose Jim Cramer and Las Vegas."""
    text = f"{title} {summary}"
    lower = text.lower()
    index = build_word_index()
    exceptions = exceptions or frozenset()
    themes: set[str] = set()

    def allowed(term: str, slug: str) -> bool:
        return (slug, term) not in exceptions

    for term, slugs in index.items():
        if " " in term:
            if term in lower:
                themes.update(s for s in slugs if allowed(term, s))
        elif re.search(rf"\b{re.escape(term)}\b", lower):
            # Single terms only attach when unambiguous (one owning theme) - a word
            # shared by three themes is noise, a word owned by one is signal.
            if len(slugs) == 1:
                themes.update(s for s in slugs if allowed(term, s))

    symbols = detect_symbols(text)
    for sym in symbols:
        themes.add(symbol_theme_map()[sym])

    return Attachment(matched_themes=tuple(sorted(themes)), symbols=symbols)
