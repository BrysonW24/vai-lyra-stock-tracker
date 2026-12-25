"""How a story names a company Lyra scans.

The companies come from the scanned list (stock_tickers), so a name added there is looked for the same night. This
file only says how a headline prints a name, and which names are too ordinary to look for on their own. Finnhub's
answer about one company is no proof that a story is about it: the story has to name it.

A name counts in one of three ways:
- its ticker written as one: "$MU" or "(NASDAQ: MU)". Bare only when it is in BARE_TICKERS: AI, ON, NET, TEAM, PATH
  and S are also words;
- its full name, or a short name checked here to mean the company and nothing else;
- any other single word (Block, Snap, Workday) only beside its ticker or a legal ending: "Snap Inc", "Block (XYZ)".

A name nobody has checked falls under the same rule as the contract matcher (one word needs eight letters and must
not be an everyday word), so a longer list needs no change here. It may miss stories; it should not add wrong ones.

MESSAGE_NAMES are matched by the older rule in relevance_engine.py, which stays as it is: see below.
"""

from __future__ import annotations

import json
import re
from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from workers.emerging_winner.usaspending_source import normalize_company_name, passes_single_token_guard
from workers.scout.attach import _CLAIM_ADVERT

# The 15 companies the Telegram reads take stored news about, and the word each is looked for by. The app reads the
# same file (src/lib/news/message-news.ts). Adding a name here changes what messages say, so it is the founder's call.
MESSAGE_NAMES: dict[str, str] = json.loads(
    (Path(__file__).resolve().parents[2] / "contracts" / "message-news-names.json").read_text()
)

# A second share of a company already looked for: it takes the same stories, so its two pages never disagree.
SAME_COMPANY = {"GOOG": "GOOGL"}

# Single words under eight letters, or cut from a longer name, checked to mean the company once PHRASES are out.
CHECKED = frozenset("""
    AIRBNB AKAMAI ARISTA ASML CISCO COINBASE DELL DROPBOX GITLAB HUBSPOT IBM INTEL INTUIT MARVELL MICRON MONGODB
    NEBIUS NETAPP NETFLIX NXP OKTA ORACLE PALANTIR PAYPAL QUALYS RAPID7 REDDIT ROBINHOOD ROBLOX SHOPIFY SKYWORKS
    SOFI SPOTIFY TESLA TWILIO UBER UIPATH VARONIS VERTIV ZSCALER
""".split())

# Names long enough to pass the contract matcher's rule that a headline also prints as ordinary words.
ORDINARY = frozenset({
    "COGNIZANT", "COHERENT", "MICROCHIP TECHNOLOGY", "QUANTUM COMPUTING", "ENERGY FUELS", "CATERPILLAR", "PROGRESSIVE",
    "DISCOVER", "CARNIVAL", "CONSTELLATION", "PRUDENTIAL", "TRAVELERS", "UNIVERSAL", "INTERNATIONAL", "ESSENTIAL",
})

# What a story prints that the list's own name does not give.
ALSO_PRINTED: dict[str, tuple[str, ...]] = {
    "AI": ("C3 AI",),
    "CDNS": ("Cadence Design",),
    "CTSH": ("Cognizant Technology",),
    "ON": ("onsemi",),
    "P": ("Pure Storage",),
    "SMCI": ("Super Micro", "Supermicro"),
    "SNAP": ("Snapchat",),
    "TSM": ("TSMC",),
    "ZM": ("Zoom Video Communications",),
}

# Tickers that are no word and no other body's initials, so a headline's "PLTR stock falls" names the company.
BARE_TICKERS = frozenset("""
    ABNB ADSK AFRM AKAM AMAT ANET ASML CDNS COHR CRWV CSCO CTSH DOCN ENTG ESTC FTNT GTLB INTC INTU KLAC LRCX MCHP MRVL
    NBIS NFLX NTAP NXPI ORCL PLTR PYPL QCOM QLYS RBLX RDDT SMCI SNPS SWKS TENB TSLA TWLO VRNS WDAY
""".split())

# Phrases that hold a name and are about something else. Taken out before any name is looked for.
PHRASES = tuple(re.compile(phrase, re.IGNORECASE) for phrase in (
    r"\barista records\b",
    r"\bmichael dell\b|\bdell (?:children|medical|seton|curry|comics|publishing|rapids)\b",
    r"\bcisco,? (?:texas|tx)\b|\bcisco kid\b",
    r"\bintel(?:ligence)? (?:chiefs?|agenc(?:y|ies)|committee|officials?|sharing|leaks?|briefings?|community|sources?|officers?)\b",
    r"\b(?:threat|house|senate|military|us|u\.s\.) intel\b",
    # A measure, by the words round it: a number alone may be a year or a count ("2026 Tesla sales").
    r"\b[\d.]+-micron\b|\bmicron (?:filters?|filtration|solutions)\b|\bsub-?micron\b",
    r"\b[\d.]+[- ]tesla (?:mri|magnets?|scanners?)\b",
    r"\bnikola tesla\b|\btesla coils?\b",
    r"\boracle (?:of omaha|park|arena|bones?|problem|networks?)\b",
    r"\breddit (?:users?|posts?|threads?|traders?|communit\w+|forums?|crowd|favou?rites?|ama|investors?)\b",
    r"\b(?:available|streaming|stream|streams|watch|listen|posted|post|wrote|shared|airs|airing) (?:now )?on (?:reddit|spotify|netflix|roblox|youtube)\b",
    r"\bapple podcasts?\b[^.]{0,12}\bspotify\b",
    r"\brobinhood foundation\b",
    r"\bsofi (?:stadium|tukker)\b",
    r"\btaiwan semiconductor industry\b",
    r"\buber[- ](?:bullish|bearish|rich|wealthy|cheap|luxury|cool)\b",
))

_LEGAL = {"inc", "incorporated", "corp", "corporation", "co", "company", "ltd", "limited", "plc", "nv", "holding", "holdings", "group"}
_TAILS = _LEGAL | {"technologies", "technology", "systems", "global", "markets", "networks", "communications", "solutions",
                   "semiconductors", "platforms", "international"}
_ENDING = r"(?:Inc|Incorporated|Corp|Corporation|Company|Ltd|Limited|PLC|N\.?V|Holdings?)(?![A-Za-z0-9])"
_EXCHANGE = r"(?:NYSE|NASDAQ|Nasdaq)(?:GS|GM|CM)?\s*:\s*"
# Neither side may join another word: "Tesla-backed" is a story about somebody else.
_START, _END = r"(?<![A-Za-z0-9-])", r"(?![A-Za-z0-9]|-[A-Za-z0-9])"


@dataclass(frozen=True)
class Names:
    """How one company is looked for: `alone` counts by itself, `beside` only beside its ticker or a legal ending."""

    symbol: str
    alone: tuple[str, ...]
    beside: tuple[str, ...] = ()


def _without(name: str, tails: set[str]) -> str:
    words = name.replace(",", " ").split()
    while len(words) > 1 and words[-1].lower().replace(".", "") in tails:
        words.pop()
    return " ".join(words)


def names_of(symbol: str, company_name: str) -> Names:
    """The names a story would print for a company on the scanned list."""
    full, short = _without(company_name, _LEGAL), _without(company_name, _TAILS)
    alone: list[str] = []
    beside: list[str] = []
    for name in dict.fromkeys((full, short)):
        plain = normalize_company_name(name)
        if not plain:
            continue
        # A name of several words is safe whole. One cut down to a single word has to be checked by hand.
        safe = plain in CHECKED or (plain not in ORDINARY and (name == full and passes_single_token_guard(plain)))
        (alone if safe else beside).append(name)
    return Names(symbol, tuple(dict.fromkeys((*alone, *ALSO_PRINTED.get(symbol, ())))), tuple(beside))


def companies_from(tickers: Iterable[Any]) -> dict[str, Names]:
    """Symbol -> names, for every scanned company the older rule does not already look for. A name two companies
    share is looked for by neither: a missed story is better than another company's."""
    found = {
        t.symbol.upper(): names_of(t.symbol.upper(), "" if t.symbol.upper() in SAME_COMPANY else t.company_name or "")
        for t in tickers
        if t.symbol.upper() not in MESSAGE_NAMES
    }
    held = Counter(name.upper() for names in found.values() for name in set(names.alone))
    taken = {name.upper() for name in MESSAGE_NAMES.values()}
    return {
        symbol: Names(symbol, tuple(n for n in names.alone if held[n.upper()] == 1 and n.upper() not in taken), names.beside)
        for symbol, names in found.items()
    }


@lru_cache(maxsize=None)
def _name(name: str) -> str:
    return r"[\s-]+".join(re.escape(word) for word in name.split())


@lru_cache(maxsize=None)
def _alone(name: str) -> re.Pattern[str]:
    # A name with a word in capitals (IBM, "ON Semiconductor") is matched exactly as written.
    exact = any(word.isupper() and len(word) > 1 for word in name.split())
    return re.compile(f"{_START}{_name(name)}{_END}", 0 if exact else re.IGNORECASE)


@lru_cache(maxsize=None)
def _beside(name: str, symbol: str) -> re.Pattern[str]:
    ticker = rf"\(\s*(?:{_EXCHANGE})?{re.escape(symbol)}(?:\s*:\s*(?:NYSE|NASDAQ|Nasdaq))?\s*\)"
    return re.compile(rf"{_START}{_name(name)}(?:,?\s+{_ENDING}|,?\s*{ticker})")


@lru_cache(maxsize=None)
def _ticker(symbol: str) -> re.Pattern[str]:
    bare = r"|(?<![A-Za-z0-9$.-])" if symbol in BARE_TICKERS else ""
    return re.compile(rf"(?:(?<![A-Za-z0-9])\$|\b{_EXCHANGE}{bare}){re.escape(symbol)}(?![A-Za-z0-9]|\.[A-Z])")


def prepared(headline: str, summary: str) -> str:
    """The text names are looked for in. Empty for a law firm's advert for a shareholder claim, which names a
    company and reports nothing about it."""
    if _CLAIM_ADVERT.search(headline):
        return ""
    text = f"{headline} / {summary}"
    for phrase in PHRASES:
        text = phrase.sub(" / ", text)
    return text


def _starts_as_a_name(printed: str, name: str) -> bool:
    """Every word that opens with a capital in the name opens with one in the story: "cisco" is not Cisco."""
    words = re.split(r"[\s-]+", printed)
    return all(not known[0].isupper() or word[0].isupper() for word, known in zip(words, name.split(), strict=False))


def how_named(text: str, company: Names) -> tuple[bool, bool]:
    """(by its ticker, by its name) in text from `prepared`."""
    by_name = any(
        _starts_as_a_name(found.group(0), name) for name in company.alone for found in _alone(name).finditer(text)
    ) or any(_beside(name, company.symbol).search(text) for name in company.beside)
    return _ticker(company.symbol).search(text) is not None, by_name
