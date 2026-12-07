"""Record every world market's completed sessions (board row 134).

One pass reads every instrument in contracts/world/instruments.json and upserts the sessions that
have closed. When the source restates a day already stored (a share split), that name's whole stored
history is written again, so an old price is never compared with a new one. It runs after Asia, after India and Singapore, after Europe and after the US, so there
is nothing to configure per region: each run takes whatever has finished since the last one, and a
missed or late run is made good by the next.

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
from workers.world_sessions.sessions import completed_sessions, load_contract, restated_days, rows_for

LOGGER = get_logger("world_sessions")

CHART = "https://query1.finance.yahoo.com/v8/finance/chart/{}?interval=1d&{}"
MAX_UNREAD_SHARE = 0.25
REWRITE_DAYS = 7  # recent rows are written again, so a corrected or late bar replaces the earlier one
_BATCH = 500
_PAGE = 1000  # the most rows one select returns


def fetch_chart(symbol: str, since: date | None = None) -> dict[str, Any]:
    """The last six months, or every day from `since`."""
    window = "range=6mo"
    if since is not None:
        start = int(datetime(since.year, since.month, since.day, tzinfo=timezone.utc).timestamp())
        window = f"period1={start}&period2={int(datetime.now(timezone.utc).timestamp())}"
    response = requests.get(CHART.format(quote(symbol), window), headers={"User-Agent": "Mozilla/5.0"}, timeout=15)
    response.raise_for_status()
    result = (response.json().get("chart") or {}).get("result") or []
    if not result:
        raise ValueError("no chart in the answer")
    return result[0]


def stored_closes(client: Any, symbol: str) -> dict[date, float]:
    stored: dict[date, float] = {}
    start = 0
    while True:
        data = (
            client.table("world_sessions").select("session_date,close").eq("symbol", symbol)
            .order("session_date", desc=True).range(start, start + _PAGE - 1).execute().data
        ) or []
        stored.update({date.fromisoformat(row["session_date"]): float(row["close"]) for row in data})
        if len(data) < _PAGE:
            return stored
        start += _PAGE


def table_missing(client: Any) -> bool:
    try:
        client.table("world_sessions").select("symbol").limit(1).execute()
        return False
    except Exception as exc:  # noqa: BLE001 - only "no such table" means "not applied yet"
        if getattr(exc, "code", "") == "PGRST205":
            return True
        raise


def record(client: Any, contract: dict[str, Any], now: datetime, fetch: Callable[..., dict[str, Any]] = fetch_chart) -> tuple[int, list[str]]:
    """Returns (rows written, symbols that could not be read)."""
    written, unread = 0, []
    for instrument in contract["instruments"]:
        symbol = instrument["symbol"]
        try:
            chart = fetch(symbol)
            market = contract["markets"][instrument["exchange"]] if instrument["exchange"] else None
            sessions, zone = completed_sessions(chart, market, now, contract["settle_minutes"])
            if not sessions:
                unread.append(symbol)
                continue
        except Exception as exc:  # noqa: BLE001 - one bad symbol must not cost the others
            LOGGER.warning("%s not read: %s", symbol, describe_error(exc))
            unread.append(symbol)
            continue
        stored = stored_closes(client, symbol)
        moved = restated_days(stored, sessions)
        after = max(stored) - timedelta(days=REWRITE_DAYS) if stored else None
        if moved:
            after = min(stored)
            if after <= sessions[0].session_date:  # older than the usual window, or its first day
                try:
                    longer = fetch(symbol, after - timedelta(days=14))  # the days before give the first move
                    sessions, zone = completed_sessions(longer, market, now, contract["settle_minutes"])
                except Exception as exc:  # noqa: BLE001 - write nothing, so the next run tries again
                    LOGGER.warning("%s restated, full history not read: %s", symbol, describe_error(exc))
                    unread.append(symbol)
                    continue
        rows = rows_for(instrument, sessions, zone, after, now)
        for start in range(0, len(rows), _BATCH):
            client.table("world_sessions").upsert(rows[start : start + _BATCH], on_conflict="symbol,session_date").execute()
        written += len(rows)
        if moved and sessions:
            # A day the source no longer lists cannot be restated, and its old price would read as a move.
            # Only gaps inside what was just read count: a short answer removes nothing older.
            listed = {s.session_date for s in sessions}
            gone = sorted(d.isoformat() for d in stored if sessions[0].session_date < d < max(moved) and d not in listed)
            if gone:
                client.table("world_sessions").delete().eq("symbol", symbol).in_("session_date", gone).execute()
            LOGGER.info("%s restated: rewrote %s days, removed %s", symbol, len(rows), len(gone))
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
