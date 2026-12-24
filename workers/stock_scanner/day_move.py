"""A name's move on its latest exchange day, from stored closes.

The scanner keeps hourly bars, so "the day's change" is not a stored figure: it is the last close of the
latest exchange day against the last close of the exchange day before it. The day is the exchange's own
(a US close is the day before in Sydney), and it is returned with the move so a message can say which
day the figure belongs to.
"""
from __future__ import annotations

from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo


def day_move(closes: list[tuple[datetime, float | None]], zone: ZoneInfo) -> tuple[float, date] | None:
    """(percent change, the exchange day it happened on), or None when there are not two days of closes."""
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
    return (last_of_day[latest][1] / last_of_day[before][1] - 1) * 100, latest
