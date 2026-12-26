"""Nightly crossover: read what the other workers already stored, find the names several independent
families are unusually active on, and rewrite `crossover_signals` (board row 526).

The engine (engine.py) is pure; this file only reads tables and writes the result. A family with too little
history for a name is "not measured" (no reading), never zero. Families read here: awards (`gov_awards`),
insider (`insider_buys`), market_events, news (`scout_items`) and tape (strong and watchlist setups in
`stock_signals`). Filings and institutions have no per-name daily history yet and are not read, and nothing
claims they are.

Run: python -m workers.crossover.main
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any

from workers.crossover.engine import (
    Crossover,
    Reading,
    Source,
    Weight,
    Z_UNUSUAL,
    describe,
    find_crossovers,
    zscore,
)
from workers.market_events.companies import EX_DIVIDEND, check_companies
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.supabase_repo import SupabaseRepository, every_row

LOGGER = get_logger("crossover")

WINDOW_DAYS = 14        # about ten trading days
BASELINE_DAYS = 80      # trailing windows measured over this long before the window


def daily_counts(days: list[date]) -> dict[date, int]:
    counts: dict[date, int] = defaultdict(int)
    for day in days:
        counts[day] += 1
    return counts


def window_reading(family: str, symbol: str, days: list[date], sources: list[Source], today: date, theme: str | None = None) -> Reading | None:
    """How unusual this window's item count is against the name's own trailing windows; None = not measured."""
    counts = daily_counts(days)

    def total(end: date) -> int:
        return sum(counts.get(end - timedelta(days=n), 0) for n in range(WINDOW_DAYS))

    now_total = total(today)
    # Only trailing windows that lie wholly inside the days that were loaded: a window cut short by the edge of
    # the data would count low and fake a spread.
    baseline = [total(today - timedelta(days=WINDOW_DAYS + n)) for n in range(BASELINE_DAYS - 2 * WINDOW_DAYS + 1)]
    z = zscore(now_total, baseline)
    if z is None or now_total == 0:
        return None
    return Reading(symbol, family, z, f"{now_total} in the last {WINDOW_DAYS} days", tuple(sources), theme)


# Insiders buy so rarely that a name's own past is mostly nothing, which leaves no spread to measure against. So the
# family has a plain rule instead: two different insiders is unusual, and each one more counts a step further.
INSIDER_CLUSTER = 2


def insider_reading(symbol: str, rows: list[dict[str, Any]], today: date, theme: str | None = None) -> Reading | None:
    """Unusual when two or more different insiders bought inside the window, leaving out plans set in advance."""
    start = today - timedelta(days=WINDOW_DAYS)
    fresh = [row for row in rows if not row.get("planned") and row.get("owner_cik") and (day := _day(row.get("filed_on"))) and start < day <= today]
    buyers = {row["owner_cik"] for row in fresh}
    if len(buyers) < INSIDER_CLUSTER:
        return None
    sources = tuple(Source("SEC Form 4", row["source_url"], str(row.get("read_at") or "")) for row in fresh if row.get("source_url"))
    return Reading(symbol, "insider", Z_UNUSUAL + len(buyers) - INSIDER_CLUSTER, f"{len(buyers)} insiders bought shares in the last {WINDOW_DAYS} days", sources, theme)


def _day(value: Any) -> date | None:
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def load_readings(client: Any, today: date, theme_of: dict[str, str]) -> tuple[list[Reading], dict[str, list[Weight]]]:
    since = (today - timedelta(days=BASELINE_DAYS + 1)).isoformat()

    def read(table: str, select: str, column: str) -> list[dict[str, Any]]:
        try:
            return every_row(lambda: client.table(table).select(select).gte(column, since).order(column).order(select.split(",")[0]))
        except Exception as exc:  # noqa: BLE001 - one unreadable source must not stop the rest
            LOGGER.warning("crossover: %s unreadable: %s", table, describe_error(exc))
            return []

    days: dict[tuple[str, str], list[date]] = defaultdict(list)
    sources: dict[tuple[str, str], list[Source]] = defaultdict(list)
    weights: dict[str, list[Weight]] = defaultdict(list)
    window_start = today - timedelta(days=WINDOW_DAYS)

    def add(family: str, symbol: str, day: date | None, source: Source | None) -> None:
        if not day:
            return
        days[(family, symbol)].append(day)
        if source and day > window_start:
            sources[(family, symbol)].append(source)

    for row in read("gov_awards", "id,kind,tickers,award_date,source_name,source_url,read_at", "award_date"):
        if row.get("kind") in ("new_contract", "small_contract"):
            continue  # the same contract can also be held as a named company's award: counting both doubles it
        day = _day(row.get("award_date"))
        for symbol in row.get("tickers") or []:
            add("awards", symbol, day, Source(row.get("source_name") or "Federal award", row["source_url"], str(row.get("read_at") or "")) if row.get("source_url") else None)
            if day and day > window_start:
                weights[symbol].append(Weight("government", "federal award in the window", 1.25))
    events = read("market_events", "id,subject,tickers,session_date,source_name,source_url,read_at", "session_date")
    # An ex-dividend notice counts only once its ticker is known to be the same company still. Only notices recent
    # enough to be counted or listed tonight are asked about; the rest are read as before.
    dated = [row for row in events if str(row.get("subject") or "").startswith(EX_DIVIDEND) and (day := _day(row.get("session_date"))) and day > window_start]
    refused, unread = check_companies(client, {symbol for row in dated for symbol in row.get("tickers") or []})
    left_out = {row["id"] for row in dated if set(row.get("tickers") or []) & (refused | unread)}
    for row in events:
        if row["id"] in left_out:
            continue
        day = _day(row.get("session_date"))
        for symbol in row.get("tickers") or []:
            add("market_events", symbol, day, Source(row.get("source_name") or "Market move", row["source_url"], str(row.get("read_at") or "")) if row.get("source_url") else None)
    for row in read("scout_items", "id,symbols,published_at,url,title,created_at", "published_at"):
        day = _day(row.get("published_at"))
        for symbol in row.get("symbols") or []:
            add("news", symbol, day, Source(str(row.get("title"))[:90], row["url"], str(row.get("created_at") or "")) if row.get("url") else None)
    for row in read("stock_signals", "id,symbol,candle_time,signal_status", "candle_time"):
        if row.get("signal_status") in ("strong_setup", "watchlist_setup"):
            add("tape", row["symbol"], _day(row.get("candle_time")), Source("Lyra scan", f"/tickers/{row['symbol']}", str(row.get("candle_time"))))

    readings = []
    for (family, symbol), stamps in days.items():
        reading = window_reading(family, symbol, stamps, sources[(family, symbol)], today, theme_of.get(symbol))
        if reading:
            readings.append(reading)
    bought: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in read("insider_buys", "accession,symbol,owner_cik,planned,filed_on,source_url,read_at", "filed_on"):
        bought[str(row["symbol"])].append(row)
    for symbol, rows in bought.items():
        reading = insider_reading(symbol, rows, today, theme_of.get(symbol))
        if reading:
            readings.append(reading)
    for symbol in {r.subject for r in readings}:
        if symbol.upper().endswith(".AX"):
            weights[symbol].append(Weight("domestic", "home-market listing", 1.15))
    return readings, dict(weights)


def to_row(crossover: Crossover, today: date) -> dict[str, Any]:
    return {
        "id": f"{crossover.kind}:{crossover.subject}",
        "kind": crossover.kind,
        "subject": crossover.subject,
        "window_end": crossover.window_end,
        "k": crossover.k,
        "intensity": crossover.intensity,
        "description": describe(crossover),
        "families": [
            {"family": r.family, "z": round(r.z, 2), "text": r.text, "sources": [{"name": s.name, "url": s.url, "read_at": s.read_at} for s in r.sources[:5]]}
            for r in crossover.families
        ],
        "names": crossover.names,
        "read_at": datetime.now(timezone.utc).isoformat(),
    }


def record(client: Any, rows: list[dict[str, Any]]) -> int:
    """Rewrite the table to exactly tonight's crossovers: upsert them, delete the ones that stopped holding."""
    keep = {row["id"] for row in rows}
    stored = {r["id"] for r in (client.table("crossover_signals").select("id").execute().data or [])}
    if rows:
        client.table("crossover_signals").upsert(rows, on_conflict="id").execute()
    gone = sorted(stored - keep)
    for start in range(0, len(gone), 100):
        client.table("crossover_signals").delete().in_("id", gone[start : start + 100]).execute()
    return len(rows)


def main() -> None:
    repo = SupabaseRepository(load_settings())
    if not repo.enabled:
        LOGGER.info("Supabase not configured - nothing to store")
        return
    try:
        repo.client.table("crossover_signals").select("id").limit(1).execute()
    except Exception as exc:  # noqa: BLE001 - only "no such table" means "not applied yet"
        if getattr(exc, "code", "") == "PGRST205":
            print("::notice::crossover_signals does not exist yet (migration 101 not applied), so nothing was recorded.")
            return
        raise
    today = datetime.now(timezone.utc).date()
    run_id = repo.create_run("crossover", "1d")
    try:
        from workers.crossover.themes import theme_by_symbol

        readings, weights = load_readings(repo.client, today, theme_by_symbol())
        rows = [to_row(c, today) for c in find_crossovers(readings, weights, today.isoformat())]
        written = record(repo.client, rows)
        LOGGER.info("crossover: crossovers=%s readings=%s", written, len(readings))
        repo.finish_run(run_id, status="success", payload={"crossovers": written, "readings": len(readings)})
    except Exception as exc:
        repo.finish_run(run_id, status="failed", error_message=describe_error(exc))
        LOGGER.error("Crossover failed: %s", describe_error(exc))
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
