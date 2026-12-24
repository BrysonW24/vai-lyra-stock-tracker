"""Which hourly bar comes just before another, so a level crossing is only ever called between two
bars that follow one another.

The scanner used to take "the bar before" by position in the list. When the price source leaves an
hour out, the bar before is two hours back, and a two-hour move was read as one hour's crossing.

Two bars follow one another in two cases only:
  1. They began exactly one hour apart. Nothing can be missing between them.
  2. The newer is the first hour of a session and the older is the last hour of the session before.
     For US names that comes from the repository's own contracts: contracts/us-market-days.json
     (closed days and short sessions) and the hourly grid contracts/us-hour-fixtures.json was written
     against - bars start on the half hour from 9:30am New York, the last at 3:30pm, or 12:30pm on a
     short session.

ASX names (.AX) have no such contract on main, so case 2 is narrower for them and says so: the newer
is the 10am Sydney open and the older is from 3pm or later on the weekday before. An ASX holiday
cannot be told from a missing day here, so a pair across one is not called consecutive.
"""
from __future__ import annotations

import json
from datetime import date, datetime, time, timedelta, timezone
from functools import lru_cache
from pathlib import Path

from workers.stock_scanner.candle_persistence import exchange_zone

_CONTRACT = Path(__file__).resolve().parents[2] / "contracts" / "us-market-days.json"
_HOUR = timedelta(hours=1)
_OPEN = time(9, 30)
_LAST, _LAST_SHORT = time(15, 30), time(12, 30)


@lru_cache(maxsize=1)
def _days() -> tuple[date, date, frozenset[date], frozenset[date]]:
    raw = json.loads(_CONTRACT.read_text(encoding="utf-8"))
    as_days = lambda values: frozenset(date.fromisoformat(value) for value in values)  # noqa: E731
    return date.fromisoformat(raw["start"]), date.fromisoformat(raw["end"]), as_days(raw["closed"]), as_days(raw["shortSessions"])


def _us_last_bar(day: date) -> time | None:
    """The start of the day's last hourly bar in New York, or None when there is no session. Outside
    the years the contract covers, a weekday is taken as a full session: holidays are not known there."""
    start, end, closed, short = _days()
    if day.weekday() >= 5 or (start <= day <= end and day in closed):
        return None
    return _LAST_SHORT if day in short else _LAST


def _us_last_hour_before_open(newer: datetime) -> datetime | None:
    """For a session's first hour (9:30am New York), the last hour of the session before; else None."""
    zone = exchange_zone("")
    local = newer.astimezone(zone)
    if _us_last_bar(local.date()) is None or local.time() != _OPEN:
        return None
    day = local.date()
    for _ in range(10):  # the longest closure in the contract is four days
        day -= timedelta(days=1)
        last = _us_last_bar(day)
        if last is not None:
            return datetime.combine(day, last, zone).astimezone(timezone.utc)
    return None


def _asx_overnight(older: datetime, newer: datetime) -> bool:
    zone = exchange_zone("X.AX")
    before, after = older.astimezone(zone), newer.astimezone(zone)
    weekday_before = after.date() - timedelta(days=3 if after.weekday() == 0 else 1)
    return after.weekday() < 5 and after.time() == time(10, 0) and before.date() == weekday_before and before.time() >= time(15, 0)


def follows(symbol: str, older: datetime | None, newer: datetime | None) -> bool:
    """Whether `older` is the completed hourly bar just before `newer` for this listing."""
    if older is None or newer is None or older.tzinfo is None or newer.tzinfo is None or older >= newer:
        return False
    if newer - older == _HOUR:
        return True
    if symbol.upper().endswith(".AX"):
        return _asx_overnight(older, newer)
    return _us_last_hour_before_open(newer) == older.astimezone(timezone.utc)
