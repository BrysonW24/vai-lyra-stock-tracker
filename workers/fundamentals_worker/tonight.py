"""Which companies the nightly accounts step reads, and in what order.

1. A company whose results came out since its last read.
2. The rest, longest since the last read first.
3. Companies with nothing stored take every second place, so a long list of new names cannot hold back the
   figures readers already see. They start at a different place each day, so a company the source has nothing
   for cannot keep the others waiting.

A company already read today is left out. Companies last read on the same day keep the order they came in.
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Callable, Iterable

# A company not read for this long counts as having nothing stored. A page stops comparing prices with others after 7 days.
LOOK_BACK_DAYS = 30
PAGE_ROWS = 1000
# How far down the whole list the start moves each weekday, for the companies with nothing stored: a little under the
# number of places they get in a night. The job runs once for each weekday.
NEW_NAMES_STEP = 100


def _all_rows(page: Callable[[int, int], Any]) -> Iterable[dict[str, Any]]:
    """Every row, a page at a time: the database hands over at most 1,000 in one answer."""
    start = 0
    while True:
        rows = page(start, start + PAGE_ROWS - 1).execute().data or []
        yield from rows
        if len(rows) < PAGE_ROWS:
            return
        start += PAGE_ROWS


def _newest_by_name(rows: Iterable[dict[str, Any]], name: str, day: str) -> dict[str, date]:
    newest: dict[str, date] = {}
    for row in rows:
        if not row.get(name) or not row.get(day):
            continue
        symbol, on = str(row[name]).upper(), date.fromisoformat(str(row[day])[:10])
        if symbol not in newest or on > newest[symbol]:
            newest[symbol] = on
    return newest


def last_reads(client: Any, today: date) -> dict[str, date]:
    """The newest day each company's figures were stored."""
    since = (today - timedelta(days=LOOK_BACK_DAYS)).isoformat()
    return _newest_by_name(
        _all_rows(
            lambda first, last: client.table("fundamental_snapshots")
            .select("symbol,snapshot_date")
            .gte("snapshot_date", since)
            .order("snapshot_date", desc=True)
            .order("symbol")
            .range(first, last)
        ),
        "symbol",
        "snapshot_date",
    )


def result_days(client: Any, today: date) -> dict[str, date]:
    """The newest day, up to today, that each company was due to report results (stored by the events step)."""
    since = (today - timedelta(days=LOOK_BACK_DAYS)).isoformat()
    return _newest_by_name(
        _all_rows(
            lambda first, last: client.table("company_events")
            .select("ticker,event_date")
            .eq("event_type", "earnings")
            .gte("event_date", since)
            .lte("event_date", today.isoformat())
            .order("event_date", desc=True)
            .order("ticker")
            .order("event_id")
            .range(first, last)
        ),
        "ticker",
        "event_date",
    )


def tonights_order(tickers: list[Any], read_on: dict[str, date], results_on: dict[str, date], today: date) -> list[Any]:
    """The companies still to read today, in the order above."""
    weekdays = today.toordinal() // 7 * 5 + min(today.weekday(), 4)
    start = weekdays * NEW_NAMES_STEP % len(tickers) if tickers else 0

    stored, unread = [], []
    for ticker in tickers:
        last = read_on.get(ticker.symbol.upper())
        if last is None:
            unread.append(ticker)
        elif last < today:
            stored.append(ticker)

    def place(ticker: Any) -> tuple[bool, date]:
        last = read_on[ticker.symbol.upper()]
        results = results_on.get(ticker.symbol.upper())
        # Results on the day of the last read may have come out after it, so that company is read once more.
        return (not (results is not None and last <= results), last)

    stored.sort(key=place)
    # The start is a place in the whole list, not in the unread part, which gets shorter every night.
    unread_symbols = {ticker.symbol for ticker in unread}
    unread = [ticker for ticker in tickers[start:] + tickers[:start] if ticker.symbol in unread_symbols]

    order: list[Any] = []
    for index in range(max(len(stored), len(unread))):
        order += stored[index : index + 1] + unread[index : index + 1]
    return order
