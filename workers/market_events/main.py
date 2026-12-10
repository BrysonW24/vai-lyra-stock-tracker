"""Record market moves worth a look, from the world sessions already stored (board row 24).

Off unless MARKET_EVENTS_ENABLED=1. It writes rows to market_events and sends nothing.

Run: python -m workers.market_events.main
"""

from __future__ import annotations

import os
from datetime import date, datetime, timedelta, timezone
from typing import Any

from workers.market_events.detect import detect_day, load_contract, symbols_read, thread
from workers.market_events.names import daily_closes, detect_name
from workers.market_events.scheduled import scheduled_events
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
    if event["kind"] in ("name_move", "drawdown"):
        return {
            "source_name": "Yahoo Finance hourly bars, stored by Lyra",
            "source_url": f"https://finance.yahoo.com/quote/{quote(str(event['subject']), safe='')}/",
            "read_at": first.get("read_at"),
        }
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


def record_names_and_schedule(client: Any, contract: dict[str, Any], now: datetime) -> tuple[int, int]:
    """Name moves and drawdowns (threaded, then written) and the scheduled events. Returns (names, scheduled)."""
    events = name_events(client, contract, now)
    if events:
        history = load_events(client, now.date() - timedelta(days=_HISTORY_DAYS))
        for event in thread(contract, events, history):
            event.update(provenance_of(event))
            upsert_with_provenance(client, "market_events", event, "id")
    return len(events), write_scheduled(client, contract, now)


def universe_symbols(client: Any) -> set[str]:
    """The shared scanned universe only: never a name a reader added by hand (those must not enter a shared table)."""
    from workers.stock_scanner.supabase_repo import every_row

    rows = every_row(lambda: client.table("stock_tickers").select("symbol").eq("is_active", True).eq("scan_enabled", True).order("symbol"))
    return {row["symbol"] for row in rows}


def name_events(client: Any, contract: dict[str, Any], now: datetime) -> list[dict[str, Any]]:
    """One-day moves and drawdowns for the scanned universe, from the stored hourly candles."""
    from workers.stock_scanner.supabase_repo import every_row

    rules = contract["names"]
    since_day = (now.date() - timedelta(days=contract["lookback_days"])).isoformat()
    first_candle = (now - timedelta(days=int(rules["lookback_days"]))).isoformat()
    by_symbol: dict[str, list[dict[str, Any]]] = {}
    for symbol in sorted(universe_symbols(client)):
        by_symbol[symbol] = every_row(
            lambda symbol=symbol: client.table("stock_candles").select("candle_time,close,source,created_at")
            .eq("symbol", symbol).eq("timeframe", rules["timeframe"]).gte("candle_time", first_candle).order("candle_time")
        )
    events: list[dict[str, Any]] = []
    for symbol, candles in by_symbol.items():
        closes = daily_closes(symbol, candles, now, int(rules["min_bars_per_session"]))
        events += detect_name(symbol, closes, rules, since_day)
    return events


def write_scheduled(client: Any, contract: dict[str, Any], now: datetime) -> int:
    """Scheduled events from the day before. An earnings date that moved replaces the old row, never sits beside it."""
    from workers.stock_scanner.supabase_repo import every_row

    today = now.date()
    horizon = (today + timedelta(days=int(contract["scheduled"]["notice_days"]))).isoformat()
    earnings = every_row(lambda: client.table("company_events").select("event_id,event_date,event_type,ticker,title").eq("event_type", contract["scheduled"]["earnings_event_type"]).gte("event_date", today.isoformat()).lte("event_date", horizon).order("event_id"))
    dividends = every_row(lambda: client.table("dividends").select("symbol,ex_date,amount,currency,source_name,source_url,read_at").gte("ex_date", today.isoformat()).lte("ex_date", horizon).order("symbol"))
    rows = scheduled_events(today, now.isoformat(), int(contract["scheduled"]["notice_days"]), earnings, dividends, universe_symbols(client))
    for row in rows:
        if row["subject"].startswith("earnings:"):
            # The company moved its date: the row for the old date must not stay.
            client.table("market_events").delete().eq("kind", "scheduled").eq("subject", row["subject"]).gte("session_date", today.isoformat()).neq("session_date", row["session_date"]).execute()
        upsert_with_provenance(client, "market_events", row, "id")
    return len(rows)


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
        names, scheduled = record_names_and_schedule(repo.client, contract, datetime.now(timezone.utc))
        LOGGER.info("market events: name_moves_and_drawdowns=%s scheduled=%s", names, scheduled)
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
