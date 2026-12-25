"""What simply holding would have returned over the same hours as each setup.

A setup's return says little alone: in a falling market a good score still loses, in a rising one a useless
score still wins. So every labelled setup gets two yardsticks over its own window, first bar to last bar:

  * scan_return_*  - the plain average of every US name Lyra scans, the setup's own name included. It answers
                     "did the score pick better than picking any scanned name?"
  * index_return_* - the Nasdaq-100, through the QQQ fund. It answers "would an index fund have done better?"

Prices only, no dividends, as the setups themselves are measured. Pure functions over stored closes; the job
does the reading and writing.
"""

from __future__ import annotations

from bisect import bisect_right
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Iterable, Mapping

from workers.stock_scanner.outcome_days import price_time_on_day

INDEX_SYMBOL = "QQQ"
# An average of a handful of names is not the scan.
MIN_NAMES = 30
# A long weekend. A close older than this is a gap in the record, not the price at that hour.
MAX_CLOSE_AGE = timedelta(days=4)
# Stored closes from before a split are not restated, so a split reads as a crash or a leap. One bar that moves by
# almost exactly one of these ratios is taken for a split and its window is left out, never averaged in.
SPLIT_RATIOS = (2.0, 3.0, 4.0, 5.0, 6.0, 8.0, 10.0, 15.0, 20.0, 25.0, 30.0, 50.0)
SPLIT_TOLERANCE = 0.03

# Percent to a thousandth: a full-length float takes twice the room in the database and says nothing more.
STORED_DECIMALS = 3


@dataclass(frozen=True)
class CloseSeries:
    """One name's closes in time order. `times` keeps every bar, priced or not."""

    times: tuple[datetime, ...]
    closes: tuple[float | None, ...]
    split_times: tuple[datetime, ...]
    # The times of the bars that have a price, which is what a result is read from.
    priced_times: tuple[datetime, ...] = ()

    @classmethod
    def build(cls, points: Iterable[tuple[datetime, float | None]]) -> "CloseSeries":
        ordered = sorted(points, key=lambda point: point[0])
        splits: list[datetime] = []
        previous: float | None = None
        for at, close in ordered:
            if close is None or close <= 0:
                continue
            if previous is not None and _looks_like_split(previous, close):
                splits.append(at)
            previous = close
        return cls(
            times=tuple(at for at, _ in ordered),
            closes=tuple(close if close is not None and close > 0 else None for _, close in ordered),
            split_times=tuple(splits),
            priced_times=tuple(at for at, close in ordered if close is not None and close > 0),
        )

    def close_at(self, at: datetime) -> float | None:
        """The last close at or before `at`, or None when there is none recent enough."""
        index = bisect_right(self.times, at) - 1
        while index >= 0 and at - self.times[index] <= MAX_CLOSE_AGE:
            close = self.closes[index]
            if close is not None:
                return close
            index -= 1
        return None

    def split_between(self, start: datetime, end: datetime) -> bool:
        return any(start < at <= end for at in self.split_times)

    def return_between(self, start: datetime, end: datetime) -> float | None:
        if self.split_between(start, end):
            return None
        first, last = self.close_at(start), self.close_at(end)
        if first is None or last is None:
            return None
        return (last / first - 1) * 100

    def time_after(self, start: datetime, bars: int) -> datetime | None:
        """When the `bars`-th bar after the bar at `start` happened; None until it has. How results were read
        before the day fix, kept for the results that still stand as they were read then."""
        index = bisect_right(self.times, start) - 1
        if index < 0 or self.times[index] != start or index + bars >= len(self.times):
            return None
        return self.times[index + bars]

    def time_on_day(self, symbol: str, start: datetime, days: int) -> datetime | None:
        """When the price `days` trading days after the bar at `start` was made, as the labels read it
        (outcome_days.py); None until it can be read, and for a `start` that is not one of this name's priced bars."""
        index = bisect_right(self.priced_times, start) - 1
        if index < 0 or self.priced_times[index] != start:
            return None
        return price_time_on_day(self.priced_times, symbol, start, days)


def _looks_like_split(previous: float, close: float) -> bool:
    ratio = max(previous / close, close / previous)
    return any(abs(ratio / split - 1) <= SPLIT_TOLERANCE for split in SPLIT_RATIOS)


def is_us_name(symbol: str) -> bool:
    """A bare ticker is a US listing; .AX and other suffixed names trade other hours in another market."""
    return "." not in symbol


class Yardsticks:
    """The yardstick fields for any setup, from the scanned names' closes and the index's.

    Without an index series the index fields are left OUT, not set to null: the write is an upsert, and one night
    without the index must not wipe what earlier nights measured.
    """

    def __init__(self, scanned: Mapping[str, CloseSeries], index: CloseSeries | None, horizon_days: Mapping[str, int]) -> None:
        self._names = {symbol: series for symbol, series in scanned.items() if is_us_name(symbol)}
        self._index = index
        self._horizons = horizon_days
        # Setups share their hours, so each window is averaged once.
        self._averages: dict[tuple[datetime, datetime], float | None] = {}

    @property
    def has_index(self) -> bool:
        """Whether the index was read this run. Without it the index fields are left out of every row."""
        return self._index is not None

    def scans(self, symbol: str) -> bool:
        """Whether the name is one of those scanned now."""
        return symbol in self._names

    def _scan_average(self, start: datetime, end: datetime) -> float | None:
        window = (start, end)
        if window not in self._averages:
            returns = [value for series in self._names.values() if (value := series.return_between(start, end)) is not None]
            self._averages[window] = _stored(sum(returns) / len(returns)) if len(returns) >= MIN_NAMES else None
        return self._averages[window]

    def fields(self, symbol: str, start: datetime, own: CloseSeries | None = None) -> dict[str, float | None]:
        """The yardsticks to the price each result is read from by the calendar (outcome_days.py).

        `own` is the setup's own closes, for a name that is no longer scanned: its window is still its own.
        """
        own = self._names.get(symbol) or (own if is_us_name(symbol) else None)
        return self._fields(own, start, {h: own.time_on_day(symbol, start, days) if own else None for h, days in self._horizons.items()})

    def fields_by_count(self, symbol: str, start: datetime, bars: Mapping[str, int]) -> dict[str, float | None]:
        """The yardsticks to the price a result was read from before the day fix: so many hourly bars on."""
        own = self._names.get(symbol)
        return self._fields(own, start, {h: own.time_after(start, count) if own else None for h, count in bars.items()})

    def _fields(self, own: CloseSeries | None, start: datetime, ends: Mapping[str, datetime | None]) -> dict[str, float | None]:
        fields: dict[str, float | None] = {}
        for horizon, end in ends.items():
            # A split inside the setup's own window makes its return wrong, so it is compared with nothing.
            if own is None or end is None or own.split_between(start, end):
                scan = held = None
            else:
                scan = self._scan_average(start, end)
                held = _stored(self._index.return_between(start, end)) if self._index else None
            fields[f"scan_return_{horizon}"] = scan
            if self._index is not None:
                fields[f"index_return_{horizon}"] = held
        return fields


def _stored(value: float | None) -> float | None:
    return None if value is None else round(value, STORED_DECIMALS)
