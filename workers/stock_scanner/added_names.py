"""
Score the names readers added by hand (board row 23).

The hourly scan covers the shared universe. A holding or watched name outside it already has a row in
stock_tickers (the app writes it, with scanning off), so it was priced and never scored.

What anyone holds or watches is private and these names are only here because someone does. So:
  - nothing about them goes to a shared table (candles, signals and scanner runs are readable with
    the browser's anon key): the readings live only in the owner's own overlay rows;
  - nothing names them in a log (Actions logs are public): counts only;
  - they raise no operator signal alert and never enter the radar, digest or track record.

Off unless ADDED_NAMES_SCORING_ENABLED is on. The owner is told only about what happens after a name
is first scored: whatever was already true then is recorded in its overlay and never sent.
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
    previous_close: float | None  # of the bar before: what a reader's own level is checked against
    previous_time: datetime | None = None  # when that bar began: a crossing needs it to be the hour just before


def _read_one(provider, settings, ticker: Ticker, now: datetime) -> AddedRead | None:
    provider_symbol = ticker.provider_symbol or ticker.symbol
    timeframe = ticker.scan_timeframe or settings.default_timeframe
    raw = provider.fetch_ohlcv(provider_symbol, timeframe, settings.lookback_period_days)
    candles = [replace(candle, symbol=ticker.symbol, timeframe=timeframe) for candle in raw]
    if not candles:
        return None
    listings = getattr(provider, "listings", None)
    listing = listings.get(provider_symbol) if isinstance(listings, dict) else None
    if unhealthy_reason(ticker, candles, listing, now):
        return None
    indicators = calculate_indicators(candles)
    if len(indicators) < 4:
        return None
    # No stored history for these names, so the bar before is scored here: it gives the change, and
    # lets a setup that has just broken read as broken.
    _, before = calculate_signal(ticker, indicators[-2], indicators[-3], indicators[-4], settings)
    previous = {"signal_score": before.signal_score, "signal_status": before.signal_status}
    _, signal = calculate_signal(ticker, indicators[-1], indicators[-2], indicators[-3], settings, previous)
    return AddedRead(ticker, indicators[-1], signal, indicators[-2].close, indicators[-2].candle_time)


def window(tickers: list[Ticker], run_index: int, size: int = MAX_ADDED_NAMES) -> tuple[list[Ticker], int]:
    """The names this run scores, and how many wait for a later run.

    Past `size` names, a fixed cut would leave the late-alphabet ones unscored for good. Instead the
    sorted list is walked in slices, one slice per run (`run_index` is the half-hour count), so every name
    is reached within ceil(n / size) runs. Deterministic: no state to store.
    """
    ordered = sorted(tickers, key=lambda t: t.symbol)
    if len(ordered) <= size:
        return ordered, 0
    start = (run_index * size) % len(ordered)
    doubled = ordered + ordered
    return doubled[start : start + size], len(ordered) - size


def run_index(now: datetime | None = None) -> int:
    """Half-hours since the epoch: the scan runs at :17 and :47, so each run gets its own index."""
    return int((now or datetime.now(timezone.utc)).timestamp() // 1800)


def read_added_names(provider, settings, tickers: list[Ticker], now: datetime | None = None) -> dict[str, AddedRead]:
    """One read per name that could be scored. Silent: the caller logs counts.

    Names are readers' private holdings, so a skip is never logged by name (Actions logs are public):
    `last_skips` holds counts by reason for the caller to log.
    """
    global last_skips
    now = now or datetime.now(timezone.utc)
    reads: dict[str, AddedRead] = {}
    chosen, deferred = window(tickers, run_index(now))
    if deferred:
        # Words elsewhere promise a new name is scored "within about an hour"; that is false for a deferred slice.
        logging.getLogger(__name__).warning("Added names (%s) exceed the per-run cap of %s: %s wait for a later run", len(tickers), MAX_ADDED_NAMES, deferred)
    skips = {"deferred_to_a_later_run": deferred, "no_usable_read": 0, "error": 0}
    muted = logging.root.manager.disable
    logging.disable(logging.CRITICAL)  # the provider names the symbol in its own warnings
    try:
        with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
            for ticker in chosen:
                try:
                    read = _read_one(provider, settings, ticker, now)
                except Exception:  # noqa: BLE001 - one name must not cost the others
                    skips["error"] += 1
                    continue
                if read:
                    reads[ticker.symbol] = read
                else:
                    skips["no_usable_read"] += 1  # no candles, an unhealthy listing, or too little history
    finally:
        logging.disable(muted)
    last_skips = skips
    return reads


last_skips: dict[str, int] = {}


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


def _condition(decision, overlay) -> str:
    """What is true, finely enough that a change of it is news."""
    if decision.alert_type == "portfolio_risk":
        return f"portfolio_risk:{decision.payload.get('risk_state', overlay.risk_state)}"
    if decision.alert_type.startswith("reader_level_"):
        return f"{decision.alert_type}:{overlay.candle_time.isoformat()}"  # a crossing belongs to its bar
    return decision.alert_type


def after_baseline(overlays: list, held: dict[str, list[str]], decide) -> tuple[list, list]:
    """The overlays with their baseline kept, and only the decisions that are news.

    `held` is the baseline each item already has; an item without one is being scored for the first
    time. A condition leaves the baseline once it stops being true, so crossing it again is news.
    A holding bought on several days is one item: a lot added to it moves the whole, which is not news.
    """
    kept, news = [], []
    items: dict[tuple, list] = {}
    for overlay in overlays:
        items.setdefault((overlay.user_id, overlay.symbol), []).append(overlay)
    for group in items.values():
        ids = [getattr(overlay, "position_id", None) or getattr(overlay, "watchlist_item_id", None) for overlay in group]
        now = {_condition(decision, group[0]): decision for decision in decide(group)}
        first = any(item_id not in held for item_id in ids)
        already = set(now) if first else set(now) & {key for item_id in ids for key in held[item_id]}
        kept.extend(replace(overlay, explanation={**overlay.explanation, "already": sorted(already)}) for overlay in group)
        news.extend(decision for key, decision in now.items() if key not in already)
    return kept, news


def after_first_scan(overlays: list, read_baselines, decide) -> tuple[list, list]:
    """The same for holdings the shared scan covers: a lot bought years ago and typed in or imported today
    has passed every step up to its gain, and none of that happened since. A lot that was scanned before
    baselines were kept has none to go by, so it is told as it always was; so is a row with no id.
    """
    told = {(decision.user_id, decision.symbol) for decision in decide(overlays)}
    # Read only for holdings with something to tell: with nothing true now, nothing was already true.
    ids = [o.position_id for o in overlays if o.position_id and (o.user_id, o.symbol) in told]
    held = read_baselines(ids) if ids else {}
    asked = set(ids)
    held = {**held, **{o.position_id: [] for o in overlays if o.position_id not in asked}}
    return after_baseline(overlays, held, decide)
