"""Market mood: how nervous or confident US shares look at the last close, 0 to 100, always with its five parts.

It describes the day. It is not a signal to buy or sell, and no weight in it was tuned: run over prices from
2004 to 2026 it was low during falls and gave no steady warning before them.

The sum:
1. Five measures at the close, from the daily closes the job already holds in memory (Yahoo, plain closes).
2. Each is scored 0 to 100: the share of its own last WINDOW sessions that were lower, a tie counting half.
   The day itself is not in its own history, so a past day's score never uses a later price.
3. The reading is the plain average of the scores, rounded once, at the end.

A part counts only when everything it is worked out from has a close for the session asked about, and it has at
least MIN_HISTORY earlier days to compare with. An older score is never carried forward. With one part missing
the reading is the average of the other four and says so; with fewer than four there is no reading.

Pure: no network, no database, no clock.
"""

from __future__ import annotations

import math
import statistics
from typing import Any, Callable

Series = list[tuple[str, float]]
Closes = dict[str, list[float | None]]  # per symbol, one value for each session; None on a day without one

MARKET, BONDS, RISKY_BONDS = "SPY", "IEF", "HYG"
SECTORS = ("XLK", "XLF", "XLE", "XLV", "XLI", "XLY", "XLP", "XLU", "XLB", "XLRE", "XLC")
SOURCE = "Yahoo Finance"
WINDOW = 756  # sessions, about three years
MIN_HISTORY = 504  # about two years
MIN_PARTS = 4
MIN_SECTORS = 9  # XLRE began in 2015 and XLC in 2018, so older days have nine or ten
TREND_AVERAGE = 125
SECTOR_AVERAGE = 50
LOOK_BACK = 20
SESSIONS_A_YEAR = 252


def _full(values: list[float | None], end: int, length: int) -> list[float] | None:
    """The `length` closes ending at `end`, or None when any is missing."""
    if end + 1 < length:
        return None
    part = values[end + 1 - length : end + 1]
    return None if any(value is None for value in part) else part  # type: ignore[return-value]


def _from_average(values: list[float | None], end: int, length: int) -> float | None:
    """Percent above (or below) the average of the last `length` closes, today's included."""
    part = _full(values, end, length)
    return (part[-1] / (sum(part) / length) - 1) * 100 if part else None


def _change(values: list[float | None], end: int) -> float | None:
    if end < LOOK_BACK or values[end] is None or values[end - LOOK_BACK] is None:
        return None
    return (values[end] / values[end - LOOK_BACK] - 1) * 100  # type: ignore[operator]


def _ahead(closes: Closes, first: str, second: str, end: int) -> float | None:
    one, other = _change(closes[first], end), _change(closes[second], end)
    return None if one is None or other is None else one - other


def trend(closes: Closes, end: int) -> float | None:
    return _from_average(closes[MARKET], end, TREND_AVERAGE)


def calm(closes: Closes, end: int) -> float | None:
    """How much the market's daily moves varied, as a yearly rate, below zero so that a calmer day is higher."""
    part = _full(closes[MARKET], end, LOOK_BACK + 1)
    if not part:
        return None
    moves = [math.log(new / old) for old, new in zip(part, part[1:])]
    return -statistics.stdev(moves) * math.sqrt(SESSIONS_A_YEAR) * 100


def spread(closes: Closes, end: int) -> float | None:
    """Percent of the sector funds above their own average, of those old enough to have one."""
    gaps = [gap for symbol in SECTORS if (gap := _from_average(closes[symbol], end, SECTOR_AVERAGE)) is not None]
    return 100 * sum(gap > 0 for gap in gaps) / len(gaps) if len(gaps) >= MIN_SECTORS else None


def shares_or_bonds(closes: Closes, end: int) -> float | None:
    return _ahead(closes, MARKET, BONDS, end)


def appetite(closes: Closes, end: int) -> float | None:
    return _ahead(closes, RISKY_BONDS, BONDS, end)


# key, what it is worked out from, what its measure counts in, the measure
PARTS: tuple[tuple[str, tuple[str, ...], str, Callable[[Closes, int], float | None]], ...] = (
    ("trend", (MARKET,), "percent", trend),
    ("calm", (MARKET,), "percent", calm),
    ("spread", SECTORS, "percent", spread),
    ("shares_or_bonds", (MARKET, BONDS), "points", shares_or_bonds),
    ("appetite", (RISKY_BONDS, BONDS), "points", appetite),
)
SYMBOLS = tuple(dict.fromkeys(symbol for _, symbols, _, _ in PARTS for symbol in symbols))


def score(value: float, history: list[float]) -> float | None:
    """The share of `history` below `value`, 0 to 100, a tie counting half; None with too little to compare with."""
    if len(history) < MIN_HISTORY:
        return None
    below = sum(old < value for old in history)
    return 100 * (below + 0.5 * sum(old == value for old in history)) / len(history)


def average(scores: list[float]) -> int | None:
    """The reading: the plain average, a half rounding up, or None under MIN_PARTS scores."""
    return math.floor(sum(scores) / len(scores) + 0.5) if len(scores) >= MIN_PARTS else None


def market_mood(raw: dict[str, Series], session: str) -> dict[str, Any]:
    """The reading for one US session (an ISO date) with every part, its measure, its source and its date. A part
    that could not be scored is still listed, with a null score and why:
    not_read (nothing came back), behind (no close for the session), too_short (too little history)."""
    by_day = {symbol: {day: close for day, close in raw.get(symbol) or [] if day <= session and close > 0} for symbol in SYMBOLS}
    # The sessions everything is counted on: SPY's own, or the bond fund's when SPY has none for this one, so a
    # fault in one symbol is reported on the parts that use it and no other.
    days = sorted(by_day[MARKET if session in by_day[MARKET] or session not in by_day[BONDS] else BONDS])
    today = len(days) - 1
    closes: Closes = {symbol: [by_day[symbol].get(day) for day in days] for symbol in SYMBOLS}

    def part(key: str, symbols: tuple[str, ...], unit: str, measure: Callable[[Closes, int], float | None]) -> dict[str, Any]:
        read = [symbol for symbol in symbols if by_day[symbol]]
        needed = MIN_SECTORS if key == "spread" else len(symbols)
        on_the_day = [symbol for symbol in read if session in by_day[symbol]]
        # The date the part stands at: the session itself, or how far its slowest input had got.
        as_of = session if len(on_the_day) >= needed else min((max(by_day[symbol]) for symbol in read), default=None)
        entry: dict[str, Any] = {"part": key, "score": None, "measure": None, "unit": unit, "as_of": as_of,
                                 "source": SOURCE, "from": on_the_day or list(symbols)}
        if len(read) < needed:
            return {**entry, "why": "not_read"}
        if len(on_the_day) < needed:
            return {**entry, "why": "behind"}
        if not days or days[-1] != session:  # neither fund closed this session, so there is no calendar to count on
            return {**entry, "as_of": days[-1] if days else None, "why": "behind"}
        value = measure(closes, today)
        if value is None:
            return {**entry, "why": "too_short"}
        history: list[float] = []
        for end in range(today - 1, -1, -1):
            if len(history) == WINDOW:
                break
            if (old := measure(closes, end)) is not None:
                history.append(old)
        scored = score(value, history)
        return {**entry, "score": scored, "measure": round(value, 2), "why": None if scored is not None else "too_short"}

    parts = [part(*one) for one in PARTS]
    scores = [one["score"] for one in parts if one["score"] is not None]
    reading = average(scores)
    for one in parts:
        if one["score"] is not None:
            one["score"] = round(one["score"], 1)
    return {"as_of": session, "reading": reading, "parts_used": len(scores), "parts_total": len(PARTS), "parts": parts}
