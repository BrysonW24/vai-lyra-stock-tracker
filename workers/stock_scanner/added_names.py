"""
Score the names readers added by hand (board row 23).

The hourly scan covers the shared universe. A holding or watched name outside it already has a row in
stock_tickers (the app writes it, with scanning off), so it was priced and never scored.

What anyone holds or watches is private and these names are only here because someone does. So:
  - nothing about them goes to a shared table (candles, signals and scanner runs are readable with
    the browser's anon key): the readings live only in the owner's own overlay rows;
  - nothing names them in a log (Actions logs are public): counts only;
  - they raise no operator signal alert and never enter the radar, digest or track record.
"""
from __future__ import annotations

import io
import logging
from contextlib import redirect_stderr, redirect_stdout
from dataclasses import dataclass, replace
from datetime import datetime, timezone

from workers.stock_scanner.indicators import calculate_indicators
from workers.stock_scanner.models import IndicatorSnapshot, SignalResult, Ticker
from workers.stock_scanner.signal_engine import calculate_signal
from workers.stock_scanner.ticker_health import unhealthy_reason

MAX_ADDED_NAMES = 200


@dataclass(frozen=True)
class AddedRead:
    ticker: Ticker
    latest: IndicatorSnapshot
    signal: SignalResult


def _read_one(provider, settings, ticker: Ticker) -> AddedRead | None:
    provider_symbol = ticker.provider_symbol or ticker.symbol
    timeframe = ticker.scan_timeframe or settings.default_timeframe
    raw = provider.fetch_ohlcv(provider_symbol, timeframe, settings.lookback_period_days)
    candles = [replace(candle, symbol=ticker.symbol, timeframe=timeframe) for candle in raw]
    if not candles:
        return None
    listings = getattr(provider, "listings", None)
    listing = listings.get(provider_symbol) if isinstance(listings, dict) else None
    if unhealthy_reason(ticker, candles, listing, datetime.now(timezone.utc)):
        return None
    indicators = calculate_indicators(candles)
    if len(indicators) < 4:
        return None
    # No stored history for these names, so the bar before is scored here: it gives the change, and
    # lets a setup that has just broken read as broken.
    _, before = calculate_signal(ticker, indicators[-2], indicators[-3], indicators[-4], settings)
    previous = {"signal_score": before.signal_score, "signal_status": before.signal_status}
    _, signal = calculate_signal(ticker, indicators[-1], indicators[-2], indicators[-3], settings, previous)
    return AddedRead(ticker, indicators[-1], signal)


def read_added_names(provider, settings, tickers: list[Ticker]) -> dict[str, AddedRead]:
    """One read per name that could be scored. Silent: the caller logs counts."""
    reads: dict[str, AddedRead] = {}
    muted = logging.root.manager.disable
    logging.disable(logging.CRITICAL)  # the provider names the symbol in its own warnings
    try:
        with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
            for ticker in tickers[:MAX_ADDED_NAMES]:
                try:
                    read = _read_one(provider, settings, ticker)
                except Exception:  # noqa: BLE001 - one name must not cost the others
                    continue
                if read:
                    reads[ticker.symbol] = read
    finally:
        logging.disable(muted)
    return reads


def with_readings(overlays: list, reads: dict[str, AddedRead]) -> list:
    """Put the indicator readings in an added name's overlay: there is no signal row to read them from."""
    out = []
    for overlay in overlays:
        read = reads.get(overlay.symbol)
        if read:
            overlay = replace(overlay, explanation={
                **overlay.explanation,
                "readings": {
                    "rsi_14": read.latest.rsi_14,
                    "macd_state": read.latest.macd_state,
                    "macd_histogram": read.latest.macd_histogram,
                    "volume_ratio": read.latest.volume_ratio,
                    "score_delta": read.signal.signal_score_delta,
                },
            })
        out.append(overlay)
    return out
