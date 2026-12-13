"""Persist the app's licensed ASX directory without putting its EODHD key on a runner.

The app serves one fixed, signed route backed by its existing cached and metered directory read.
The worker validates the entire answer before touching the database, then upserts bounded batches.
An absent, disabled or failed directory leaves every stored row in place.
"""
from __future__ import annotations

import re
import time
from datetime import datetime, timezone
from typing import Any, Callable

import requests
from postgrest.types import ReturnMethod

from workers.stock_scanner.app_client import SIGNATURE_HEADER, signature_header

MAX_DIRECTORY = 5000
PAGE_ROWS = 1000
WRITE_ROWS = 100
SIGNED_PURPOSE = "GET /api/reference/asx-directory"
SYMBOL = re.compile(r"^[A-Z0-9-]{1,9}\.AX$")


class DirectoryUnavailable(RuntimeError):
    """A safe-to-log reason; no provider URL, credential or response body is included."""


def validate_directory(rows: Any) -> dict[str, str]:
    if not isinstance(rows, list) or not 0 < len(rows) <= MAX_DIRECTORY:
        raise DirectoryUnavailable("invalid_size")
    found: dict[str, str] = {}
    for row in rows:
        if not isinstance(row, dict):
            raise DirectoryUnavailable("invalid_row")
        symbol, name = row.get("symbol"), row.get("name")
        if (not isinstance(symbol, str) or not SYMBOL.fullmatch(symbol)
                or not isinstance(name, str) or not 0 < len(name.strip()) <= 200
                or row.get("exchange") != "ASX" or row.get("currency") != "AUD"):
            raise DirectoryUnavailable("invalid_row")
        if symbol in found and found[symbol] != name.strip():
            raise DirectoryUnavailable("conflicting_symbol")
        found[symbol] = name.strip()
    return found


def fetch_directory(base_url: str, secret: str, *, get: Callable[..., Any] = requests.get,
                    clock: Callable[[], float] = time.time) -> dict[str, str] | None:
    """None means the app feed is off; failures never mean an empty exchange."""
    if not base_url.startswith("https://") or len(secret) < 32:
        raise DirectoryUnavailable("not_configured")
    try:
        response = get(
            f"{base_url.rstrip('/')}/api/reference/asx-directory",
            headers={SIGNATURE_HEADER: signature_header(secret, int(clock()), SIGNED_PURPOSE)},
            timeout=60, allow_redirects=False,
        )
        body = response.json()
    except (requests.RequestException, ValueError) as exc:
        raise DirectoryUnavailable("connection_or_body") from exc
    if response.status_code != 200 or not isinstance(body, dict) or body.get("ok") is not True:
        raise DirectoryUnavailable("app_unavailable")
    if body.get("status") == "disabled":
        return None
    if body.get("status") != "ready":
        raise DirectoryUnavailable("app_unavailable")
    return validate_directory(body.get("stocks"))


def stored_asx(client: Any) -> dict[str, dict[str, Any]]:
    """Page through existing ASX rows so a name refresh preserves measured profile fields."""
    found: dict[str, dict[str, Any]] = {}
    offset = 0
    while True:
        page = (client.table("reference_stocks")
                .select("symbol,name,exchange,currency,country,market_cap_m,domain,industry,profiled_at")
                .like("symbol", "%.AX").order("symbol")
                .range(offset, offset + PAGE_ROWS - 1).execute().data) or []
        for row in page:
            found[row["symbol"]] = row
        if len(page) < PAGE_ROWS:
            return found
        offset += len(page)


def persist_directory(client: Any, names: dict[str, str], now: datetime | None = None) -> int:
    """Only changed/new rows are written. Never delete names missing from a later read."""
    if not 0 < len(names) <= MAX_DIRECTORY:
        raise DirectoryUnavailable("invalid_size")
    now = now or datetime.now(timezone.utc)
    existing = stored_asx(client)
    pending: list[dict[str, Any]] = []
    for symbol, name in sorted(names.items()):
        old = existing.get(symbol)
        if old and (old.get("name"), old.get("exchange"), old.get("currency"), old.get("country")) == (name, "ASX", "AUD", "AU"):
            continue
        pending.append({
            "symbol": symbol, "name": name, "exchange": "ASX", "currency": "AUD", "country": "AU",
            "market_cap_m": old.get("market_cap_m") if old else None,
            "domain": old.get("domain") if old else None,
            "industry": old.get("industry") if old else None,
            # Keep a Finnhub profile's age so its normal weekly refresh order does not change.
            "profiled_at": old.get("profiled_at") if old else now.isoformat(),
        })
    for start in range(0, len(pending), WRITE_ROWS):
        client.table("reference_stocks").upsert(
            pending[start:start + WRITE_ROWS], on_conflict="symbol", returning=ReturnMethod.minimal,
        ).execute()
    return len(pending)
