"""Names whose ticker no longer stands for the company, so no message may price them.

A retired ticker can still return a quote: Yahoo serves a different fund under ANSS. Asking the price source is
therefore not a safe way to find out. Two sources, the same as the app's src/lib/retired-symbols.ts: the names
checked by hand (contracts/ended-listings.json, with what happened to each), and any ticker switched off since.
"""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path
from typing import Any

from workers.stock_scanner.logger import get_logger

LOGGER = get_logger("stock_scanner.ended_listings")

CONTRACT = Path(__file__).resolve().parents[2] / "contracts" / "ended-listings.json"
ENDED: dict[str, dict[str, Any]] = {row["symbol"]: row for row in json.loads(CONTRACT.read_text(encoding="utf-8"))["listings"]}


def ended_words(symbol: str) -> str:
    """Why a retired name has no price, for a row: "Bought by Skyworks, 5 Oct 2026"."""
    listing = ENDED.get(symbol.upper())
    return listing["short"] if listing else "No longer covered by Lyra"


def ended_on(symbol: str) -> date | None:
    """The day the ticker stopped standing for the company; None for a name with nothing on record."""
    listing = ENDED.get(symbol.upper())
    return date.fromisoformat(listing["ended"]) if listing else None


def retired_symbols(client: Any) -> frozenset[str]:
    """Every name nothing should price. When the database cannot be read, the names checked by hand still stand."""
    try:
        rows = client.table("stock_tickers").select("symbol,is_active").eq("is_active", False).limit(1000).execute().data or []
    except Exception as exc:  # noqa: BLE001 - the message still goes out, and the hand-checked names stay unpriced
        LOGGER.warning("could not read the switched-off names: %s", type(exc).__name__)
        rows = []
    return frozenset(ENDED) | {str(row.get("symbol") or "").upper() for row in rows if row.get("symbol") and row.get("is_active") is False}
