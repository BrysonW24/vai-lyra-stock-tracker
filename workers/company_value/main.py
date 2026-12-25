"""Nightly: each scanned US company's last year of profit and its share counts, from its own SEC filings, kept as one row
a company (`company_values`). The app multiplies them by today's price: what a share costs for each $1 of profit, and what
the company is worth. The rules are in ./rules.py.

Runs as the last step of Nightly Maintenance, after the digest. One SEC read a second at most, longest waiting first, and
it stops itself after seven and a half minutes: what is left is first in line tomorrow. SEC refusing once (403 or 429)
ends the night's reads. A failed read only moves "when tried", so the last good figures stay under their own dates.

Nothing here can fail the nightly run: whatever goes wrong is one plain line in the log. That log is public, so it holds
counts and tickers only.

Run: python -m workers.company_value.main
"""

from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from typing import Any, Callable

from workers.company_measure.main import sec_ticker, ticker_claims
from workers.company_value import rules
from workers.emerging_winner.edgar_source import COMPANY_FACTS_URL
from workers.emerging_winner.universe_source import DEFAULT_UA, SEC_TICKERS_URL
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.same_company import saved_names
from workers.stock_scanner.splits import YahooSplits
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("company_value")
TABLE = "company_values"
SPACING_SECONDS = 1.0
TIME_LIMIT_SECONDS = 450
REQUEST_TIMEOUT_SECONDS = 20


class Refused(Exception):
    """SEC answered 403 or 429: leave it alone for the night."""


def read_sec(url: str) -> Any | None:
    """The JSON at one SEC address, or None when SEC has nothing there. Raises Refused on a refusal."""
    request = urllib.request.Request(url, headers={"User-Agent": os.environ.get("SEC_USER_AGENT") or DEFAULT_UA})
    try:
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:  # noqa: S310 - fixed, trusted SEC host
            return json.load(response)
    except urllib.error.HTTPError as error:
        if error.code in (403, 429):
            raise Refused from None
        if error.code == 404:
            return None
        raise


def names_with_prices(client: Any) -> tuple[dict[str, float], list[str]]:
    """({active ticker: its newest stored price}, the active tickers with none)."""
    answer = (
        client.table("stock_tickers")
        .select("symbol,stock_candles(close)")
        .eq("is_active", True)
        .eq("stock_candles.timeframe", "1h")
        .order("candle_time", desc=True, foreign_table="stock_candles")
        .limit(1, foreign_table="stock_candles")
        .limit(1000)
        .execute()
    )
    prices: dict[str, float] = {}
    unpriced = []
    for row in answer.data or []:
        close = float((row.get("stock_candles") or [{}])[0].get("close") or 0)
        if close > 0:
            prices[row["symbol"]] = close
        else:
            unpriced.append(row["symbol"])
    return prices, sorted(unpriced)


def figures(symbol: str, ciks: set[int], read: Callable[[str], Any | None], splits_of: Callable[[str], rules.Splits], today: str) -> dict[str, Any]:
    """Every figure column for one company. What cannot be stood behind has its reason: the year of profit, the company's value."""
    row: dict[str, Any] = dict.fromkeys(("profit_usd", "profit_from", "profit_to", "no_profit_reason", "diluted_shares", "diluted_to", "cover_shares", "cover_on", "no_value_reason"))

    def neither(reason: str) -> dict[str, Any]:
        return {**row, "no_profit_reason": reason, "no_value_reason": reason}

    if len(ciks) != 1:
        return neither("unclear_company" if ciks else "not_with_sec")
    if "-" in sec_ticker(symbol):
        # One listed class (BRK-B): the report's counts and profit a share can be in the other class's shares.
        return neither("share_classes")
    cik = next(iter(ciks))
    # Without the splits a count from before one would be taken for today's, so failing to read them fails the name.
    splits = splits_of(symbol)
    facts = read(COMPANY_FACTS_URL.format(cik=cik))
    if facts is None:
        return neither("not_with_sec")
    if str(facts.get("cik", "")).lstrip("0") != str(cik):
        return neither("unclear_company")
    year = rules.years_profit(facts, today)
    if "profit" in year:
        row |= {"profit_usd": year["profit"], "profit_from": year["from"], "profit_to": year["to"]}
    else:
        row["no_profit_reason"] = year["reason"]
    diluted = rules.diluted_average(facts, splits, today)
    if diluted:
        row |= {"diluted_shares": diluted[0], "diluted_to": diluted[1]}
    cover = rules.cover_count(facts, splits, today)
    if cover:
        row |= {"cover_shares": cover[0], "cover_on": cover[1]}
    return {**row, "no_value_reason": rules.no_value_reason(row["no_profit_reason"], diluted, cover)}


def refresh(
    client: Any,
    *,
    read: Callable[[str], Any | None] = read_sec,
    splits_of: Callable[[str], rules.Splits] | None = None,
    now: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
    clock: Callable[[], float] = time.monotonic,
    sleep: Callable[[float], None] = time.sleep,
) -> list[str]:
    """Reads what it can inside the time limit and returns the lines for the log."""
    started = clock()
    splits_of = splits_of or YahooSplits(saved_names(client)).splits
    prices, unpriced = names_with_prices(client)
    kept = {row["symbol"]: row for row in client.table(TABLE).select("*").limit(1000).execute().data or []}
    due = sorted(prices, key=lambda symbol: (str((kept.get(symbol) or {}).get("tried_at") or ""), symbol))
    good = failed = 0
    ended = ""
    last_read = float("-inf")

    def paced(url: str) -> Any | None:
        nonlocal last_read
        sleep(max(0.0, SPACING_SECONDS - (clock() - last_read)))
        last_read = clock()
        return read(url)

    try:
        claims = ticker_claims(paced(SEC_TICKERS_URL))
        if not claims:
            raise RuntimeError("SEC gave no company numbers")
        for symbol in due:
            if clock() - started >= TIME_LIMIT_SECONDS:
                ended = "stopped at its time limit"
                break
            tried_at = now().isoformat()
            try:
                row = {"read_at": tried_at, "price_at_read": prices[symbol], **figures(symbol, claims.get(sec_ticker(symbol), set()), paced, splits_of, tried_at[:10])}
                good += 1
            except Refused:
                client.table(TABLE).upsert({"symbol": symbol, "tried_at": tried_at}, on_conflict="symbol").execute()
                failed += 1
                raise
            except Exception as error:  # noqa: BLE001 - one bad name must not stop the rest; its last good figures stay
                LOGGER.info("company_value %s: %s", symbol, type(error).__name__)
                row = {}
                failed += 1
            client.table(TABLE).upsert({"symbol": symbol, "tried_at": tried_at, **row}, on_conflict="symbol").execute()
            kept[symbol] = {**(kept.get(symbol) or {}), "symbol": symbol, **row}
    except Refused:
        ended = "SEC refused, so no more reads tonight"
    left = len(due) - good - failed
    first = f"SEC company values: {good} read, {failed} failed, {left} left for the next run" + (f"; {ended}" if ended else "")
    if unpriced:
        first += f"; no stored price, so not read: {', '.join(unpriced)}"
    return [first, coverage_line([kept.get(symbol) or {} for symbol in sorted(prices)], sorted(prices))]


def coverage_line(rows: list[dict[str, Any]], symbols: list[str]) -> str:
    """What the table holds for the scanned names: counts and tickers, never a figure."""
    read = [(symbol, row) for symbol, row in zip(symbols, rows) if row.get("read_at")]

    def named(picked: list[str]) -> str:
        return f"{len(picked)} ({', '.join(picked)})" if picked else "0"

    def number(row: dict[str, Any], column: str) -> float | None:
        return None if row.get(column) is None else float(row[column])

    earned = [row for _, row in read if (number(row, "profit_usd") or 0) > 0]
    return "; ".join(
        [
            f"SEC company values on file for {len(read)} of {len(symbols)} names",
            f"profit to divide by {len(earned)}, with a share count {sum(row.get('diluted_shares') is not None for row in earned)}",
            f"no profit {sum(number(row, 'profit_usd') is not None for _, row in read) - len(earned)}",
            f"no figure {named([f'{symbol} {row["no_profit_reason"]}' for symbol, row in read if row.get('no_profit_reason')])}",
            f"cover count {sum(row.get('cover_shares') is not None for _, row in read)}, none {named([symbol for symbol, row in read if row.get('cover_shares') is None])}",
            f"company value {sum(row.get('no_value_reason') is None for _, row in read)}",
            f"cover and average more than 5% apart {named([symbol for symbol, row in read if row.get('no_value_reason') == 'share_counts_differ'])}",
        ]
    )


def main() -> None:
    try:
        repo = SupabaseRepository(load_settings())
        if not repo.enabled:
            print("SEC company values: no database is configured, so nothing was read.")
            return
        for line in refresh(repo.client):
            print(line)
    except Exception as error:  # noqa: BLE001 - this step never fails the nightly run; it says what happened
        if getattr(error, "code", "") == "PGRST205":
            print("::notice::company_values does not exist yet (migration 135 not applied), so nothing was read.")
        else:
            print(f"::warning::SEC company values stopped early: {describe_error(error)}. The last good figures are kept.")


if __name__ == "__main__":
    main()
