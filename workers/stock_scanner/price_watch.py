"""Which scanned names have had no new price for five trading days?

The scan already refuses to score such a name (ticker_health.py), but it only says so in its own log, so QRVO and
PSTG sat with an old price until someone counted. This runs in Nightly Maintenance and prints one word per name to
stdout, which the workflow adds to the night's failures, so the failure message names the stock.

It speaks on the fifth trading day without a price and on every fifth one after (a weekend repeats Friday's word),
not every night: a run that is red every night hides the next thing to break. On the days between, it leaves a warning in the log.

What to do about one: find out why (bought, new ticker, halted, or our fault), then switch it off and add it to
contracts/ended-listings.json so its holders are told.

Run: python -m workers.stock_scanner.price_watch   (.github/workflows/nightly-maintenance.yml)
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any

from workers.stock_scanner.config import load_settings
from workers.stock_scanner.daily_read import NEW_YORK, SESSION_CLOSE, _parse_time
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.morning_guide import NYSE_HOLIDAYS
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("stock_scanner.price_watch")

QUIET_DAYS = 5
SETTLES = timedelta(hours=2)  # the session's last bar is stored about 50 minutes after the close


def sessions_since(last: date, now: datetime) -> int:
    """US sessions that have ended, with time for their bars to be stored, after the day of `last`."""
    newest = now.astimezone(NEW_YORK) - SETTLES
    end = newest.date() if newest.time() >= SESSION_CLOSE else newest.date() - timedelta(days=1)
    days = (last + timedelta(days=n) for n in range(1, (end - last).days + 1))
    return sum(day.weekday() < 5 and day not in NYSE_HOLIDAYS for day in days)


def quiet_names(rows: list[dict[str, Any]], now: datetime) -> dict[str, int]:
    """Each scanned name with no price for five sessions or more, and for how many. A name that was never priced is
    counted from the day it was added."""
    quiet: dict[str, int] = {}
    for row in rows:
        bars = row.get("stock_candles") or []
        seen = _parse_time(bars[0].get("candle_time")) if bars else _parse_time(row.get("created_at"))
        if seen is None:
            continue
        count = sessions_since(seen.astimezone(NEW_YORK).date(), now)
        if count >= QUIET_DAYS:
            quiet[str(row["symbol"])] = count
    return quiet


def run(now: datetime | None = None) -> list[str]:
    """What the failure message should name tonight; empty when every name is priced or was named already."""
    now = now or datetime.now(timezone.utc)
    settings = load_settings()
    client = SupabaseRepository(settings).client
    if client is None:
        LOGGER.info("Supabase is not configured - nothing to watch.")
        return []
    rows = (
        client.table("stock_tickers")
        .select("symbol,created_at,stock_candles(candle_time)")
        .eq("is_active", True)
        .eq("scan_enabled", True)
        .eq("stock_candles.timeframe", settings.default_timeframe)
        .order("symbol")
        .order("candle_time", desc=True, foreign_table="stock_candles")
        .limit(1, foreign_table="stock_candles")
        .execute()
        .data
        or []
    )
    quiet = quiet_names(rows, now)
    for symbol, count in quiet.items():
        LOGGER.warning("price watch: %s has had no price for %d trading days", symbol, count)
    LOGGER.info("price watch: names=%d quiet=%d", len(rows), len(quiet))
    return [f"no-price-for-{count}-trading-days:{symbol}" for symbol, count in quiet.items() if count % QUIET_DAYS == 0]


if __name__ == "__main__":
    for line in run():
        print(line)
