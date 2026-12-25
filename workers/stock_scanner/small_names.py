"""The small companies on the Small Caps page, and who a message may name one to.

A share this small is easy to push up or down and can be hard to sell, so a message names one only to a reader who
holds or watches it. src/lib/small-names.ts is the same rule for the messages the app sends.
"""

from __future__ import annotations

import json
from collections.abc import Iterable
from functools import lru_cache
from pathlib import Path
from typing import Any

from workers.stock_scanner.logger import get_logger

LOGGER = get_logger("stock_scanner.small_names")
PATH = Path(__file__).resolve().parents[2] / "content" / "theme-companies.jsonl"


@lru_cache(maxsize=1)
def small_names() -> frozenset[str]:
    """Raises when the list cannot be read: an empty one would let every small company through."""
    rows = [json.loads(line) for line in PATH.read_text(encoding="utf-8").splitlines() if line.strip()]
    return frozenset(str(row["symbol"]).upper() for row in rows if row.get("sizeBucket") in ("small", "micro"))


def _symbol(row: dict[str, Any]) -> str:
    return str(row.get("symbol") or "").strip().upper()


def is_small(symbol: str) -> bool:
    return symbol.strip().upper() in small_names()


def has_small(rows: Iterable[dict[str, Any]]) -> bool:
    return any(is_small(_symbol(row)) for row in rows)


def may_be_named(rows: list[dict[str, Any]], own: Iterable[str] = ()) -> list[dict[str, Any]]:
    """The rows a message may use for a reader whose own companies are `own`."""
    theirs = {symbol.strip().upper() for symbol in own}
    return [row for row in rows if not is_small(_symbol(row)) or _symbol(row) in theirs]


def own_symbols(repo: Any, user_id: str | None) -> set[str]:
    """What the reader holds or watches. When it cannot be read they are treated as holding none, so nothing small is named."""
    if not user_id:
        return set()
    try:
        rows = [*repo.load_portfolio_positions(user_id=user_id), *repo.load_watchlist_items(user_id=user_id)]
    except Exception as exc:  # noqa: BLE001 - the message still goes, without the small companies
        LOGGER.warning("A reader's own companies could not be read: %s", type(exc).__name__)
        return set()
    return {str(row.symbol).strip().upper() for row in rows}
