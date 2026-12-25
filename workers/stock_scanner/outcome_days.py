"""Which stored price a setup's result is read from: the same hour on the Nth day its own exchange trades.

The results used to be read by counting hourly prices, seven to a day. A day that closes early has about four, so a
result that ran across one was read some hours late, and for a setup flagged late in the day that was the next trading
day. Days now come from the exchange's calendar (trading_days.py), never from a count of prices.

  * The price is the one at the setup's own hour, by the exchange's clock, on that day.
  * If the day has no price at that hour, it is the last one before it that day: on a day that closed early, the close.
  * If the day has none at or before that hour, it is the day's first. If the day has no price at all there is no
    result, never a price from another day.
  * Nothing is read until a price at or after that hour is stored, so a day still trading is never taken for a
    day that closed early.
"""

from __future__ import annotations

from bisect import bisect_right
from datetime import date, datetime
from typing import Sequence
from zoneinfo import ZoneInfo

from workers.stock_scanner.trading_days import trading_day_after

# Trading days to each result. The keys are the result columns' own endings.
HORIZON_DAYS = {"1d": 1, "5d": 5, "20d": 20, "60d": 60}

# In a stored row's `sample_horizon_bars`: the results in that row that were read by the calendar. A result not
# named there was read the old way, by counting hourly prices.
BY_DAY = "by_day"


def read_by_day(marker: object) -> set[str]:
    """The results a stored row says were read by the calendar."""
    named = marker.get(BY_DAY) if isinstance(marker, dict) else None
    return {str(h) for h in named} & set(HORIZON_DAYS) if isinstance(named, list) else set()


def marked(marker: object, by_day: set[str], otherwise: dict) -> dict:
    """`marker` with `by_day` named in it. A row with none read by the calendar keeps its marker as it is."""
    if not by_day:
        return dict(marker) if isinstance(marker, dict) else dict(otherwise)
    kept = {k: v for k, v in (marker if isinstance(marker, dict) else otherwise).items() if k != BY_DAY}
    return {**kept, BY_DAY: [h for h in HORIZON_DAYS if h in by_day]}


_US = ZoneInfo("America/New_York")
_ASX = ZoneInfo("Australia/Sydney")


def exchange_zone(symbol: str) -> ZoneInfo:
    """The clock the share's exchange keeps, chosen as trading_days.py chooses its calendar."""
    return _ASX if symbol.upper().endswith(".AX") else _US


def exchange_day(symbol: str, at: datetime) -> date:
    """The exchange's own date at `at`."""
    return at.astimezone(exchange_zone(symbol)).date()


def price_time_on_day(times: Sequence[datetime], symbol: str, start: datetime, days: int) -> datetime | None:
    """The time of the price a result `days` trading days after `start` is read from; None until it can be read.

    `times` are the times of the share's priced bars, oldest first.
    """
    if not times:
        return None
    zone = exchange_zone(symbol)
    local = start.astimezone(zone)
    day = trading_day_after(symbol, local.date().isoformat(), days)
    if day is None:
        return None
    target_day = date.fromisoformat(day)
    target = datetime.combine(target_day, local.time(), tzinfo=zone)
    if times[-1] < target:
        return None  # that hour has not happened yet, as far as the stored prices say
    at_or_before = bisect_right(times, target) - 1
    if at_or_before >= 0 and exchange_day(symbol, times[at_or_before]) == target_day:
        return times[at_or_before]
    after = at_or_before + 1
    if after < len(times) and exchange_day(symbol, times[after]) == target_day:
        return times[after]
    return None
