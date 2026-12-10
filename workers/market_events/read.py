"""How an alert or message job reads what the detector found. Reads only; sends nothing."""

from __future__ import annotations

from datetime import date
from typing import Any


def load_events(client: Any, since: date) -> list[dict[str, Any]]:
    """Events from `since`, oldest first. No table yet (migration 080 not applied) is no events."""
    try:
        from workers.stock_scanner.supabase_repo import every_row

        return every_row(lambda: client.table("market_events").select("*").gte("session_date", since.isoformat()).order("session_date").order("id"))
    except Exception as exc:  # noqa: BLE001 - only "no such table" means "not applied yet"
        if getattr(exc, "code", "") == "PGRST205":
            return []
        raise


def touching(events: list[dict[str, Any]], held: set[str]) -> list[dict[str, Any]]:
    return [event for event in events if set(event.get("tickers") or []) & held]
