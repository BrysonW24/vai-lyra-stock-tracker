"""Institutional ownership change for the Emerging Winner sponsorship domain (board row 391 follow-up).

Reads what the tracked managers' own 13F-HR filings say (table investor_filings, written nightly by
workers/investor_filings): for one symbol, the change in shares held by the tracked managers that list it,
this quarter against the quarter before. It is the tracked managers only, not all institutions, and a
manager's list is its largest positions, so the figure is labelled that way wherever it is shown.
A name no tracked manager lists, or whose listers have no earlier quarter to compare, has no figure
(None, "not measured"); it is never 0.
"""
from __future__ import annotations

from typing import Any


def changes_by_symbol(filings: list[dict[str, Any]]) -> dict[str, float]:
    """symbol -> percent change in tracked managers' shares, from each manager's newest quarter."""
    newest: dict[str, dict[str, Any]] = {}
    for row in filings:
        held = newest.get(row["manager_id"])
        if held is None or str(row["period_end"]) > str(held["period_end"]):
            newest[row["manager_id"]] = row
    now: dict[str, float] = {}
    before: dict[str, float] = {}
    for row in newest.values():
        for position in row.get("positions") or []:
            symbol, prev = position.get("symbol"), position.get("prev_shares")
            if not symbol or prev is None or prev <= 0:
                continue  # new positions and unknown history have no base to compare with
            now[symbol] = now.get(symbol, 0.0) + float(position.get("shares") or 0.0)
            before[symbol] = before.get(symbol, 0.0) + float(prev)
    return {s: round((now[s] - before[s]) / before[s] * 100.0, 2) for s in before}


def load_changes(client: Any) -> dict[str, float]:
    """The figures, or {} when the table is missing or unreadable (the domain stays not measured)."""
    if client is None:
        return {}
    try:
        rows = client.table("investor_filings").select("manager_id,period_end,positions").order("period_end", desc=True).limit(1000).execute().data or []
    except Exception:  # noqa: BLE001 - not applied or offline
        return {}
    return changes_by_symbol(rows)
