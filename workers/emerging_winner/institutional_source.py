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
    """symbol -> average percent change in shares across the tracked managers that list it.

    Each manager counts once (its own change in shares of the name), so one big manager cannot
    dominate the figure. A manager that holds the name outside its listed top positions says nothing
    about it (unknown, never "sold"); only a name the filing itself shows at zero shares is a sale.
    """
    newest: dict[str, dict[str, Any]] = {}
    for row in filings:
        held = newest.get(row["manager_id"])
        if held is None or str(row["period_end"]) > str(held["period_end"]):
            newest[row["manager_id"]] = row
    per_manager: dict[str, list[float]] = {}
    for row in newest.values():
        for position in row.get("positions") or []:
            symbol, prev = position.get("symbol"), position.get("prev_shares")
            if not symbol or prev is None or prev <= 0:
                continue  # new positions and unknown history have no base to compare with
            change = (float(position.get("shares") or 0.0) - float(prev)) / float(prev) * 100.0
            per_manager.setdefault(symbol, []).append(change)
    return {s: round(sum(v) / len(v), 2) for s, v in per_manager.items()}


def load_changes(client: Any) -> dict[str, float]:
    """The figures, or {} when the table is missing or unreadable (the domain stays not measured)."""
    if client is None:
        return {}
    try:
        from workers.stock_scanner.supabase_repo import every_row
        rows = every_row(lambda: client.table("investor_filings")
                         .select("manager_id,period_end,positions")
                         .order("period_end", desc=True).order("manager_id"))
    except Exception:  # noqa: BLE001 - not applied or offline
        return {}
    return changes_by_symbol(rows)
