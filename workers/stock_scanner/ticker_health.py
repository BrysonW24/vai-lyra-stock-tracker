"""Is this ticker still the company we think it is, and still trading?

A symbol outlives its company. ANSS was Ansys; after the acquisition the same four letters began
returning a short ETF, and the scanner scored that fund and showed it as Ansys. QRVO simply stopped
printing bars and kept its last score. Neither raises an error, so both have to be looked for.

A ticker that fails here is not scored: no score is better than a confident one about the wrong thing.

Three checks: the provider's name and type against ours, the age of the bars, and (price_continuity_reason) the
provider's price against the last close we stored, with splits divided out. A refused name stays active and
scannable: it is retried every run and reported, with its reason, on the run record (payload.not_scored_reasons).
"""

from __future__ import annotations

import json
import math
import re
from collections.abc import Callable
from datetime import date, datetime, timedelta
from pathlib import Path

from workers.stock_scanner.models import Candle, Ticker

# Trading days without a new bar. Five tolerates a holiday week; a dead listing passes it quickly.
STALE_AFTER_WEEKDAYS = 5

_FUND_TYPES = {"ETF", "MUTUALFUND"}
# How far a price may sit from our last stored close, once splits are accounted for, before the symbol is
# held back. A bad tick or a gap-down stays well inside it; a different security does not.
CONTINUITY_RATIO = 3.0

# The rule's words, and the cases it is held to. The app's own price read (src/lib/market/same-company.ts) shares them.
CONTRACT = Path(__file__).resolve().parents[2] / "contracts" / "same-company.json"
# Words that say nothing about which company this is.
_GENERIC = frozenset(json.loads(CONTRACT.read_text(encoding="utf-8"))["generic_words"])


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


def renamed_to(symbol: str, company: str, name: str) -> bool:
    """Whether the provider's name for these letters is another security's. Needs both names: a ticker saved with no
    company name has nothing to compare."""
    known = bool(company) and company.upper() != symbol.upper()
    return known and bool(name) and not _names_agree(company, name)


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


def _day(value: datetime) -> str:
    return value.date().isoformat()


def price_continuity_reason(
    candles: list[Candle],
    stored: tuple[datetime, float] | None,
    read_splits: Callable[[], list[tuple[str, float]]] | None,
) -> str | None:
    """Why this symbol's price does not follow on from the close we already hold for it, or None.

    A reused symbol can keep the old company's name in our table and still pass the name check (no
    listing metadata, a name that shares a word). Its price gives it away: it starts nowhere near where
    the last stored bar ended.

    `stored` is our latest stored bar (time, close), `candles` the provider's priced bars. The provider's
    closes are restated for splits and ours are as they were written, so a real split shows up as the
    same jump. When the two closes are more than CONTINUITY_RATIO apart, the provider's split events
    after the stored bar are divided out; only a jump that is still there is refused. A first scan
    (nothing stored) has nothing to follow on from. If the splits cannot be read, the symbol is refused
    for that run and the reason says so. Nothing is stored for a refused symbol.
    """
    if stored is None or not candles:
        return None
    stored_time, stored_close = stored
    if not (math.isfinite(stored_close) and stored_close > 0):
        return None
    ordered = sorted(candles, key=lambda c: c.candle_time)
    # The provider's bar for the stored bar's own time (or the nearest before it); with no overlap, its first.
    bar = next((c for c in reversed(ordered) if c.candle_time <= stored_time), ordered[0])
    ratio = float(bar.close) / stored_close
    if 1 / CONTINUITY_RATIO <= ratio <= CONTINUITY_RATIO:
        return None
    jump = f"the provider's close is {bar.close:.2f} on {_day(bar.candle_time)}, our last stored close is {stored_close:.2f} on {_day(stored_time)}"
    try:
        events = read_splits() if read_splits else None
    except Exception:  # noqa: BLE001 - an unreadable split history is a reason to hold the symbol back, never a crash
        events = None
    if events is None:
        return f"{jump}, and its split history could not be read, so it is held back tonight"
    factor = 1.0
    for ex_date, split in events:
        if ex_date > _day(stored_time) and split > 0:
            factor *= split
    if 1 / CONTINUITY_RATIO <= ratio * factor <= CONTINUITY_RATIO:
        return None
    seen = f" even after {len(events)} recorded split(s)" if factor != 1.0 else " and no split explains it"
    return f"{jump}{seen}; it may now be a different security"
