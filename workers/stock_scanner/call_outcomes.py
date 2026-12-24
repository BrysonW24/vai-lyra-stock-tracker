"""
How each recorded call turned out (board rows 287 and 288): the daily close at the 5th, 20th and 60th
trading day after it, and the price move to that close. Rides the nightly outcome job.

The price kept with a call is the one the reader saw. Daily closes are restated for share splits, so
that price is divided by any split since the call before the two are compared. Dividends are not
counted: this is the price move only. Held names are private and these logs are public: counts only.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any, Protocol
from zoneinfo import ZoneInfo

from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.splits import YahooSplits, quiet_source

LOGGER = get_logger("stock_scanner.call_outcomes")

HORIZONS = (5, 20, 60)
TABLE = "call_records"
PAGE = 1000


class History(Protocol):
    def splits(self, symbol: str) -> list[tuple[str, float]]: ...
    def daily_closes(self, symbol: str, after: str) -> list[tuple[str, float]]: ...


class YahooHistory(YahooSplits):
    """Daily closes, each symbol asked once a run: rows are read oldest first, so the first ask reaches far enough back."""

    def __init__(self) -> None:
        super().__init__()
        self._closes: dict[str, tuple[str, list[tuple[str, float]]]] = {}

    def daily_closes(self, symbol: str, after: str) -> list[tuple[str, float]]:
        held = self._closes.get(symbol)
        if held is None or after < held[0]:
            import yfinance as yf

            start = date.fromisoformat(after) + timedelta(days=1)
            frame = yf.Ticker(symbol).history(start=start.isoformat(), auto_adjust=False, actions=False)
            closes = [] if frame.empty else [(stamp.date().isoformat(), float(value)) for stamp, value in frame["Close"].items() if value == value and value > 0]
            held = self._closes[symbol] = (after, closes)
        return held[1]


def exchange_day(symbol: str, when: datetime) -> str:
    return when.astimezone(ZoneInfo("Australia/Sydney" if symbol.endswith(".AX") else "America/New_York")).date().isoformat()


def outcome_for(row: dict[str, Any], history: History, now: datetime, price_day: str | None = None) -> dict[str, Any]:
    """The horizons that have closed and are not yet kept. Empty when there is nothing new. `price_day` is the day the
    price is from, when that is known and is not the day of the call."""
    symbol = str(row["symbol"])
    called = datetime.fromisoformat(str(row["called_at"]).replace("Z", "+00:00"))
    day = price_day or exchange_day(symbol, called)
    today = exchange_day(symbol, now)
    # Today's bar is still forming.
    closes = [(stamp, close) for stamp, close in history.daily_closes(symbol, day) if day < stamp < today]
    factor = 1.0
    for split_day, ratio in history.splits(symbol):
        if day < split_day <= today:
            factor *= ratio
    base = float(row["price"]) / factor
    update: dict[str, Any] = {}
    for bars in HORIZONS:
        if row.get(f"return_{bars}d") is None and len(closes) >= bars and base > 0:
            close = closes[bars - 1][1]
            update[f"close_{bars}d"] = round(close, 4)
            update[f"return_{bars}d"] = round((close / base - 1) * 100, 4)
    return update


def _open_calls(client: Any) -> list[dict[str, Any]]:
    """Every call still short of its last outcome, oldest first; the API returns 1,000 rows a page."""
    rows: list[dict[str, Any]] = []
    while True:
        page = (
            client.table(TABLE)
            .select("id,symbol,price,called_at,return_5d,return_20d,return_60d")
            .is_("return_60d", "null")
            .order("called_at")
            .order("id")
            .range(len(rows), len(rows) + PAGE - 1)
            .execute()
            .data
            or []
        )
        rows.extend(page)
        if len(page) < PAGE:
            return rows


def label_calls(client: Any, history: History | None = None, now: datetime | None = None) -> int:
    """Fill what has closed since last night. A table not yet created is skipped, not an error."""
    if client is None:
        return 0
    now = now or datetime.now(timezone.utc)
    history = history or YahooHistory()
    try:
        rows = _open_calls(client)
    except Exception as error:  # noqa: BLE001 - re-raised unless the migration is simply not applied yet
        if getattr(error, "code", None) in {"42P01", "PGRST205"}:
            LOGGER.info("call_records is not there yet - call outcomes skipped")
            return 0
        raise

    updated = unread = 0
    for row in rows:
        try:
            with quiet_source():
                update = outcome_for(row, history, now)
        except Exception:  # noqa: BLE001 - counted; one unreadable name must not stop the rest
            unread += 1
            continue
        if not update:
            continue
        client.table(TABLE).update({**update, "outcome_updated_at": now.isoformat()}).eq("id", row["id"]).execute()
        updated += 1
    LOGGER.info("Call outcomes: open=%s updated=%s history_unread=%s", len(rows), updated, unread)
    if rows and unread == len(rows):
        raise RuntimeError("no price history could be read for any recorded call")
    return updated
