"""Record every world market's completed sessions (board row 134).

One pass reads every instrument in contracts/world/instruments.json and upserts the sessions that
have closed. It runs after Asia, after India and Singapore, after Europe and after the US, so there
is nothing to configure per region: each run takes whatever has finished since the last one, and a
missed or late run is made good by the next.

A split restates every earlier close at the source, so any stored day that no longer matches is
written again too. Otherwise the older rows would stay unadjusted and read as a fall that never
happened.

Nothing is invented. A market with no new bar adds nothing. A symbol that could not be read is
named in the run record. More than a quarter unread turns the run red.

Run: python -m workers.world_sessions.main
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable
from urllib.parse import quote

import requests

from workers.stock_scanner.config import load_settings
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.supabase_repo import SupabaseRepository
from workers.world_sessions.sessions import completed_sessions, load_contract, rows_for

LOGGER = get_logger("world_sessions")

CHART = "https://query1.finance.yahoo.com/v8/finance/chart/{}?interval=1d&range=6mo"
MAX_UNREAD_SHARE = 0.25
REWRITE_DAYS = 7  # recent rows are written again, so a corrected or late bar replaces the earlier one
RESTATED = 1e-4  # an older close that differs by more than this was restated (a split)
_BATCH = 500


def fetch_chart(symbol: str) -> dict[str, Any]:
    response = requests.get(CHART.format(quote(symbol)), headers={"User-Agent": "Mozilla/5.0"}, timeout=15)
    response.raise_for_status()
    result = (response.json().get("chart") or {}).get("result") or []
    if not result:
        raise ValueError("no chart in the answer")
    return result[0]


def stored_closes(client: Any, symbol: str, since: date) -> dict[date, float]:
    """What is already recorded from `since` on: under 200 rows for the six months a read covers."""
    data = (
        client.table("world_sessions").select("session_date,close").eq("symbol", symbol)
        .gte("session_date", since.isoformat()).execute().data
    )
    return {date.fromisoformat(row["session_date"]): float(row["close"]) for row in data}


def table_missing(client: Any) -> bool:
    try:
        client.table("world_sessions").select("symbol").limit(1).execute()
        return False
    except Exception as exc:  # noqa: BLE001 - only "no such table" means "not applied yet"
        if getattr(exc, "code", "") == "PGRST205":
            return True
        raise


def record(client: Any, contract: dict[str, Any], now: datetime, fetch: Callable[[str], dict[str, Any]] = fetch_chart) -> tuple[int, list[str]]:
    """Returns (rows written, symbols that could not be read)."""
    written, unread = 0, []
    for instrument in contract["instruments"]:
        symbol = instrument["symbol"]
        try:
            chart = fetch(symbol)
            market = contract["markets"][instrument["exchange"]] if instrument["exchange"] else None
            sessions, zone = completed_sessions(chart, market, now, contract["settle_minutes"], us_calendar=instrument["exchange"] == "US")
            if not sessions:
                unread.append(symbol)
                continue
        except Exception as exc:  # noqa: BLE001 - one bad symbol must not cost the others
            LOGGER.warning("%s not read: %s", symbol, describe_error(exc))
            unread.append(symbol)
            continue
        stored = stored_closes(client, symbol, sessions[0].session_date)
        after = max(stored) - timedelta(days=REWRITE_DAYS) if stored else None
        restated = {
            s.session_date for s in sessions
            if s.session_date in stored and abs(s.close / stored[s.session_date] - 1) > RESTATED
        }
        rows = rows_for(instrument, sessions, zone, after, now, restated)
        for start in range(0, len(rows), _BATCH):
            client.table("world_sessions").upsert(rows[start : start + _BATCH], on_conflict="symbol,session_date").execute()
        written += len(rows)
    return written, unread


def main() -> None:
    repo = SupabaseRepository(load_settings())
    if not repo.enabled:
        LOGGER.info("Supabase not configured - nothing to record (demo mode)")
        return
    if table_missing(repo.client):
        print("::notice::world_sessions does not exist yet (migration 063 not applied), so nothing was recorded.")
        return
    contract = load_contract()
    total = len(contract["instruments"])
    run_id = repo.create_run("world_sessions", "1d")
    try:
        written, unread = record(repo.client, contract, datetime.now(timezone.utc))
        failed = len(unread) > total * MAX_UNREAD_SHARE
        LOGGER.info("world sessions: rows=%s read=%s unread=%s", written, total - len(unread), unread)
        if unread:
            print(f"::warning::{len(unread)} of {total} world instruments were not read: {', '.join(unread)}")
        repo.finish_run(
            run_id,
            status="failed" if failed else "success",
            tickers_scanned=total - len(unread),
            payload={"rows_written": written, "not_read": unread},
        )
    except Exception as exc:
        repo.finish_run(run_id, status="failed", error_message=describe_error(exc))
        LOGGER.error("World sessions failed: %s", describe_error(exc))
        raise SystemExit(1) from None
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
