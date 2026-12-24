"""The indicator job: fetch ten years of daily closes for every chart, compile the facts and the day's
summary, store them, and prune its own tables. Runs at 21:10 UTC Monday to Friday (indicators.yml).

It refetches history each run and computes in memory: no candle is stored. It prunes at the end of every
run (indicator_days keeps 35 days, indicator_summaries 400) rather than waiting for PRUNE_OLD_ROWS.
Until migration 120 is applied it exits with a notice and writes nothing.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable

from workers.indicators.compile import build_series, compile_day
from workers.indicators.connections import compile_connections, load_connections
from workers.indicators.registry import load_registry
from workers.indicators.sources import fetch_all
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.supabase_repo import SupabaseRepository, every_row
from workers.world_sessions.sessions import load_contract

LOGGER = get_logger("indicators")

DAYS_TABLE = "indicator_days"
SUMMARIES_TABLE = "indicator_summaries"
CONNECTIONS_TABLE = "indicator_connections"
KEEP_DAYS = 35
KEEP_SUMMARIES = 400
SETTLE_MINUTES = 5  # the run is 10 minutes after the winter US close; the close is final by then
LOOK_BACK_FOR_STORED = 10  # days of stored rows read to find each chart's last stored session
_BATCH = 500


def table_missing(client: Any, table: str) -> bool:
    try:
        client.table(table).select("as_of").limit(1).execute()
        return False
    except Exception as exc:  # noqa: BLE001 - only "no such table" means "not applied yet"
        if getattr(exc, "code", "") == "PGRST205":
            return True
        raise


def scan_list(client: Any) -> list[str]:
    """Lyra's US scan list, for breadth (VI06, VI07)."""
    rows = client.table("stock_tickers").select("symbol").eq("is_active", True).eq("scan_enabled", True).execute().data
    return sorted({str(row.get("symbol") or "").upper() for row in rows or [] if row.get("symbol")})


def stored_latest(client: Any, today: date) -> dict[str, tuple[str, float | None]]:
    """Each chart's newest stored session in the last few days and the close stored with it: a bar already
    stored is not new, and its close is what the settle check compares against."""
    since = (today - timedelta(days=LOOK_BACK_FOR_STORED)).isoformat()
    newest: dict[str, tuple[str, float | None]] = {}
    query = lambda: client.table(DAYS_TABLE).select("chart_id,as_of,close").gte("as_of", since).order("as_of")  # noqa: E731
    for row in every_row(query):
        if row["as_of"] > newest.get(row["chart_id"], ("", None))[0]:
            newest[row["chart_id"]] = (row["as_of"], row.get("close"))
    return newest


def last_stored(client: Any, today: date) -> dict[str, str]:
    """Each chart's newest stored session in the last few days."""
    return {chart: as_of for chart, (as_of, _) in stored_latest(client, today).items()}


def store(client: Any, rows: list[dict[str, Any]], summary: dict[str, Any]) -> None:
    for start in range(0, len(rows), _BATCH):
        client.table(DAYS_TABLE).upsert(rows[start : start + _BATCH], on_conflict="chart_id,as_of").execute()
    # Only these columns: a read already written for the day (its own columns) is kept.
    client.table(SUMMARIES_TABLE).upsert(
        {"as_of": summary["as_of"], "summary": summary, "charts": summary["charts"], "current": summary["current"]},
        on_conflict="as_of",
    ).execute()


def prune(client: Any, as_of: date) -> None:
    client.table(DAYS_TABLE).delete().lt("as_of", (as_of - timedelta(days=KEEP_DAYS)).isoformat()).execute()
    client.table(SUMMARIES_TABLE).delete().lt("as_of", (as_of - timedelta(days=KEEP_SUMMARIES)).isoformat()).execute()


def store_connections(client: Any, registry: dict[str, Any], raw: dict[str, Any], members: list[str],
                      contract: dict[str, Any], as_of: str) -> dict[str, Any]:
    """How the charts connect and what tended to follow (connections.py), one row each, replaced in place. It
    comes after the day's facts are stored and never costs them: a fault here is reported, not raised."""
    try:
        if table_missing(client, CONNECTIONS_TABLE):
            return {"connections": "table missing"}
        rows = compile_connections(load_connections(registry), registry, build_series(registry, raw, members), contract, as_of)
        written = datetime.now(timezone.utc).isoformat()
        client.table(CONNECTIONS_TABLE).upsert([{**row, "written_at": written} for row in rows], on_conflict="kind,id").execute()
        return {"connections": len(rows)}
    except Exception as exc:  # noqa: BLE001 - the day's facts are already stored and must stand
        return {"connections": f"failed: {describe_error(exc)}"}


def run(client: Any, now: datetime, *, fetch=fetch_all, then: Callable[..., dict[str, Any]] | None = None) -> dict[str, Any]:
    """One pass. Returns what the run ledger records. `then` runs last on the same fetched prices."""
    registry = load_registry()
    contract = load_contract()
    members = scan_list(client)
    raw, failed = fetch(registry, members, contract, now, SETTLE_MINUTES)
    stored = stored_latest(client, now.date())
    rows, summary = compile_day(registry, raw, members, contract, now, SETTLE_MINUTES,
                                {chart: as_of for chart, (as_of, _) in stored.items()},
                                {chart: (as_of, close) for chart, (as_of, close) in stored.items() if close is not None})
    settle = summary.pop("settle")  # the run's own check; the read is not handed it
    store(client, rows, summary)
    prune(client, date.fromisoformat(summary["as_of"]))
    extra = then(client, registry, raw, members, contract, summary["as_of"]) if then else {}
    return {
        **extra,
        "as_of": summary["as_of"],
        "current": summary["current"],
        "charts": summary["charts"],
        "rows_written": len(rows),
        "not_current": summary["not_current"],
        "not_read": sorted(failed),
        "enough_for_a_read": summary["enough_for_a_read"],
        "exchanges_closed": summary["exchanges_closed"],
        "settle": settle,
    }


def main() -> None:
    repo = SupabaseRepository(load_settings())
    if not repo.enabled:
        LOGGER.info("Supabase not configured - nothing to compile (demo mode)")
        return
    if table_missing(repo.client, DAYS_TABLE) or table_missing(repo.client, SUMMARIES_TABLE):
        print("::notice::indicator_days or indicator_summaries does not exist yet (migration 120 not applied), so nothing was compiled.")
        return
    run_id = repo.create_run("indicators", "1d")
    try:
        result = run(repo.client, datetime.now(timezone.utc), then=store_connections)
    except Exception as exc:
        repo.finish_run(run_id, status="failed", error_message=describe_error(exc))
        LOGGER.error("Indicators failed: %s", describe_error(exc))
        raise SystemExit(1) from None
    LOGGER.info("indicators: %s of %s charts current, %s rows written", result["current"], result["charts"], result["rows_written"])
    if result["connections"] == "table missing":
        print("::notice::indicator_connections does not exist yet (migration 141 not applied), so the connections were not worked out.")
    elif not isinstance(result["connections"], int):
        print(f"::warning::connections {result['connections']}")
    settle = result["settle"]
    LOGGER.info("indicators settle check: %s of %s stored closes differ from today's fetch", settle["differs"], settle["checked"])
    if settle["differs"]:
        print(f"::warning::{settle['differs']} of {settle['checked']} stored closes differ from today's fetch: {', '.join(settle['charts'])}")
    for item in result["exchanges_closed"]:
        print(f"::notice::exchange {item['exchange']} {item['status']}: last traded {item['last_session']}, due {item['expected']}")
    if result["not_current"]:
        names = ", ".join(f"{item['chart']} ({item['why']})" for item in result["not_current"])
        print(f"::warning::{len(result['not_current'])} of {result['charts']} charts not current: {names}")
    repo.finish_run(
        run_id,
        status="success" if result["enough_for_a_read"] else "failed",
        tickers_scanned=result["current"],
        payload=result,
    )
    if not result["enough_for_a_read"]:
        print(f"::error::only {result['current']} of {result['charts']} charts current: no read today")
        raise SystemExit(1)  # the operator is told through the workflow's failure pager


if __name__ == "__main__":
    main()
