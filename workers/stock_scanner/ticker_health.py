"""Is this ticker still the company we think it is, and still trading?

A symbol outlives its company. ANSS was Ansys; after the acquisition the same four letters began
returning a short ETF, and the scanner scored that fund and showed it as Ansys. QRVO simply stopped
printing bars and kept its last score. Neither raises an error, so both have to be looked for.

A ticker that fails here is not scored: no score is better than a confident one about the wrong thing.
"""

from __future__ import annotations

import re
from datetime import date, datetime, timedelta

from workers.stock_scanner.models import Candle, Ticker

# Trading days without a new bar. Five tolerates a holiday week; a dead listing passes it quickly.
STALE_AFTER_WEEKDAYS = 5

_FUND_TYPES = {"ETF", "MUTUALFUND"}
# Words that say nothing about which company this is.
_GENERIC = {
    "the", "inc", "corp", "corporation", "company", "ltd", "limited", "plc", "group", "holding", "holdings",
    "class", "adr", "com", "technology", "technologies", "systems", "solutions", "platforms", "global",
    "international", "industries", "energy", "digital", "data",
}


def _words(name: str) -> list[str]:
    return [word for word in re.split(r"[^a-z0-9]+", name.lower()) if word]


def _names_agree(ours: str, theirs: str) -> bool:
    """True unless the two names share nothing distinctive. Lenient on purpose: "Alphabet Class A"
    and "Alphabet Inc." agree, as do "MicroStrategy" and "Strategy Inc"."""
    our_words = [w for w in _words(ours) if len(w) > 1 and w not in _GENERIC]
    their_words = [w for w in _words(theirs) if len(w) > 1 and w not in _GENERIC]
    if not our_words or not their_words:
        return True
    our_joined, their_joined = "".join(_words(ours)), "".join(_words(theirs))
    initials = "".join(w[0] for w in _words(theirs))
    return (
        any(w in their_joined for w in our_words)
        or any(len(w) > 3 and w in our_joined for w in their_words)
        or (len(our_joined) > 2 and initials.startswith(our_joined))  # "AMD", "TSMC"
    )


def _weekdays_after(last: date, today: date) -> int:
    return sum((last + timedelta(days=n)).weekday() < 5 for n in range(1, (today - last).days + 1))


def unhealthy_reason(ticker: Ticker, candles: list[Candle], listing: dict | None, now: datetime) -> str | None:
    """Why this ticker must not be scored, or None. `listing` is what the provider says the symbol is
    ({"name", "type"}); without it only the age of the bars can be judged."""
    if listing:
        name, kind = listing.get("name") or "", str(listing.get("type") or "").upper()
        company = ticker.company_name or ""
        known_name = company and company.upper() != ticker.symbol.upper()
        if kind in _FUND_TYPES and known_name and not _names_agree(company, name):
            return f"the symbol now trades as a fund ({name})"
        if kind not in _FUND_TYPES and known_name and name and not _names_agree(company, name):
            return f"the provider calls it \"{name}\", we call it \"{company}\""
    if candles:
        age = _weekdays_after(max(c.candle_time for c in candles).date(), now.date())
        if age > STALE_AFTER_WEEKDAYS:
            return f"no new bar for {age} trading days"
    return None
