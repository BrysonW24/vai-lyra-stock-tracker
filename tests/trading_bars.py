"""Hourly bar times as an exchange makes them: seven to a full day, by its own clock, none on a day it is closed."""

from __future__ import annotations

from datetime import datetime, timedelta

from workers.stock_scanner.outcome_days import exchange_zone
from workers.stock_scanner.trading_days import trading_days

FULL_DAY = 7


def bar_times(start: datetime, count: int, symbol: str = "NVDA", bars_on: dict[str, int] | None = None) -> list[datetime]:
    """`count` bar times from `start`, which is a day's first bar. Each day the exchange trades has seven, an hour
    apart from the same local hour, but for the days in `bars_on` (YYYY-MM-DD: how many), such as an early close."""
    zone = exchange_zone(symbol)
    first = start.astimezone(zone)
    days = trading_days(symbol, first.date().isoformat(), (first.date() + timedelta(days=count)).isoformat())
    times: list[datetime] = []
    for day in days:
        opened = datetime.fromisoformat(day).replace(hour=first.hour, minute=first.minute, tzinfo=zone)
        for hour in range((bars_on or {}).get(day, FULL_DAY)):
            times.append((opened + timedelta(hours=hour)).astimezone(start.tzinfo))
            if len(times) == count:
                return times
    return times
