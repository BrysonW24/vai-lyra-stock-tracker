"""Hand-started rehearsal: can the added-names path score the S&P 500 and the ASX 200? Stores nothing.

Goal B2's first step (lyra-architecture/2026-12-24-coverage.md). It takes the two indexes' members from
Wikipedia's API, then fetches and scores each through `read_added_names`, the code that already scores a
stock a reader adds. It uses no database and no secret, so there is nowhere for a result to go but the
run summary: how many were scored, why the rest were not, seconds a stock, and any refusals by Yahoo.

The names are public index members, not anyone's holdings, so the summary may name the ones not scored.
"""
from __future__ import annotations

import json
import os
import re
import statistics
import time
import urllib.parse
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from typing import Any, Callable

from workers.stock_scanner import added_names
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.market_data import create_provider
from workers.stock_scanner.models import Candle, Ticker
from workers.stock_scanner.ticker_health import unhealthy_reason

LOGGER = get_logger("coverage_rehearsal")

PAGES = {"us": "List of S&P 500 companies", "asx": "S&P/ASX 200"}
# A table that parses to far fewer or more names than the index holds has changed shape: stop, do not guess.
EXPECTED = {"us": (480, 520), "asx": (180, 210)}
# The scan readers rely on asks Yahoo too, so this gives up early. One "too many requests" ends the run. Every
# other failure yfinance hides and returns as no prices, and every name here is listed, so a few names with
# nothing one after another means Yahoo has stopped answering, not that they have no prices.
RATE_LIMITED = "YFRateLimitError"
STOP_AFTER_SILENT = 5
MAX_LISTED = 60


def _plain(cell: str) -> str:
    text = re.sub(r"<!--.*?-->|<ref[^>]*/>|<ref.*?</ref>", "", cell, flags=re.DOTALL)
    text = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", text)
    return re.sub(r"\s+", " ", text).strip(" '|")


def _cells(row: str) -> list[str]:
    return [cell.strip() for cell in re.split(r"(?:^|\n)\s*\|\|?|\|\|", row)[1:]]


def members(market: str, wikitext: str) -> list[Ticker]:
    """The index's members from its article's table, as the scanner writes a ticker ("BRK-B", "CBA.AX")."""
    start = wikitext.find('id="constituents"') if market == "us" else wikitext.find("!Code!!Company")
    if start < 0:
        return []
    end = wikitext.find("\n|}", start)
    found: dict[str, Ticker] = {}
    for row in re.split(r"\n\|-[^\n]*", wikitext[start : end if end > 0 else None])[1:]:
        if market == "us":
            code = re.search(r"\{\{\s*(Nyse|Nasdaq|Cboe|BZX)\w*(?:\s+\w+)?\s*\|\s*([A-Z][A-Z.]{0,6})\s*[}|]", row, flags=re.IGNORECASE)
            cells = _cells(row)
            if not code or len(cells) < 2:
                continue
            symbol, exchange, country, currency = code.group(2).upper().replace(".", "-"), code.group(1).upper(), "US", "USD"
        else:
            cells = _cells(row)
            listed = cells[0].rsplit("|", 1)[-1].strip() if cells else ""  # some rows write "FPH|FPH"
            if len(cells) < 2 or not re.fullmatch(r"[A-Z0-9]{3,4}", listed):
                continue
            symbol, exchange, country, currency = f"{listed}.AX", "ASX", "AU", "AUD"
        found[symbol] = Ticker(
            symbol=symbol, provider_symbol=symbol, company_name=_plain(cells[1]), sector="", exchange=exchange, country=country, currency=currency,
        )
    return [found[symbol] for symbol in sorted(found)]


def fetch_wikitext(page: str) -> str:
    query = urllib.parse.urlencode({"action": "parse", "page": page, "prop": "wikitext", "redirects": 1, "format": "json", "formatversion": 2})
    request = urllib.request.Request(
        f"https://en.wikipedia.org/w/api.php?{query}", headers={"User-Agent": "lyra-stock-intelligence rehearsal (GitHub Actions)"},
    )
    with urllib.request.urlopen(request, timeout=30) as response:  # noqa: S310 - fixed, trusted Wikipedia host
        return json.load(response)["parse"]["wikitext"]


def part_of(tickers: list[Ticker], part: int, parts: int, limit: int) -> list[Ticker]:
    """Every `parts`-th name, so each part is the same mix; then the first `limit` of them (0 for all)."""
    chosen = tickers[part - 1 :: parts]
    return chosen[:limit] if limit > 0 else chosen


class Recording:
    """The real provider, with what each fetch gave kept beside it. The code under rehearsal is unchanged."""

    def __init__(self, provider: Any) -> None:
        self.provider = provider
        self.candles: list[Candle] = []
        self.error: str | None = None

    @property
    def listings(self) -> Any:
        return getattr(self.provider, "listings", None)

    def fetch_ohlcv(self, symbol: str, timeframe: str, lookback_days: int) -> list[Candle]:
        self.candles, self.error = [], None
        try:
            self.candles = self.provider.fetch_ohlcv(symbol, timeframe, lookback_days)
        except Exception as error:
            self.error = type(error).__name__
            raise
        return self.candles


def why_not(ticker: Ticker, seen: Recording, now: datetime) -> str:
    if seen.error:
        return f"Yahoo refused or failed ({seen.error})"
    if not seen.candles:
        return "Yahoo has no hourly prices"
    listings = seen.listings
    reason = unhealthy_reason(ticker, seen.candles, listings.get(ticker.provider_symbol) if isinstance(listings, dict) else None, now) or ""
    if "calls it" in reason:
        return "Yahoo's name for it differs from ours"
    if "fund" in reason:
        return "the symbol is now a fund"
    if reason:
        return "no new price for over five trading days"
    return "scoring failed" if added_names.last_skips.get("error") else "too little history"


def rehearse(
    tickers: list[Ticker], provider: Any, settings: Any, clock: Callable[[], float] = time.monotonic, now: datetime | None = None,
) -> tuple[list[dict[str, Any]], str | None]:
    """(one row a name, why it stopped early or None)."""
    now = now or datetime.now(timezone.utc)
    seen, rows, silent = Recording(provider), [], 0
    for ticker in tickers:
        started = clock()
        read = added_names.read_added_names(seen, settings, [ticker], now).get(ticker.symbol)
        row: dict[str, Any] = {"symbol": ticker.symbol, "seconds": clock() - started, "bars": len(seen.candles)}
        if seen.candles:
            volumes = [candle.volume or 0 for candle in seen.candles]
            row["days"] = len({candle.candle_time.date() for candle in seen.candles})
            row["empty_bars"] = sum(1 for volume in volumes if volume <= 0) / len(volumes)
        if read:
            row.update(score=float(read.signal.signal_score), status=read.signal.signal_status, volume_ratio=read.latest.volume_ratio)
        else:
            row["why"] = why_not(ticker, seen, now)
        rows.append(row)
        if seen.error == RATE_LIMITED:
            return rows, "Yahoo said too many requests"
        silent = 0 if seen.candles else silent + 1
        if silent >= STOP_AFTER_SILENT:
            return rows, f"Yahoo gave no prices for {silent} names in a row"
    return rows, None


def _spread(values: list[float]) -> dict[str, float] | None:
    if len(values) < 4:
        return None
    low, middle, high = statistics.quantiles(values, n=4)
    return {"lowest": round(min(values), 2), "quarter": round(low, 2), "middle": round(middle, 2), "three quarters": round(high, 2), "highest": round(max(values), 2)}


def summarise(rows: list[dict[str, Any]], asked: int, stopped: str | None) -> dict[str, Any]:
    scored = [row for row in rows if "score" in row]
    seconds = [row["seconds"] for row in rows]
    with_bars = [row for row in rows if row["bars"]]
    return {
        "names asked for": asked,
        "names read": len(rows),
        "stopped early": stopped or "no",
        "scored": len(scored),
        "not scored, by reason": dict(Counter(row["why"] for row in rows if "why" in row).most_common()),
        "seconds a stock": _spread(seconds),
        "minutes for this part": round(sum(seconds) / 60, 1),
        "bars a trading day": _spread([row["bars"] / row["days"] for row in with_bars]),
        "share of hourly bars with no volume": _spread([row["empty_bars"] for row in with_bars]),
        "score": _spread([row["score"] for row in scored]),
        "status": dict(Counter(row["status"] for row in scored).most_common()),
        "volume ratio not known": sum(1 for row in scored if row["volume_ratio"] is None),
    }


def _whole(name: str, default: int, least: int) -> int:
    raw = os.environ.get(name, "").strip() or str(default)
    if not raw.isdigit() or int(raw) < least:
        raise SystemExit(f"{name} must be a whole number of {least} or more")
    return int(raw)


def main() -> None:
    market = os.environ.get("REHEARSAL_MARKET", "").strip().lower()
    if market not in PAGES:
        raise SystemExit("REHEARSAL_MARKET must be us or asx")
    parts = _whole("REHEARSAL_PARTS", 1, 1)
    part = _whole("REHEARSAL_PART", 1, 1)
    limit = _whole("REHEARSAL_LIMIT", 0, 0)
    if part > parts:
        raise SystemExit("REHEARSAL_PART cannot be larger than REHEARSAL_PARTS")
    everyone = members(market, fetch_wikitext(PAGES[market]))
    fewest, most = EXPECTED[market]
    if not fewest <= len(everyone) <= most:
        raise SystemExit(f"the {market} member table gave {len(everyone)} names, expected {fewest} to {most}: its shape has changed")
    chosen = part_of(everyone, part, parts, limit)
    settings = load_settings()
    rows, stopped = rehearse(chosen, create_provider(settings.market_data_provider), settings)
    summary = {"index members": len(everyone), **summarise(rows, len(chosen), stopped)}
    missed = [f"- {row['symbol']}: {row['why']}" for row in rows if "why" in row]
    text = (
        f"## Coverage rehearsal: {market.upper()} part {part} of {parts}\n\n```json\n{json.dumps(summary, indent=2)}\n```\n"
        + (f"\n### Not scored ({len(missed)})\n\n" + "\n".join(missed[:MAX_LISTED]) + "\n" if missed else "")
        + "\nMembers from Wikipedia (CC BY-SA). Nothing was stored.\n"
    )
    print(text)
    if path := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(path, "a", encoding="utf-8") as handle:
            handle.write(text)
    LOGGER.info("Coverage rehearsal: market=%s part=%d/%d read=%d scored=%d stored=0", market, part, parts, len(rows), summary["scored"])
    if stopped:
        # A failed part is what keeps the parts after it from starting (fail-fast in the workflow).
        raise SystemExit(f"stopped early after {len(rows)} of {len(chosen)} names: {stopped}")


if __name__ == "__main__":
    main()
