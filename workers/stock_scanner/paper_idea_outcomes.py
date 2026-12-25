"""
Did the idea behind a pretend buy pay? The price move from the buy to the close on the 5th, 20th and
60th trading day after it, and the same for the index fund kept with it (paper_trade_ideas, migration
134). The days are counted from the day the price is from: a buy on a Sunday uses Friday's close, so
Monday is its first day. Rides the nightly outcome job and measures the way recorded calls are measured (call_outcomes.py).

The share's result is kept as soon as its own day was read. The index's is over exactly the same two days: when its
price for that day was not read it stays empty, never nought, and is filled in on a later night without touching the
share's. It is never kept before the share's.

A share sold since is still measured: the question is whether the idea paid, not what the reader made.
A result once kept is never written again. What a person bought is private and these logs are public:
counts only.
"""

from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any

from workers.stock_scanner.call_outcomes import HORIZONS, PAGE, History, YahooHistory, exchange_day, outcome_for
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.same_company import AnotherCompany, saved_names
from workers.stock_scanner.splits import quiet_source

LOGGER = get_logger("stock_scanner.paper_idea_outcomes")

TABLE = "paper_trade_ideas"
SHARE = tuple(f"return_{days}d" for days in HORIZONS)
INDEX = tuple(f"index_return_{days}d" for days in HORIZONS)
# Short of any of the share's results, or of any of the index's where there is a price to measure it from.
STILL_OPEN = ",".join((
    *(f"{share}.is.null" for share in SHARE),
    *(f"and(index_entry_price.not.is.null,{index}.is.null)" for index in INDEX),
))
# The trade holds the same price. It is read too, because the idea's own copy is empty when the server could not write it.
# The day that price is from is kept with the trade only.
COLUMNS = ",".join(("paper_trade_id", "symbol", "bought_at", "entry_price", "index_symbol", "index_entry_price", *SHARE, *INDEX, "paper_trades(entry_price,price_day:signal_snapshot->>priceDay)"))


def open_ideas(client: Any, columns: str, still_open: str) -> list[dict[str, Any]] | None:
    """Oldest first; the API returns 1,000 rows a page. All are read before any is written, so no page shifts.
    None when the table is not there yet, which is not an error; any other failure is raised."""
    rows: list[dict[str, Any]] = []
    while True:
        try:
            page = (
                client.table(TABLE)
                .select(columns)
                .or_(still_open)
                .order("bought_at")
                .order("paper_trade_id")
                .range(len(rows), len(rows) + PAGE - 1)
                .execute()
                .data
                or []
            )
        except Exception as error:  # noqa: BLE001 - re-raised unless the migration is simply not applied yet
            if getattr(error, "code", None) in {"42P01", "PGRST205"}:
                return None
            raise
        rows.extend(page)
        if len(page) < PAGE:
            return rows


def price_day(row: dict[str, Any]) -> str | None:
    """The day the price paid is from. None when it was not kept, or could not be right, and the day of the buy stands."""
    kept = (row.get("paper_trades") or {}).get("price_day")
    try:
        day = date.fromisoformat(str(kept)).isoformat()
    except ValueError:
        return None
    bought = exchange_day(str(row["symbol"]), datetime.fromisoformat(str(row["bought_at"]).replace("Z", "+00:00")))
    return day if day <= bought else None


def _returns(symbol: Any, price: Any, row: dict[str, Any], history: History, now: datetime) -> dict[str, Any]:
    """The results for one name that can be read, by day count. Empty when there is no name or price to measure from."""
    if not symbol or price is None:
        return {}
    update = outcome_for({"symbol": symbol, "price": price, "called_at": row["bought_at"]}, history, now, price_day(row))
    return {key: value for key, value in update.items() if key.startswith("return_")}


def label_pretend_buys(client: Any, history: History | None = None, now: datetime | None = None) -> int:
    """Fill what has closed since last night. A table not yet created is skipped, not an error."""
    if client is None:
        return 0
    now = now or datetime.now(timezone.utc)
    history = history or YahooHistory(saved_names(client))
    rows = open_ideas(client, COLUMNS, STILL_OPEN)
    if rows is None:
        LOGGER.info("paper_trade_ideas is not there yet - pretend buys skipped")
        return 0

    updated = share_unread = index_unread = another = 0
    for row in rows:
        share: dict[str, Any] = {}
        index: dict[str, Any] = {}
        price = row.get("entry_price")
        if price is None:
            price = (row.get("paper_trades") or {}).get("entry_price")
        # Read apart, so an unread index never holds back the share's own result.
        try:
            with quiet_source():
                share = _returns(row["symbol"], price, row, history, now)
        except AnotherCompany:
            another += 1
        except Exception:  # noqa: BLE001 - counted; one unreadable name must not stop the rest
            share_unread += 1
        try:
            with quiet_source():
                index = _returns(row.get("index_symbol"), row.get("index_entry_price"), row, history, now)
        except Exception:  # noqa: BLE001 - counted, as above
            index_unread += 1
        update = {key: value for key, value in share.items() if row.get(key) is None}
        for key, value in index.items():
            if row.get(f"index_{key}") is None and (key in update or row.get(key) is not None):
                update[f"index_{key}"] = value
        if not update:
            continue
        client.table(TABLE).update({**update, "results_updated_at": now.isoformat()}).eq("paper_trade_id", row["paper_trade_id"]).execute()
        updated += 1
    LOGGER.info("Pretend buys: open=%s updated=%s history_unread=%s index_unread=%s another_company=%s", len(rows), updated, share_unread, index_unread, another)
    if share_unread and share_unread + another == len(rows):
        raise RuntimeError("no price history could be read for any pretend buy")
    return updated
