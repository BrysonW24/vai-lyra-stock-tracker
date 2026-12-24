"""A name's move on its latest exchange day, from stored closes.

The scanner keeps hourly bars, so "the day's change" is not a stored figure: it is the last close of the
latest exchange day against the last close of the exchange day before it. The day is the exchange's own
(a US close is the day before in Sydney), and it is returned with the move so a message can say which
day the figure belongs to.

Two things would make the figure something else under one day's name, so neither is given: a session missing
between the two days (that is two days' move), and a day whose last bar is not stored (that is a move from,
or to, the middle of a day).
"""
from __future__ import annotations

import json
from datetime import date, datetime, time, timedelta, timezone
from functools import lru_cache
from zoneinfo import ZoneInfo

from workers.world_sessions.sessions import US_MARKET_DAYS, skipped_between

_NEW_YORK = ZoneInfo("America/New_York")


@lru_cache(maxsize=1)
def _us_early_closes() -> frozenset[date]:
    return frozenset(date.fromisoformat(day) for day in json.loads(US_MARKET_DAYS.read_text())["shortSessions"])


def _is_us(zone: ZoneInfo) -> bool:
    return zone.key == _NEW_YORK.key


def read_to_the_close(stamp: datetime, zone: ZoneInfo) -> bool:
    """Is this the last hourly bar of its session? A bar is stored under the time it opens: 3:30pm in New
    York (12:30pm when the market closes early) and 3:00pm in Sydney."""
    local = (stamp.replace(tzinfo=timezone.utc) if stamp.tzinfo is None else stamp).astimezone(zone)
    if not _is_us(zone):
        return local.time() >= time(15, 0)
    return local.time() >= (time(12, 30) if local.date() in _us_early_closes() else time(15, 30))


def _session_missing(before: date, latest: date, zone: ZoneInfo) -> bool:
    """Was a session left out between the two days? New York is judged by its calendar. Sydney has none here,
    so a weekday with no bars counts as missing: after a holiday the figure is left off, never mislabelled."""
    between = [before + timedelta(days=n) for n in range(1, (latest - before).days)]
    return skipped_between(before, latest, [day for day in between if day.weekday() < 5], us_calendar=_is_us(zone))


def day_move(closes: list[tuple[datetime, float | None]], zone: ZoneInfo) -> tuple[float, date] | None:
    """(percent change, the exchange day it happened on), or None when the closes do not hold two whole
    sessions, one straight after the other."""
    last_of_day: dict[date, tuple[datetime, float]] = {}
    for stamp, close in closes:
        if close is None or close <= 0:
            continue
        moment = stamp.replace(tzinfo=timezone.utc) if stamp.tzinfo is None else stamp
        day = moment.astimezone(zone).date()
        if day not in last_of_day or moment >= last_of_day[day][0]:
            last_of_day[day] = (moment, float(close))
    if len(last_of_day) < 2:
        return None
    latest, before = sorted(last_of_day)[-1], sorted(last_of_day)[-2]
    if _session_missing(before, latest, zone) or not all(read_to_the_close(last_of_day[day][0], zone) for day in (before, latest)):
        return None
    return (last_of_day[latest][1] / last_of_day[before][1] - 1) * 100, latest
