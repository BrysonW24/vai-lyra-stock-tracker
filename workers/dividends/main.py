"""Nightly dividend history for every tracked name, from the price provider (board row 524).

Reads each active ticker's dividend history (yfinance, no key) and upserts one row per ex-dividend
date into `dividends`, with source name, URL and the time it was read (row 525). Safe to re-run: the
primary key is (symbol, ex_date), so a repeat rewrites the same row.

Run: python -m workers.dividends.main
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable

from workers.stock_scanner.config import load_settings
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.same_company import AnotherCompany, CompanyCheck
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("dividends")
SOURCE_NAME = "Yahoo Finance dividend history"
LOOKBACK_DAYS = 3 * 365


def source_url(symbol: str) -> str:
    return f"https://finance.yahoo.com/quote/{symbol}/history/?filter=div"


def fetch_dividends(symbol: str, company: str = "") -> tuple[list[tuple[date, float]], str | None]:
    """(ex-date, amount) pairs and the listing currency. Raises on a failed call, and AnotherCompany when the source
    now gives this ticker a company other than `company`, the name Lyra saved for it."""
    import yfinance as yf

    ticker = yf.Ticker(symbol)
    series = ticker.dividends
    CompanyCheck({symbol.upper(): company}).after_read(symbol, ticker)
    currency = None
    try:
        currency = ticker.fast_info.get("currency")
    except Exception:  # noqa: BLE001 - the currency is a label; its absence must not lose the rows
        currency = None
    pairs = []
    for stamp, amount in series.items():
        day = stamp.date() if hasattr(stamp, "date") else stamp
        pairs.append((day, float(amount)))
    return pairs, currency


def rows_for(symbol: str, pairs: list[tuple[date, float]], currency: str | None, *, since: date, read_at: datetime) -> list[dict[str, Any]]:
    return [
        {
            "symbol": symbol,
            "ex_date": day.isoformat(),
            "amount": round(amount, 6),
            "currency": currency,
            "source_name": SOURCE_NAME,
            "source_url": source_url(symbol),
            "read_at": read_at.isoformat(),
        }
        for day, amount in pairs
        if day >= since and amount > 0
    ]


def record(
    client: Any,
    symbols: list[str],
    *,
    fetch: Callable[[str], tuple[list[tuple[date, float]], str | None]] = fetch_dividends,
    now: datetime | None = None,
) -> tuple[int, list[str], int]:
    """Returns (rows written, symbols whose read failed, names refused as another company's). A name with no dividends
    is not a failure. For a refused name nothing is written, and the rows kept before stay as they are."""
    read_at = now or datetime.now(timezone.utc)
    since = read_at.date() - timedelta(days=LOOKBACK_DAYS)
    written = another = 0
    failed: list[str] = []
    for symbol in symbols:
        try:
            pairs, currency = fetch(symbol)
        except AnotherCompany:
            another += 1  # counted, not named: this log is public
            continue
        except Exception as exc:  # noqa: BLE001 - one bad name must not stop the rest
            LOGGER.warning("dividends %s: %s", symbol, describe_error(exc))
            failed.append(symbol)
            continue
        rows = rows_for(symbol, pairs, currency, since=since, read_at=read_at)
        if rows:
            client.table("dividends").upsert(rows, on_conflict="symbol,ex_date").execute()
            written += len(rows)
    return written, failed, another


def table_missing(client: Any) -> bool:
    try:
        client.table("dividends").select("symbol").limit(1).execute()
        return False
    except Exception as exc:  # noqa: BLE001 - only "no such table" means "not applied yet"
        if getattr(exc, "code", "") == "PGRST205":
            return True
        raise


def main() -> None:
    repo = SupabaseRepository(load_settings())
    if not repo.enabled:
        LOGGER.info("Supabase not configured - nothing to store")
        return
    if table_missing(repo.client):
        print("::notice::dividends does not exist yet (migration 094 not applied), so nothing was recorded.")
        return
    companies = {ticker.symbol: ticker.company_name or "" for ticker in repo.load_active_tickers()}
    symbols = list(companies)
    if not symbols:
        LOGGER.info("No active tickers")
        return
    run_id = repo.create_run("dividends", "1d")
    try:
        written, failed, another = record(repo.client, symbols, fetch=lambda symbol: fetch_dividends(symbol, companies[symbol]))
        # Most reads failing is the provider being down; a few is a delisted or odd symbol.
        broken = len(failed) * 2 > len(symbols)
        LOGGER.info("dividends: written=%s names=%s failed=%s another_company=%s", written, len(symbols), len(failed), another)
        repo.finish_run(run_id, status="failed" if broken else "success", tickers_scanned=len(symbols) - len(failed) - another, payload={"rows": written, "failed": failed[:50], "another_company": another})
    except Exception as exc:
        repo.finish_run(run_id, status="failed", error_message=describe_error(exc))
        LOGGER.error("Dividends failed: %s", describe_error(exc))
        raise SystemExit(1) from None
    if broken:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
