"""The hourly job's company check (ticker_health.renamed_to) for the jobs that read prices, splits or dividends themselves.

A ticker outlives its company, so what is read under the old letters can be another company's. A ticker with no
saved name is never refused: there is nothing to compare.
"""

from __future__ import annotations

from typing import Any

from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.ticker_health import renamed_to

LOGGER = get_logger("stock_scanner.same_company")


class AnotherCompany(Exception):
    """The price source now gives this ticker another company's prices, splits and dividends."""


def saved_names(client: Any) -> dict[str, str]:
    """What Lyra calls each ticker: one read a job. Empty when it cannot be read, and then nothing is refused."""
    if client is None:
        return {}
    try:
        rows = client.table("stock_tickers").select("symbol,company_name").limit(1000).execute().data or []
        return {str(row["symbol"]).upper(): str(row["company_name"]) for row in rows if row.get("symbol") and row.get("company_name")}
    except Exception as exc:  # noqa: BLE001 - the results are still worked out, as they were before this check
        LOGGER.warning("could not read the saved company names: %s", type(exc).__name__)
        return {}


def name_received(listing: Any) -> str:
    """The company name that came with the prices `listing` (a yfinance Ticker) has just read; "" when there is none.

    Read from where yfinance keeps that answer. Its public `history_metadata` asks Yahoo once more after daily prices
    (tests/test_one_price_request.py counts the requests, and fails if yfinance moves this)."""
    meta = getattr(getattr(listing, "_price_history", None), "_history_metadata", None)
    return str(meta.get("longName") or meta.get("shortName") or "") if isinstance(meta, dict) else ""


class CompanyCheck:
    """Refuses a ticker for the rest of the run once its prices came back as another company's, so it is asked once."""

    def __init__(self, names: dict[str, str] | None = None) -> None:
        self._names = names or {}
        self._refused: set[str] = set()

    def before_read(self, symbol: str) -> None:
        if symbol in self._refused:
            raise AnotherCompany(symbol)

    def after_read(self, symbol: str, listing: Any) -> None:
        if renamed_to(symbol, self._names.get(symbol.upper(), ""), name_received(listing)):
            self._refused.add(symbol)
            raise AnotherCompany(symbol)
