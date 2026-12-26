"""One score a weekday, after the close, for companies outside the half-hourly scan.

The list and the newest readings are the same small table, `daily_scores` (migration 154): one row a company,
written over each time. A company is scored on the same hourly prices and by the same code as the scan
(added_names), so the two stored scores are the same measure. Most screens score a scanned company on daily
prices instead, so a screen showing one of these says it is from hourly prices. Nothing goes to the shared price, signal or alert
tables, so these companies never enter the market test, the alerts or the messages.

Off unless ENABLE_DAILY_SCORES is 'true'. The companies unasked longest go first and each group is saved as it
is read, so a run that stops early loses nothing and the next one goes on from there.

Run: python -m workers.daily_scores.main   (.github/workflows/nightly-maintenance.yml)
"""
from __future__ import annotations

import os
import time
from collections import Counter
from datetime import datetime, timezone
from typing import Any, Callable

from workers.coverage_rehearsal.main import RATE_LIMITED, STOP_AFTER_SILENT, Recording, why_not
from workers.stock_scanner import added_names
from workers.stock_scanner.candle_persistence import exchange_zone
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.market_data import create_provider
from workers.stock_scanner.models import Ticker
from workers.stock_scanner.supabase_repo import SupabaseRepository, every_row

LOGGER = get_logger("daily_scores")

TABLE = "daily_scores"
COLUMNS = "symbol,provider_symbol,company_name,country,currency,tried_at,score,signal_status,parts,close,session_day,read_at"
SAVE_EVERY = 50
# The job stops at 15 minutes. 501 companies took about 2 seconds each at the slowest measured, 0.2 at the usual.
TIME_LIMIT_SECONDS = 10 * 60


def switched_on() -> bool:
    return os.environ.get("ENABLE_DAILY_SCORES", "").strip().lower() == "true"


def reading(read: added_names.AddedRead, now: datetime) -> dict[str, Any]:
    score = read.signal.raw_payload
    return {
        "score": round(float(read.signal.signal_score), 2),
        "signal_status": read.signal.signal_status,
        "parts": {name: score[f"{name}_score"] for name in ("rsi", "macd", "price_location", "trend", "volume")},
        "close": read.latest.close,
        "session_day": read.latest.candle_time.astimezone(exchange_zone(read.ticker.symbol)).date().isoformat(),
        "read_at": now.isoformat(),
    }


def score_companies(
    rows: list[dict[str, Any]],
    provider: Any,
    settings: Any,
    save: Callable[[list[dict[str, Any]]], None],
    clock: Callable[[], float] = time.monotonic,
) -> dict[str, Any]:
    """Read each company, longest unasked first, and save as it goes. Returns the counts for the run log."""
    started, silent, scored, stopped = clock(), 0, 0, None
    seen, group, reasons = Recording(provider), [], Counter()
    asked = 0
    for row in sorted(rows, key=lambda row: (str(row["tried_at"] or ""), row["symbol"])):
        if clock() - started >= TIME_LIMIT_SECONDS:
            stopped = "out of time"
            break
        now = datetime.now(timezone.utc)
        ticker = Ticker(
            symbol=row["symbol"], provider_symbol=row["provider_symbol"], company_name=row["company_name"],
            country=row["country"], currency=row["currency"],
        )
        read = added_names.read_added_names(seen, settings, [ticker], now).get(ticker.symbol)
        asked += 1
        # Every row carries every column: a group is written in one request, which needs them alike.
        group.append({**row, "tried_at": now.isoformat(), **(reading(read, now) if read else {})})
        if read:
            scored += 1
        else:
            reasons[why_not(ticker, seen, now)] += 1
        if len(group) == SAVE_EVERY:
            save(group)
            group = []
        silent = 0 if seen.candles else silent + 1
        if seen.error == RATE_LIMITED or silent >= STOP_AFTER_SILENT:
            stopped = "Yahoo stopped answering"
            break
    if group:
        save(group)
    return {"listed": len(rows), "asked": asked, "scored": scored, "not_scored": dict(reasons), "stopped_early": stopped}


def main() -> int:
    if not switched_on():
        print("Daily scores are off (ENABLE_DAILY_SCORES), so nothing was read.")
        return 0
    settings = load_settings()
    repo = SupabaseRepository(settings)
    if not repo.enabled:
        LOGGER.info("Supabase not configured - nothing to score")
        return 0
    try:
        rows = every_row(lambda: repo.client.table(TABLE).select(COLUMNS).eq("enabled", True).order("symbol"))
    except Exception as exc:  # noqa: BLE001 - only "no such table" means "not applied yet"
        if getattr(exc, "code", "") == "PGRST205":
            print("::notice::daily_scores does not exist yet (migration 154 not applied), so nothing was scored.")
            return 0
        raise
    # A company the half-hourly scan covers has that score, and only that one.
    scanned = {ticker.symbol for ticker in repo.load_active_tickers()}
    rows = [row for row in rows if row["symbol"] not in scanned]
    run_id = repo.create_run(TABLE, "1d")
    try:
        counts = score_companies(
            rows, create_provider(settings.market_data_provider), settings,
            lambda group: repo.client.table(TABLE).upsert(group, on_conflict="symbol").execute(),
        )
    except Exception as exc:
        repo.finish_run(run_id, status="failed", error_message=describe_error(exc))
        LOGGER.error("Daily scores failed: %s", describe_error(exc))
        return 1
    LOGGER.info("Daily scores: %s", counts)
    # A night Yahoo refused must not look like a night that went well.
    good = not rows or counts["scored"] > counts["asked"] / 2
    repo.finish_run(run_id, status="success" if good else "failed", tickers_scanned=counts["scored"], payload=counts)
    return 0 if good else 1


if __name__ == "__main__":
    raise SystemExit(main())
