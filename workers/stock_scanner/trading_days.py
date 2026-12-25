"""
The days a share's own exchange trades, from the lists the web app reads too (contracts/us-market-days.json and
contracts/asx-market-days.json; src/lib/market-calendar.ts says where each was read). A day that closes early is a
trading day. Prices are never asked: a day the source lost would look the same as a holiday.
"""

from __future__ import annotations

import json
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path

_CONTRACTS = Path(__file__).resolve().parents[2] / "contracts"


@lru_cache(maxsize=2)
def _calendar(exchange: str) -> tuple[date, date, frozenset[date]]:
    raw = json.loads((_CONTRACTS / f"{exchange}-market-days.json").read_text(encoding="utf-8"))
    return date.fromisoformat(raw["start"]), date.fromisoformat(raw["end"]), frozenset(date.fromisoformat(day) for day in raw["closed"])


def trading_days(symbol: str, first: str, last: str) -> list[str]:
    """Each day the exchange trades from `first` to `last`, both counted. Days outside its list are left out: a holiday
    is not known there."""
    start, end, closed = _calendar("asx" if symbol.upper().endswith(".AX") else "us")
    day, stop = max(date.fromisoformat(first), start), min(date.fromisoformat(last), end)
    days: list[str] = []
    while day <= stop:
        if day.weekday() < 5 and day not in closed:
            days.append(day.isoformat())
        day += timedelta(days=1)
    return days


def trading_day_after(symbol: str, day: str, count: int) -> str | None:
    """The `count`th day the exchange trades after `day`, not counting `day`. None outside its list, where it would be a guess."""
    start, _end, _closed = _calendar("asx" if symbol.upper().endswith(".AX") else "us")
    after = date.fromisoformat(day) + timedelta(days=1)
    if after < start:
        return None
    # Twice the days and a fortnight is more than any run of weekends and holidays takes out.
    days = trading_days(symbol, after.isoformat(), (after + timedelta(days=count * 2 + 14)).isoformat())
    return days[count - 1] if len(days) >= count else None
