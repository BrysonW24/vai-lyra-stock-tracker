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
from workers.indicators.turning import theme_companies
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
DAYS_DOWN_TO_PAGE = 3  # one quiet day from a publisher is set aside; the third in a row fails the run, so it pages
_BATCH = 500
_ROW_REFUSED = ("22", "23")  # Postgres error classes: a value that does not fit, a check or key it breaks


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
    stored is not new, and its close is what the settle check compares against. The order must name both parts of
    the key: rows of one day have no order of their own, so a page break inside a day could skip or repeat one."""
    since = (today - timedelta(days=LOOK_BACK_FOR_STORED)).isoformat()
    newest: dict[str, tuple[str, float | None]] = {}
    query = lambda: client.table(DAYS_TABLE).select("chart_id,as_of,close").gte("as_of", since).order("as_of").order("chart_id")  # noqa: E731
    for row in every_row(query):
        if row["as_of"] > newest.get(row["chart_id"], ("", None))[0]:
            newest[row["chart_id"]] = (row["as_of"], row.get("close"))
    return newest


def last_stored(client: Any, today: date) -> dict[str, str]:
    """Each chart's newest stored session in the last few days."""
    return {chart: as_of for chart, (as_of, _) in stored_latest(client, today).items()}


def sources_stuck(client: Any, summary: dict[str, Any]) -> list[str]:
    """The publishers nothing could be read from today nor on the stored days just before it, DAYS_DOWN_TO_PAGE in
    all. A second run of the same day replaces that day's summary, so it is not counted as another day."""
    down = [item["source"] for item in summary["sources_down"]]
    if not down:
        return []
    today = date.fromisoformat(summary["as_of"])
    before = (
        client.table(SUMMARIES_TABLE).select("as_of,summary").lt("as_of", summary["as_of"])
        .gte("as_of", (today - timedelta(days=LOOK_BACK_FOR_STORED)).isoformat())
        .order("as_of", desc=True).limit(DAYS_DOWN_TO_PAGE - 1).execute().data or []
    )
    if len(before) < DAYS_DOWN_TO_PAGE - 1:
        return []
    earlier = [{item["source"] for item in (row["summary"] or {}).get("sources_down") or []} for row in before]
    return [source for source in down if all(source in day for day in earlier)]


def store_rows(client: Any, rows: list[dict[str, Any]]) -> list[str]:
    """Write these rows and return the charts whose row the database refused. One write is all or nothing, so a
    refused batch is halved until each refused row stands alone: a bad row costs its own chart and no other.
    Any other failure (no connection, no permission) is raised as it was."""
    try:
        client.table(DAYS_TABLE).upsert(rows, on_conflict="chart_id,as_of").execute()
        return []
    except Exception as exc:  # noqa: BLE001 - only a refused row is handled here
        if str(getattr(exc, "code", "") or "")[:2] not in _ROW_REFUSED:
            raise
        if len(rows) == 1:
            return [rows[0]["chart_id"]]
    half = len(rows) // 2
    return store_rows(client, rows[:half]) + store_rows(client, rows[half:])


def store(client: Any, rows: list[dict[str, Any]], summary: dict[str, Any]) -> list[str]:
    """Write the day; returns the charts whose row was refused."""
    refused: list[str] = []
    for start in range(0, len(rows), _BATCH):
        refused += store_rows(client, rows[start : start + _BATCH])
    # Only these columns: a read already written for the day (its own columns) is kept.
    client.table(SUMMARIES_TABLE).upsert(
        {"as_of": summary["as_of"], "summary": summary, "charts": summary["charts"], "current": summary["current"]},
        on_conflict="as_of",
    ).execute()
    return refused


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
    themes = theme_companies()
    # A theme's companies are fetched beside the scan list, for three months only. They are never counted as part of it.
    also = sorted({company for companies in themes.values() for company in companies} - set(members))
    raw, failed = fetch(registry, members, contract, now, SETTLE_MINUTES, recent=also)
    stored = stored_latest(client, now.date())
    rows, summary = compile_day(registry, raw, members, contract, now, SETTLE_MINUTES,
                                {chart: as_of for chart, (as_of, _) in stored.items()},
                                {chart: (as_of, close) for chart, (as_of, close) in stored.items() if close is not None},
                                themes)
    settle = summary.pop("settle")  # the run's own check; the read is not handed it
    refused = store(client, rows, summary)
    stuck = sources_stuck(client, summary)
    prune(client, date.fromisoformat(summary["as_of"]))
    extra = then(client, registry, raw, members, contract, summary["as_of"]) if then else {}
    return {
        **extra,
        "as_of": summary["as_of"],
        "current": summary["current"],
        "charts": summary["charts"],
        "rows_written": len(rows) - len(refused),
        "rows_refused": refused,
        "not_current": summary["not_current"],
        "not_read": sorted(failed),
        "needed": summary["needed"],
        "enough_for_a_read": summary["enough_for_a_read"],
        "sources_down": summary["sources_down"],
        "sources_stuck": stuck,
        "exchanges_closed": summary["exchanges_closed"],
        "settle": settle,
        "mood": {key: summary["mood"][key] for key in ("as_of", "reading", "parts_used", "parts_total")},
        "holding_up": {"as_of": summary["holding_up"]["as_of"], "days": len(summary["holding_up"]["days"])},
        "themes_drawn": sum(bool(one["points"]) for one in summary["themes_against_index"]["themes"]),
        "themes": len(themes),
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
    mood = result["mood"]
    LOGGER.info("indicators market mood for %s: %s, from %s of %s parts", mood["as_of"], mood["reading"], mood["parts_used"], mood["parts_total"])
    if mood["parts_used"] < mood["parts_total"]:
        print(f"::warning::market mood for {mood['as_of']} had {mood['parts_used']} of {mood['parts_total']} parts"
              + ("" if mood["reading"] is not None else ": no reading"))
    held = result["holding_up"]
    LOGGER.info("indicators holding up to %s in %s points; %s of %s themes against the index",
                held["as_of"], held["days"], result["themes_drawn"], result["themes"])
    if not held["days"] or result["themes_drawn"] < result["themes"]:
        print(f"::warning::holding up has {held['days']} points, and {result['themes_drawn']} of {result['themes']} themes have enough companies to draw")
    settle = result["settle"]
    LOGGER.info("indicators settle check: %s of %s stored closes differ from today's fetch", settle["differs"], settle["checked"])
    if settle["differs"]:
        print(f"::warning::{settle['differs']} of {settle['checked']} stored closes differ from today's fetch: {', '.join(settle['charts'])}")
    for item in result["exchanges_closed"]:
        print(f"::notice::exchange {item['exchange']} {item['status']}: last traded {item['last_session']}, due {item['expected']}")
    for item in result["sources_down"]:
        print(f"::warning::nothing could be read from {item['source']}: {item['charts']} charts missing"
              + (f", set aside, so a read needs {result['needed']}" if item["set_aside"] else ""))
    if result["not_current"]:
        names = ", ".join(f"{item['chart']} ({item['why']})" for item in result["not_current"])
        print(f"::warning::{len(result['not_current'])} of {result['charts']} charts not current: {names}")
    failed = bool(result["rows_refused"] or result["sources_stuck"] or not result["enough_for_a_read"])
    repo.finish_run(
        run_id,
        status="failed" if failed else "success",
        tickers_scanned=result["current"],
        payload=result,
    )
    if result["rows_refused"]:
        print(f"::error::the database refused the row of {len(result['rows_refused'])} charts, every other row is stored: {', '.join(result['rows_refused'])}")
    if not result["enough_for_a_read"]:
        print(f"::error::only {result['current']} of {result['charts']} charts current and a read needs {result['needed']}: no read today")
    if result["sources_stuck"]:
        print(f"::error::nothing could be read from {', '.join(result['sources_stuck'])} for {DAYS_DOWN_TO_PAGE} days in a row: "
              "the day is stored, but check whether the source has moved")
    if failed:
        raise SystemExit(1)  # the operator is told through the workflow's failure pager


if __name__ == "__main__":
    main()
