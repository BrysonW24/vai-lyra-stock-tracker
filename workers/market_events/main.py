"""Record market moves worth a look, from the world sessions already stored (board row 24).

Off unless MARKET_EVENTS_ENABLED=1. It writes rows to market_events and sends nothing.

Run: python -m workers.market_events.main
"""

from __future__ import annotations

import os
from datetime import date, datetime, timedelta, timezone
from typing import Any

from workers.market_events.detect import detect_day, load_contract, symbols_read, thread
from workers.market_events.read import load_events
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.provenance_columns import upsert_with_provenance
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("market_events")
_HISTORY_DAYS = 21


def provenance_of(event: dict[str, Any]) -> dict[str, Any]:
    """Source name, a link to the first instrument's quote page, and the time its session was read (row 525)."""
    from urllib.parse import quote

    names = (event.get("evidence") or {}).get("names") or []
    first = names[0] if names else {}
    symbol = first.get("symbol") or event["subject"]
    return {
        "source_name": "Yahoo Finance daily closes",
        "source_url": f"https://finance.yahoo.com/quote/{quote(str(symbol), safe='')}/",
        "read_at": first.get("read_at"),
    }


def record(client: Any, contract: dict[str, Any], today: date) -> tuple[int, list[str]]:
    """Returns (events written, symbols with no stored session in the window)."""
    since = today - timedelta(days=contract["lookback_days"])
    symbols = symbols_read(contract)
    stored = (
        client.table("world_sessions").select("symbol,session_date,close,previous_close,change,unit,source,read_at")
        .in_("symbol", symbols).gte("session_date", since.isoformat()).execute().data
    ) or []
    by_day: dict[str, dict[str, dict[str, Any]]] = {}
    for row in stored:
        by_day.setdefault(row["session_date"], {})[row["symbol"]] = row
    events = [event for day in sorted(by_day) for event in detect_day(contract, day, by_day[day])]
    if events:
        history = load_events(client, today - timedelta(days=_HISTORY_DAYS))
        # Oldest first, so the row an event follows is there before it.
        for event in thread(contract, events, history):
            event.update(provenance_of(event))
            upsert_with_provenance(client, "market_events", event, "id")
    return len(events), sorted(set(symbols) - {row["symbol"] for row in stored})


def table_missing(client: Any) -> bool:
    try:
        client.table("market_events").select("id").limit(1).execute()
        return False
    except Exception as exc:  # noqa: BLE001 - only "no such table" means "not applied yet"
        if getattr(exc, "code", "") == "PGRST205":
            return True
        raise


def main() -> None:
    if os.environ.get("MARKET_EVENTS_ENABLED") != "1":
        LOGGER.info("Market events are switched off (MARKET_EVENTS_ENABLED is not 1)")
        return
    repo = SupabaseRepository(load_settings())
    if not repo.enabled:
        LOGGER.info("Supabase not configured - nothing to detect")
        return
    if table_missing(repo.client):
        print("::notice::market_events does not exist yet (migration 080 not applied), so nothing was recorded.")
        return
    contract = load_contract()
    run_id = repo.create_run("market_events", "1d")
    try:
        written, unread = record(repo.client, contract, datetime.now(timezone.utc).date())
        total = len(symbols_read(contract))
        failed = len(unread) == total
        LOGGER.info("market events: written=%s symbols_without_a_session=%s", written, len(unread))
        repo.finish_run(run_id, status="failed" if failed else "success", tickers_scanned=total - len(unread), payload={"events": written, "not_read": unread})
    except Exception as exc:
        repo.finish_run(run_id, status="failed", error_message=describe_error(exc))
        LOGGER.error("Market events failed: %s", describe_error(exc))
        raise SystemExit(1) from None
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
