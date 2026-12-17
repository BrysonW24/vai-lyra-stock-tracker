"""
Horizon-2 EVENTS + IPO worker orchestrator.

Coordinates fetching calendar events + IPO data, computing event risk, and persistence.
Entry point: run_events_worker(settings, repo).

SINGLE-OPERATOR, research software (NOT advice).
Demo-safe: works with ZERO API keys. Flips live when FINNHUB_API_KEY env is set.
"""

from __future__ import annotations

import logging
from datetime import date, datetime, timedelta, timezone
from typing import Any

from workers.events_worker.event_risk_engine import event_risk_for_ticker
from workers.events_worker.events_provider import create_events_provider
from workers.finnhub_http import skip_without_key
from workers.stock_scanner.config import Settings
from workers.stock_scanner.supabase_repo import SupabaseRepository, every_row

from workers.stock_scanner.provenance_columns import upsert_with_provenance

logger = logging.getLogger(__name__)

# The provider's own page for each feed: the best origin link a calendar row has (Finnhub does not
# publish a page per event). Row 525.
EVENTS_SOURCE_URL = "https://finnhub.io/docs/api/earnings-calendar"
IPO_SOURCE_URL = "https://finnhub.io/docs/api/ipo-calendar"


def provenance(name: str, url: str) -> dict[str, str]:
    """Where a stored row came from and when it was read (migration 095)."""
    return {"source_name": name, "source_url": url, "read_at": datetime.now(timezone.utc).isoformat()}


def run_events_worker(settings: Settings, repo: SupabaseRepository) -> dict[str, Any]:
    """
    Run the events worker: fetch calendar events + IPO data, compute event risk, persist.

    Returns a summary dict with counts.
    """
    try:
        summary = {
            "status": "running",
            "events_fetched": 0,
            "ipos_fetched": 0,
            "event_risks_computed": 0,
            "tickers_processed": 0,
            "error": None,
        }

        # Load active tickers
        tickers = repo.load_active_tickers()
        if not tickers:
            logger.warning("No active tickers to process")
            summary["status"] = "no_tickers"
            return summary

        summary["tickers_processed"] = len(tickers)
        logger.info(f"Processing {len(tickers)} active tickers")

        # Create provider (Finnhub or Demo)
        provider = create_events_provider()

        # Fetch calendar events (30-day window). The two calendars fail independently: whatever
        # arrived is still stored, and the run is marked failed at the end.
        fetch_errors: list[str] = []
        try:
            events = provider.fetch_events(days=30)
            summary["events_fetched"] = len(events)
            logger.info(f"Fetched {len(events)} calendar events")
        except Exception as e:
            logger.error(f"Failed to fetch calendar events: {e}")
            fetch_errors.append(f"earnings calendar: {e}")
            events = []

        # Fetch IPO calendar
        try:
            ipos = provider.fetch_ipos()
            summary["ipos_fetched"] = len(ipos)
            logger.info(f"Fetched {len(ipos)} IPO records")
        except Exception as e:
            logger.error(f"Failed to fetch IPO calendar: {e}")
            fetch_errors.append(f"IPO calendar: {e}")
            ipos = []

        # Persist to Supabase ONLY when the source is live. The demo provider (used when
        # FINNHUB_API_KEY is unset) returns FABRICATED sample events/IPOs; persisting those to
        # the live company_events / ipos tables would show invented earnings + listings on the
        # user-facing calendar as if real. The demo run still fetches + logs for shape.
        #
        # NOT wrapped in try/except: this exact wrapper once caught the raise that the v0.42.0
        # honesty fix was built to propagate, set status="success" anyway, and the tables sat
        # empty under a green step. A persist failure must reach the outer handler and exit non-zero.
        if repo.enabled and provider.is_live:
            event_sources = _persist_events_to_supabase(repo, events)
            _sync_ipos(repo, ipos, getattr(provider, "last_ipo_read", None))
            # Event risk is derived from the events; only meaningful (and only persisted) for real ones.
            # With no earnings calendar every ticker would be written as "no event risk".
            if events:
                ambiguous = ambiguous_earnings_symbols(events)
                risk_events = [event for event in events if not (event.type == "earnings" and event.ticker and event.ticker.upper() in ambiguous)]
                if risk_events:
                    summary["event_risks_computed"] = _compute_and_persist_event_risks(repo, tickers, risk_events, event_sources)
        elif repo.enabled:
            logger.info("demo events provider (no FINNHUB_API_KEY) - fetched for shape, NOT persisted to live tables")

        if fetch_errors:
            summary["status"] = "failed"
            summary["error"] = "; ".join(fetch_errors)
            return summary

        summary["status"] = "success"
        logger.info(f"Events worker completed: {summary}")
        return summary

    except Exception as e:
        logger.error(f"Events worker failed: {e}", exc_info=True)
        return {
            "status": "failed",
            "error": str(e),
            "events_fetched": 0,
            "ipos_fetched": 0,
            "event_risks_computed": 0,
            "tickers_processed": 0,
        }


def ambiguous_earnings_symbols(events: list) -> set[str]:
    """A single pull with different upcoming dates for one name cannot certify either date."""
    dates_by_symbol: dict[str, set[str]] = {}
    for event in events:
        if event.type == "earnings" and event.ticker:
            dates_by_symbol.setdefault(event.ticker.upper(), set()).add(event.date)
    return {symbol for symbol, dates in dates_by_symbol.items() if len(dates) > 1}


def _persist_events_to_supabase(repo: SupabaseRepository, events: list, window_days: int = 30) -> dict[str, dict[str, str]]:
    """
    Persist calendar events to Supabase table `company_events`.
    Guarded: if client is None, return silently.
    """
    if not repo.client:
        logger.debug("Supabase not enabled; skipping event persistence")
        return {}

    # NOTE: this used to wrap the upsert in `except Exception: logger.error(...)` and return normally.
    # That made a write failure INVISIBLE: run_events_worker went on to set status="success", the
    # workflow step went green, and company_events sat at ZERO rows for months while the upsert was
    # rejected every single night (42P10 - the ON CONFLICT target was a partial index). A job that
    # fetches 21 events and stores none of them has FAILED; it must say so.
    # Let it raise: run_events_worker's handler marks the run failed, main() exits non-zero, and the
    # nightly records it. The per-worker guard in nightly-maintenance.yml means one bad source still
    # does not block outcome labeling or the digest.
    # Finnhub can list two different upcoming dates for one ticker in a single pull.
    # Neither is confirmed as the replacement, so publish neither until the source
    # resolves the ambiguity. RTEZ had both 14 and 21 Dec in the 10 Dec pull.
    ambiguous = ambiguous_earnings_symbols(events)
    if ambiguous:
        logger.warning("Skipping ambiguous earnings dates for %d ticker(s): %s", len(ambiguous), ", ".join(sorted(ambiguous)))

    records = []
    sources: dict[str, dict[str, str]] = {}
    for event in events:
        if event.type == "earnings" and event.ticker and event.ticker.upper() in ambiguous:
            continue
        record = {
            "event_id": event.id,
            "event_date": event.date,
            "event_type": event.type,
            "ticker": event.ticker,
            "title": event.title,
            "importance": event.importance,
            "created_at": datetime.now(timezone.utc).isoformat(),
            **provenance("Finnhub earnings and economic calendar", EVENTS_SOURCE_URL),
        }
        records.append(record)
        sources[event.id] = {key: record[key] for key in ("source_name", "source_url", "read_at")}

    if records:
        upsert_with_provenance(repo.client, "company_events", records, "event_id")
        logger.info(f"Persisted {len(records)} calendar events to Supabase")
    # A company that moves its earnings date gets a NEW event id (the id carries the date), so the old
    # row would sit on the calendar beside the new one. Within the window this pull covered, drop the
    # upcoming earnings rows the pull no longer lists. Only after a non-empty pull: an empty or failed
    # pull must never wipe the calendar.
    if records or ambiguous:
        removed = drop_moved_earnings(
            repo.client,
            {r["event_id"] for r in records if r["event_type"] == "earnings"},
            window_days,
            ambiguous_symbols=ambiguous,
        )
        if removed:
            logger.info(f"Dropped {removed} superseded or ambiguous upcoming earnings rows")
    return sources


def drop_moved_earnings(client, kept_ids: set[str], window_days: int = 30, today: date | None = None, ambiguous_symbols: set[str] | None = None) -> int:
    """Delete superseded dates; when a pull conflicts internally, delete both uncertain dates."""
    ambiguous_symbols = ambiguous_symbols or set()
    if not kept_ids and not ambiguous_symbols:
        return 0
    start = today or datetime.now(timezone.utc).date()
    end = start + timedelta(days=window_days)
    stored = (
        client.table("company_events")
        .select("event_id,ticker")
        .eq("event_type", "earnings")
        .gte("event_date", start.isoformat())
        .lte("event_date", end.isoformat())
        .execute()
        .data
        or []
    )
    stale = sorted(
        row["event_id"] for row in stored
        if (kept_ids and row["event_id"] not in kept_ids)
        or (row.get("ticker") or "").upper() in ambiguous_symbols
    )
    for i in range(0, len(stale), 100):
        client.table("company_events").delete().in_("event_id", stale[i : i + 100]).execute()
    return len(stale)


def _persist_ipos_to_supabase(repo: SupabaseRepository, ipos: list) -> None:
    """
    Persist IPO records to Supabase table `ipos`.
    Guarded: if client is None, return silently.
    """
    if not repo.client:
        logger.debug("Supabase not enabled; skipping IPO persistence")
        return

    # No try/except here for the same reason as _persist_events_to_supabase above:
    # a rejected write must fail the run, not decorate a green one with a log line.
    records = []
    for ipo in ipos:
        record = {
            "symbol": ipo.symbol,
            "company_name": ipo.company_name,
            "ipo_date": ipo.ipo_date,
            "exchange": ipo.exchange,
            "category": ipo.category,
            "status": ipo.status,
            "provider_status": ipo.provider_status,
            "offer_price": ipo.offer_price,
            **({"offer_price_high": ipo.offer_price_high} if ipo.offer_price_high is not None else {}),
            "shares_offered_m": ipo.shares_offered_m,
            "proceeds_usd_m": ipo.proceeds_usd_m,
            "valuation_usd_m": ipo.valuation_usd_m,
            "revenue_ttm_usd_m": ipo.revenue_ttm_usd_m,
            "revenue_growth_pct": ipo.revenue_growth_pct,
            "gross_margin_pct": ipo.gross_margin_pct,
            "net_income_usd_m": ipo.net_income_usd_m,
            "profitable": ipo.profitable,
            "employees": ipo.employees,
            "products": ipo.products or [],
            "notable_projects": ipo.notable_projects or [],
            "key_people": ipo.key_people or [],
            "description": ipo.description,
            "domain": ipo.domain,
            "created_at": datetime.now(timezone.utc).isoformat(),
            **provenance("Finnhub IPO calendar", IPO_SOURCE_URL),
        }
        records.append(record)

    if records:
        upsert_with_provenance(repo.client, "ipos", records, "symbol")
        logger.info(f"Persisted {len(records)} IPO records to Supabase")


def missing_ipo_symbols(stored: list[dict], read_symbols: set[str], window_from: str, window_to: str) -> list[str]:
    """Pure: stored listings still shown as upcoming or priced whose date sits inside the window a complete
    read covered, yet the read did not name them. They are no longer confirmed by the provider."""
    out = []
    for row in stored:
        day = str(row.get("ipo_date") or "")[:10]
        if row.get("status") not in ("upcoming", "priced") or not (window_from <= day <= window_to):
            continue
        symbol = row.get("symbol")
        if symbol and symbol not in read_symbols:
            out.append(symbol)
    return out


def _load_stored_ipos(repo: SupabaseRepository, read: dict | None) -> list[dict] | None:
    """The upcoming and priced listings stored inside the read's window, read BEFORE this run saves its own,
    so a name the run is about to add can never count as already stored. None when it cannot be read."""
    if not repo.client or not read or not read.get("complete"):
        return None
    try:
        return (
            repo.client.table("ipos")
            .select("symbol, ipo_date, status")
            .in_("status", ["upcoming", "priced"])
            .gte("ipo_date", read["from"])
            .lte("ipo_date", read["to"])
            .execute()
            .data
            or []
        )
    except Exception as exc:  # noqa: BLE001 - a failed read of what is stored means: mark nothing
        logger.warning(f"Could not read the stored IPO listings, marking nothing: {exc}")
        return None


def _sync_ipos(repo: SupabaseRepository, ipos: list, read: dict | None) -> int:
    """Read what is stored, save this read, then mark what the read no longer confirms - in that order."""
    stored = _load_stored_ipos(repo, read)
    _persist_ipos_to_supabase(repo, ipos)
    return _mark_missing_ipos(repo, ipos, read, stored)


def _mark_missing_ipos(repo: SupabaseRepository, ipos: list, read: dict | None, stored: list[dict] | None) -> int:
    """Stop showing a listing as upcoming when a complete, successful read covering its date no longer lists
    it. A failed, empty or partial read marks nothing. If the listing comes back, the next upsert restores it.
    `stored` is what was stored before this run saved anything; None (unreadable) marks nothing."""
    if not repo.client or not read or not read.get("complete") or stored is None:
        return 0
    # Overlap, at any size: how many STORED listings in the window this read also names. With none, or half or
    # fewer of them, the read is not the same calendar (truncated, or another feed's names): mark nothing.
    # A lone stored listing is therefore never marked (1 of 1 confirmed is 1 of 1; 0 of 1 is no overlap) - fine:
    # one listing cannot tell a thin calendar from a withdrawn one.
    named = {i.symbol for i in ipos}
    overlap = sum(1 for row in stored if row.get("symbol") in named)
    if stored and overlap * 2 <= len(stored):
        logger.warning(f"IPO read confirms {overlap} of {len(stored)} stored listings; marking nothing")
        return 0
    gone = missing_ipo_symbols(stored, named, read["from"], read["to"])
    if gone:
        repo.client.table("ipos").update({"status": "unconfirmed", "provider_status": "missing"}).in_("symbol", gone).execute()
        logger.info(f"Marked {len(gone)} IPO listings no longer confirmed by the provider: {gone}")
    return len(gone)


def _compute_and_persist_event_risks(
    repo: SupabaseRepository, tickers: list, events: list,
    event_sources: dict[str, dict[str, str]] | None = None,
) -> int:
    """
    Compute event risk for each active ticker and persist to Supabase.
    Returns the count of tickers with computed risk.
    Guarded: if client is None, skip persistence but still return count.
    """
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    count = 0

    # No blanket try/except: a compute or persist failure here used to log, return the
    # count as if the risks were stored, and leave the run green. Signal loading keeps
    # its own internal fallback (_load_latest_signals degrades to empty), but a rejected
    # event_risks write must fail the run.
    signals = _load_latest_signals(repo)
    signal_map = {s["symbol"]: s.get("status", "inactive") for s in signals}

    # Compute risk for each ticker
    risk_records = []
    for ticker in tickers:
        signal_status = signal_map.get(ticker.symbol, "inactive")

        # Convert event dataclasses to dicts for the engine
        event_dicts = []
        for event in events:
            event_dicts.append(
                {
                    "id": event.id,
                    "date": event.date,
                    "type": event.type,
                    "ticker": event.ticker,
                    "title": event.title,
                    "importance": event.importance,
                }
            )

        risk = event_risk_for_ticker(ticker.symbol, signal_status, event_dicts, today)
        count += 1

        contributors = [
            event for event in event_dicts
            if event.get("ticker") and event["ticker"].upper() == ticker.symbol.upper()
            and 0 <= (date.fromisoformat(event["date"]) - date.fromisoformat(today)).days <= 7
            and (
                (risk == "elevated" and event["importance"] == "high")
                or (risk == "moderate" and event["importance"] == "medium")
            )
        ]
        source = next((event_sources[event["id"]] for event in contributors if event_sources and event["id"] in event_sources), None)
        risk_records.append(
            {
                "symbol": ticker.symbol,
                "event_risk": risk,
                "risk_date": today,
                "computed_at": datetime.now(timezone.utc).isoformat(),
                "source_event_ids": [event["id"] for event in contributors] or None,
                "source_name": source["source_name"] if source else None,
                "source_url": source["source_url"] if source else None,
                "read_at": source["read_at"] if source else None,
            }
        )

    # Persist to Supabase if enabled
    if repo.client and risk_records:
        upsert_with_provenance(repo.client, "event_risks", risk_records, "symbol,risk_date")
        logger.info(f"Persisted event risk for {len(risk_records)} tickers")

    return count


def _load_latest_signals(repo: SupabaseRepository) -> list[dict]:
    """
    Load the LATEST signal per symbol from Supabase.

    Returns records with 'symbol' and 'status' keys ('strong_setup' | 'watchlist_setup' |
    'inactive'), matching what event_risk_for_ticker expects.

    Three bugs lived here and all three failed silently, leaving every ticker "inactive" and the
    whole event-risk layer inert:
      1. it queried table "signals", which has never existed (the table is stock_signals) - Postgres
         answered PGRST205 every night and the except-branch swallowed it;
      2. it selected column "status", but the column is "signal_status";
      3. it built the map with a dict comprehension over a newest-first list, so the OLDEST row won
         for each symbol. Newest must win.
    Guarded: if client is None, return empty list.
    """
    if not repo.client:
        return []

    try:
        rows = every_row(
            lambda: repo.client.table("stock_signals")
            .select("id, symbol, signal_status, created_at")
            .order("created_at", desc=True)
            .order("id")
        )
    except Exception as e:
        logger.warning(f"Failed to load latest signals: {e}")
        return []

    # Rows arrive newest-first, so the first time a symbol appears is its latest signal.
    latest: dict[str, dict] = {}
    for row in rows:
        symbol = row.get("symbol")
        if not symbol or symbol in latest:
            continue
        latest[symbol] = {"symbol": symbol, "status": row.get("signal_status") or "inactive"}
    return list(latest.values())


def main() -> None:
    """CLI entrypoint so the scheduler can actually run this worker.

    (The run_* orchestrator existed with no caller - `python -m
    workers.events_worker.main`, scheduled by nightly-maintenance.yml, is the fix.)
    """
    from workers.stock_scanner.config import load_settings

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    settings = load_settings()
    repo = SupabaseRepository(settings)
    if skip_without_key("Events", repo):
        return
    summary = run_events_worker(settings, repo)
    # Fail on anything that is not an explicit good outcome. Checking == "failed" left a
    # hole: an unexpected status (like the fatal handler's "error" in the fundamentals
    # worker) exited 0 and the nightly stayed green through a total crash.
    if summary.get("status") not in ("success", "no_tickers"):
        raise SystemExit("events worker failed: " + str(summary.get("error") or summary.get("status")))


if __name__ == "__main__":
    main()
