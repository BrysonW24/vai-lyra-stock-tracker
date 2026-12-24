"""Count how often a second source agrees with the first on a US closing price. Counts only.

Every price Lyra shows or scores comes from Yahoo (lyra-architecture/2026-12-24-price-cross-check.md).
This job asks Finnhub for the same names once a night and prints how many agreed. It reads no
database, writes nothing anywhere and changes no screen, score or message: a week of its counts is
what sets the limits before any reader is ever told "Data unavailable".

What is compared. Finnhub's quote has a last price (`c`), a previous close (`pc`) and the time of
the last trade (`t`). Its documentation does not say whether `c`, read after the close, is the
closing print or a later after-hours trade. So the verdict rests on `pc`, which is a close either
way: with the last trade on session D, `pc` is the close of the session before D, and Yahoo's daily
bars give the same figure. `c` against Yahoo's close of D is counted separately, and that count is
the answer to the after-hours question.

OFF unless PRICE_CROSS_CHECK is `counts` or `on`. This repository is public, so its logs are. A gap
beside a stock's name gives the second source's price away to anyone holding the first, and no free
price source allows its prices to be passed on. So no gap is ever printed, for one stock or as the
night's largest: only how many stocks fell within each of GAP_STEPS, and which stocks disagreed.

Two settings, because the limit is only a proposal until a week of counts is in:
  counts  records the counts in the run's summary and pages nobody about a disagreement. The run
          fails only when the second source's key is missing or refused.
  on      as `counts`, and also: when the two sources disagree on any name, or nothing could be
          compared, the job fails and the operator is paged with one line - how many disagreed, which
          tickers, and how many could not be checked. Counts and tickers only, never a price.
"""
from __future__ import annotations

import math
import os
import sys
from dataclasses import dataclass
from datetime import date, datetime, timezone
from typing import Any, Callable, Iterable
from zoneinfo import ZoneInfo

from workers.finnhub_http import FinnhubError, FinnhubKeyRefused, finnhub_get
from workers.stock_scanner.market_data import YFinanceProvider
from workers.stock_scanner.models import Candle
from workers.stock_scanner.universe import NASDAQ_TECH_UNIVERSE

SWITCH = "PRICE_CROSS_CHECK"
# Starting value from the design page. The first week of gaps printed here replaces it.
AGREE_WITHIN_PERCENT = 0.5
# Enough daily bars to span a long weekend and still hold two sessions.
LOOKBACK_DAYS = 10
# How many names fell within each of these gaps is printed, so a week of counts can settle the limit.
GAP_STEPS = (0.05, 0.1, 0.25, 0.5, 1.0, 2.0)
# The pager line names this many tickers and counts the rest.
TICKERS_IN_PAGE = 10

_NEW_YORK = ZoneInfo("America/New_York")

AGREED = "agreed"
DISAGREED = "disagreed"
SECOND_SILENT = "second source silent"
FIRST_SILENT = "first source silent"
DIFFERENT_DAY = "different day"
VERDICTS = (AGREED, DISAGREED, SECOND_SILENT, FIRST_SILENT, DIFFERENT_DAY)


@dataclass(frozen=True)
class Comparison:
    verdict: str
    # Gap between the two previous closes, as a percentage of the second source's. None unless both answered.
    gap_percent: float | None = None
    # Gap between the second source's last price and the first source's close of the same session.
    last_price_gap_percent: float | None = None


COUNTS, PAGING = "counts", "on"


def mode() -> str | None:
    """`counts`, `on`, or None for off. Anything else is off."""
    value = os.getenv(SWITCH, "").strip().lower()
    return value if value in (COUNTS, PAGING) else None


def is_on() -> bool:
    return mode() is not None


def _record(lines: list[str]) -> None:
    """Print the counts and put them in the run's summary, where a person reads a week of them."""
    for line in lines:
        print(line)
    path = os.getenv("GITHUB_STEP_SUMMARY", "").strip()
    if path:
        with open(path, "a", encoding="utf-8") as handle:
            handle.write("### Price cross-check\n\n" + "".join(f"- {line}\n" for line in lines))


def us_symbols() -> list[str]:
    """The built-in US list. ASX names and names added in the database are not in this first step."""
    return [t.symbol for t in NASDAQ_TECH_UNIVERSE if t.country == "US" and "." not in t.symbol]


def _positive(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    number = float(value)
    return number if math.isfinite(number) and number > 0 else None


def closes_by_day(candles: Iterable[Candle]) -> dict[date, float]:
    """Completed daily closes, raw (not adjusted), keyed by the exchange's calendar day."""
    out: dict[date, float] = {}
    for candle in candles:
        close = _positive(candle.close)
        if close is not None:
            out[candle.candle_time.astimezone(timezone.utc).date()] = close
    return out


def _gap_percent(first: float, second: float) -> float:
    return abs(first - second) / second * 100


def compare(first_closes: dict[date, float], quote: Any, limit: float = AGREE_WITHIN_PERCENT) -> Comparison:
    """One name: the first source's daily closes against the second source's quote."""
    if not first_closes:
        return Comparison(FIRST_SILENT)
    if not isinstance(quote, dict):
        return Comparison(SECOND_SILENT)
    previous_close = _positive(quote.get("pc"))
    stamp = _positive(quote.get("t"))
    if previous_close is None or stamp is None:
        # Finnhub answers an unknown or unsupported symbol with zeros, not an error.
        return Comparison(SECOND_SILENT)
    try:
        session = datetime.fromtimestamp(stamp, tz=timezone.utc).astimezone(_NEW_YORK).date()
    except (OverflowError, OSError, ValueError):
        return Comparison(SECOND_SILENT)
    earlier = [day for day in first_closes if day < session]
    # Both sources must be talking about the same session, or `pc` is the close of another day.
    if session not in first_closes or not earlier:
        return Comparison(DIFFERENT_DAY)
    gap = _gap_percent(first_closes[max(earlier)], previous_close)
    last = _positive(quote.get("c"))
    return Comparison(
        AGREED if gap <= limit else DISAGREED,
        gap_percent=gap,
        last_price_gap_percent=None if last is None else _gap_percent(first_closes[session], last),
    )


def _within_steps(gaps: list[float]) -> str:
    """How many of the gaps sit within each step, and how many past the last. Never a gap itself."""
    within = " | ".join(f"within {step:g}%: {sum(1 for gap in gaps if gap <= step)}" for step in GAP_STEPS)
    return f"{within} | over {GAP_STEPS[-1]:g}%: {sum(1 for gap in gaps if gap > GAP_STEPS[-1])}"


def summarise(results: dict[str, Comparison], limit: float = AGREE_WITHIN_PERCENT) -> list[str]:
    """The lines the job prints: how many names, never a gap that was measured."""
    counts = {verdict: sum(1 for r in results.values() if r.verdict == verdict) for verdict in VERDICTS}
    checked = counts[AGREED] + counts[DISAGREED]
    headline = (
        f"names {len(results)} | checked {checked} | agreed {counts[AGREED]} | disagreed {counts[DISAGREED]}"
        f" | {SECOND_SILENT} {counts[SECOND_SILENT]} | {FIRST_SILENT} {counts[FIRST_SILENT]}"
        f" | {DIFFERENT_DAY} {counts[DIFFERENT_DAY]} | limit {limit}%"
    )
    lines = [headline]
    gaps = [r.gap_percent for r in results.values() if r.gap_percent is not None]
    if gaps:
        lines.append(f"previous closes, of {len(gaps)} compared: {_within_steps(gaps)}")
    last = [r.last_price_gap_percent for r in results.values() if r.last_price_gap_percent is not None]
    if last:
        lines.append(
            f"last price against the same session's close, of {len(last)}: {_within_steps(last)}"
            " (many far out means the last price is an after-hours trade)"
        )
    return lines


def page_line(results: dict[str, Comparison]) -> str | None:
    """What the operator is told, or None when there is nothing to tell. Counts and public tickers
    only: no price and no gap, so the line is safe in a chat and in a public log."""
    counts = {verdict: sum(1 for r in results.values() if r.verdict == verdict) for verdict in VERDICTS}
    checked = counts[AGREED] + counts[DISAGREED]
    unchecked = (
        f"not checked {len(results) - checked} ({SECOND_SILENT} {counts[SECOND_SILENT]},"
        f" {FIRST_SILENT} {counts[FIRST_SILENT]}, {DIFFERENT_DAY} {counts[DIFFERENT_DAY]})"
    )
    if results and not checked:
        return f"price cross-check: nothing could be compared across {len(results)} names; {unchecked}"
    if not counts[DISAGREED]:
        return None
    # Largest gap first, so the names that matter most are the ones that fit.
    worst = sorted((symbol for symbol, r in results.items() if r.verdict == DISAGREED), key=lambda s: (-(results[s].gap_percent or 0), s))
    named = ", ".join(worst[:TICKERS_IN_PAGE])
    more = f" and {len(worst) - TICKERS_IN_PAGE} more" if len(worst) > TICKERS_IN_PAGE else ""
    return f"price cross-check: the two sources disagree on {counts[DISAGREED]} of {checked} names checked: {named}{more}; {unchecked}"


def _page(line: str) -> None:
    """Hand the line to the workflow's notify step and show it on the run."""
    print(f"::error::{line}")
    path = os.getenv("GITHUB_OUTPUT", "").strip()
    if path:
        with open(path, "a", encoding="utf-8") as handle:
            handle.write(f"detail={line}\n")


def run(
    symbols: list[str],
    fetch_closes: Callable[[str], dict[date, float]],
    fetch_quote: Callable[[str], Any],
) -> dict[str, Comparison]:
    results: dict[str, Comparison] = {}
    for symbol in symbols:
        try:
            closes = fetch_closes(symbol)
        except Exception:  # noqa: BLE001 - a first source that fails is a count, not a crash
            closes = {}
        try:
            quote = fetch_quote(symbol)
        except FinnhubKeyRefused:
            raise
        except FinnhubError:
            quote = None
        results[symbol] = compare(closes, quote)
    return results


def main() -> int:
    setting = mode()
    if setting is None:
        print(f"::notice::Price cross-check skipped: {SWITCH} is not on.")
        return 0
    api_key = os.getenv("FINNHUB_API_KEY", "").strip()
    if not api_key:
        _page("price cross-check: FINNHUB_API_KEY is not set, so there is no second source and nothing was checked")
        return 1
    provider = YFinanceProvider()
    try:
        results = run(
            us_symbols(),
            lambda symbol: closes_by_day(provider.fetch_ohlcv(symbol, "1d", LOOKBACK_DAYS)),
            lambda symbol: finnhub_get("quote", {"symbol": symbol}, api_key),
        )
    except FinnhubKeyRefused as error:
        print(f"Price cross-check: {error}")
        _page("price cross-check: the second source refused its key, so nothing was checked")
        return 1
    line = page_line(results)
    if setting == COUNTS:
        # Counts only: a disagreement is recorded, never paged and never a failed run.
        _record(summarise(results) + ([f"not paged (counts only): {line}"] if line else []))
        return 0
    _record(summarise(results))
    if line:
        _page(line)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
