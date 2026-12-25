"""
Was a pretend trade's stop or target reached? The first trading day after the buy whose low reached the
stop, and whose high reached the target (paper_trade_ideas, migration 134). Rides the nightly outcome job.

A day that could not be read ends the check there until it can: levels_checked_to is the last day with every
day up to it read. A weekday with no close for the share is a day not read, unless the exchange was shut. The
New York holidays are listed. For any other weekday that the index fund has no close for either, a source that
lost the day looks the same as a holiday, so it is waited for, and taken as a holiday only after a week.

It stops at the sale. Nobody can say from a day's low whether it came before or after a sale that same day, so
that day counts only when neither price was touched, or when the sale itself was at or past the one that was.

These mark a price: nothing is sold and nobody is told. What a person holds is private and these logs are
public: counts only.
"""

from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from typing import Any, Protocol
from zoneinfo import ZoneInfo

from workers.stock_scanner.call_outcomes import exchange_day
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.nyse_calendar import NYSE_HOLIDAYS
from workers.stock_scanner.paper_idea_outcomes import TABLE, open_ideas, price_day
from workers.stock_scanner.splits import YahooSplits, quiet_source, set_day

LOGGER = get_logger("stock_scanner.paper_idea_levels")

COLUMNS = (
    "paper_trade_id,symbol,bought_at,stop_price,target_price,stop_reached_on,target_reached_on,levels_checked_to,"
    "paper_trades(exit_time,exit_price,price_day:signal_snapshot->>priceDay)"
)
STILL_OPEN = "and(stop_price.not.is.null,stop_reached_on.is.null),and(target_price.not.is.null,target_reached_on.is.null)"
# A pretend sale is filled this far below the price it was made at (PAPER_SLIPPAGE_RATE, src/lib/edge/costs.ts), to the cent.
SLIPPAGE = 0.001
HALF_A_CENT = 0.005
# A sold trade whose days still cannot be read is left alone after this, or it would be asked for every night for good.
DAYS_AFTER_SALE = 30
# How long a weekday that neither the share nor the fund has is waited for before it is taken as a holiday.
DAYS_TO_WAIT = 7

Range = tuple[str, float, float]


class Ranges(Protocol):
    def splits(self, symbol: str) -> list[tuple[str, float]]: ...
    def daily_ranges(self, symbol: str, after: str) -> list[Range]: ...


class YahooRanges(YahooSplits):
    """Each day's low and high, restated for splits. A day with no close is left out; one with only a close uses it for both."""

    def __init__(self) -> None:
        super().__init__()
        self._ranges: dict[str, tuple[str, list[Range]]] = {}

    def daily_ranges(self, symbol: str, after: str) -> list[Range]:
        held = self._ranges.get(symbol)
        if held is None or after < held[0]:
            import yfinance as yf

            frame = yf.Ticker(symbol).history(start=after, auto_adjust=False, actions=False)
            days: list[Range] = []
            for stamp, bar in frame.iterrows():
                close = bar["Close"]
                if not (close == close and close > 0):
                    continue
                prices = [float(value) for value in (bar["Low"], bar["High"]) if value == value and value > 0]
                if len(prices) < 2:
                    prices = [float(close)] * 2
                days.append((stamp.date().isoformat(), prices[0], prices[1]))
            held = self._ranges[symbol] = (after, days)
        return held[1]


def _sale(row: dict[str, Any]) -> tuple[str, bool] | None:
    """(the session the sale belongs to, whether that session was still open). None while the shares are held."""
    symbol, sold = str(row["symbol"]), (row.get("paper_trades") or {}).get("exit_time")
    if not sold:
        return None
    australian = symbol.endswith(".AX")
    local = datetime.fromisoformat(str(sold).replace("Z", "+00:00")).astimezone(ZoneInfo("Australia/Sydney" if australian else "America/New_York"))
    session = str(set_day(str(sold), symbol))
    # On a day that closes early this still says open, which only makes the check more careful.
    is_open = session == local.date().isoformat() and local.weekday() < 5 and local.time() < (time(16, 10) if australian else time(16))
    return session, is_open


def levels_for(row: dict[str, Any], history: Ranges, now: datetime) -> dict[str, Any]:
    """What is new since the last check. Empty when no further day could be read."""
    symbol = str(row["symbol"])
    trade = row.get("paper_trades") or {}
    today = exchange_day(symbol, now)
    # Before the open the session is still the one before, so a buy at 9am on Monday is watched from Monday.
    bought = str(set_day(str(row["bought_at"]), symbol))
    checked = row.get("levels_checked_to")
    after = str(checked or bought)
    sale = _sale(row)
    if sale and checked and str(checked) >= sale[0]:
        return {}

    def wanted(day: str) -> bool:
        if day >= today or (sale and day > sale[0]):
            return False
        # Bought and sold in one session: its low and high can still show that neither price was touched.
        return day > after or (checked is None and sale == (day, True))

    # Asked from a week before, so there are always days. None means a lost connection, and then no gap could be seen.
    since = (date.fromisoformat(bought) - timedelta(days=7)).isoformat()
    australian = symbol.endswith(".AX")
    fund = {day for day, _low, _high in history.daily_ranges("STW.AX" if australian else "QQQ", since)}
    if not fund:
        raise ConnectionError("no days came back for the fund")
    days = {day: (low, high) for day, low, high in history.daily_ranges(symbol, since)}

    def shut(day: str) -> bool:
        on = date.fromisoformat(day)
        if not australian and on in NYSE_HOLIDAYS:
            return True
        return day not in fund and (date.fromisoformat(today) - on).days > DAYS_TO_WAIT

    first = date.fromisoformat(since)
    span = [first + timedelta(days=ahead) for ahead in range((date.fromisoformat(today) - first).days)]
    weekdays = {on.isoformat() for on in span if on.weekday() < 5}
    to_read = sorted(day for day in weekdays | fund | days.keys() if wanted(day) and (day in days or not shut(day)))
    if not to_read:
        return {}

    splits = history.splits(symbol)
    base = price_day(row) or exchange_day(symbol, datetime.fromisoformat(str(row["bought_at"]).replace("Z", "+00:00")))

    def restated(price: Any, since: str) -> float:
        value = float(price)
        for split_day, ratio in splits:
            if since < split_day <= today:
                value /= ratio
        return value

    stop, target = (None if row.get(name) is None else restated(row[name], base) for name in ("stop_price", "target_price"))
    update: dict[str, Any] = {}
    for day in to_read:
        if day not in days:
            break
        low, high = days[day]
        hit = {}
        if stop is not None and low <= stop:
            hit["stop_reached_on"] = day
        if target is not None and high >= target:
            hit["target_reached_on"] = day
        hit = {key: value for key, value in hit.items() if row.get(key) is None and key not in update}
        if hit and sale == (day, True):
            paid = trade.get("exit_price")
            at_stop = paid is not None and stop is not None and restated((float(paid) + HALF_A_CENT) / (1 - SLIPPAGE), day) <= stop
            at_target = paid is not None and target is not None and restated((float(paid) - HALF_A_CENT) / (1 - SLIPPAGE), day) >= target
            if ("stop_reached_on" in hit and not at_stop) or ("target_reached_on" in hit and not at_target):
                break
        update.update(hit)
        update["levels_checked_to"] = day
    return update


def label_levels(client: Any, history: Ranges | None = None, now: datetime | None = None) -> int:
    """Check the days that have closed since last night. A table not yet created is skipped, not an error."""
    if client is None:
        return 0
    now = now or datetime.now(timezone.utc)
    history = history or YahooRanges()
    rows = open_ideas(client, COLUMNS, STILL_OPEN)
    if rows is None:
        LOGGER.info("paper_trade_ideas is not there yet - stops and targets skipped")
        return 0
    long_sold = (now - timedelta(days=DAYS_AFTER_SALE)).date().isoformat()
    rows = [row for row in rows if (sale := _sale(row)) is None or sale[0] >= long_sold]

    updated = unread = 0
    for row in rows:
        try:
            with quiet_source():
                update = levels_for(row, history, now)
        except Exception:  # noqa: BLE001 - counted; one unreadable name must not stop the rest
            unread += 1
            continue
        if not update:
            continue
        client.table(TABLE).update(update).eq("paper_trade_id", row["paper_trade_id"]).execute()
        updated += 1
    LOGGER.info("Stops and targets on pretend buys: open=%s updated=%s history_unread=%s", len(rows), updated, unread)
    if rows and unread == len(rows):
        raise RuntimeError("no price history could be read for any pretend stop or target")
    return updated
