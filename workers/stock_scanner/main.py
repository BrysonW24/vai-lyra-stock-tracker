from __future__ import annotations

from dataclasses import dataclass, field, replace
from datetime import datetime, timezone
from math import isfinite

from workers.stock_scanner.added_names import after_baseline, after_first_scan, read_added_names, with_readings
from workers.stock_scanner.alert_engine import (
    covering_alert_types,
    in_quiet_hours,
    one_alert_per_reading,
    portfolio_alert_decisions,
    should_send_alert_to_user,
    reader_level_decisions,
    signal_alert_decision,
    watchlist_alert_decisions,
)
from workers.stock_scanner.reader_day import reader_date
from workers.stock_scanner.candle_persistence import candles_to_persist, exchange_zone, previous_signal_time
from workers.stock_scanner.day_move import reading_figures
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.indicators import calculate_indicators
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.market_context import build_market_context
from workers.stock_scanner.market_data import create_provider
from workers.stock_scanner.models import IndicatorSnapshot, SignalResult, Ticker
from workers.stock_scanner.notification_dispatch import dispatch_notification
from workers.stock_scanner.portfolio_engine import calculate_portfolio_overlays
from workers.stock_scanner.same_company import saved_names
from workers.stock_scanner.small_names import is_small, own_symbols
from workers.stock_scanner.splits import YahooSplits, adjust_positions_for_splits, adjust_watchlist_for_splits
from workers.stock_scanner.scheduler_guard import should_run_now
from workers.stock_scanner.signal_engine import calculate_signal
from workers.stock_scanner.supabase_repo import SupabaseRepository
from workers.stock_scanner.message_ledger import count_send
from workers.stock_scanner.message_log import log_send
from workers.stock_scanner.telegram import build_invalidation_message, build_telegram_message, measured_state, send_telegram_message
from workers.stock_scanner.ticker_health import price_continuity_reason, unhealthy_reason
from workers.stock_scanner.watchlist_engine import calculate_watchlist_overlays


LOGGER = get_logger()

# A scan that scores less than this share of its universe has failed, whatever else went right: the
# provider is blocking, throttling or broken, and the dashboard is about to serve old readings as new.
MIN_SCAN_COVERAGE = 0.5

# Held-back names are public universe symbols; their reasons are kept short and few so one bad night cannot
# bloat the run row.
NOT_SCORED_REASON_CHARS = 240
NOT_SCORED_REASONS_SHOWN = 40


@dataclass
class _TickerScan:
    """What one ticker produced. `signal` is None when there was nothing to score."""

    candles_saved: int = 0
    indicators_saved: int = 0
    has_history: bool = False
    latest: IndicatorSnapshot | None = None
    signal: SignalResult | None = None
    signal_id: str | None = None
    previous_signal: dict | None = None
    not_scored: str | None = None
    previous_close: float | None = None
    previous_time: datetime | None = None
    # The day's move at this reading and whether the day had closed: `day_move.reading_figures`.
    reading_figures: dict = field(default_factory=dict)



def split_adjusted(positions, items, prices, split_history, user_id, now=None):
    """A reader's holdings and levels adjusted for splits as of this instant, which each name reads on
    its own exchange session (splits.session_today): not the UTC day and not the reader's date. A
    split dated the 10th in New York is not in effect at 00:30 on the 10th in Sydney, and the web app
    says the same. `user_id` is kept for callers; the reader's date is for display only."""
    moment = now or datetime.now(timezone.utc)
    return (
        adjust_positions_for_splits(positions, prices, split_history, moment),
        adjust_watchlist_for_splits(items, split_history, moment, prices),
    )

def _scan_ticker(repository: SupabaseRepository, provider, settings, ticker: Ticker, split_events=None) -> _TickerScan:
    """Fetch, score and persist one ticker. Raises on failure; the caller isolates it."""
    timeframe = ticker.scan_timeframe or settings.default_timeframe
    provider_symbol = ticker.provider_symbol or ticker.symbol
    LOGGER.info("Fetching %s (%s)", ticker.symbol, provider_symbol)

    raw_candles = provider.fetch_ohlcv(provider_symbol, timeframe, settings.lookback_period_days)
    candles = [replace(candle, symbol=ticker.symbol, timeframe=timeframe) for candle in raw_candles]
    if not candles:
        LOGGER.warning("No candles returned for %s", ticker.symbol)
        return _TickerScan(not_scored="the provider returned no data")

    priced_candles = [c for c in candles if c.close is not None and isfinite(c.close) and c.close > 0]
    listings = getattr(provider, "listings", None)
    listing = listings.get(provider_symbol) if isinstance(listings, dict) else None
    # A recent row with no close cannot make an old price look current.
    reason = unhealthy_reason(ticker, priced_candles or candles, listing, datetime.now(timezone.utc))
    if not reason and priced_candles:
        # The price must follow on from the close we already hold (splits divided out). One row read.
        reason = price_continuity_reason(
            priced_candles,
            repository.latest_stored_candle(ticker.symbol, timeframe),
            (lambda: split_events(provider_symbol)) if split_events else None,
        )
    if reason:
        # Nothing is stored: for a reused symbol these are another security's bars.
        LOGGER.warning("Not scoring %s: %s", ticker.symbol, reason)
        return _TickerScan(not_scored=reason)

    indicators = calculate_indicators(candles)
    if len(indicators) < 3:
        # Too little history to score yet - still store what exists so the baseline accrues.
        LOGGER.warning("Not enough indicators for %s", ticker.symbol)
        # A dated bar with no finite positive close is not a usable price. Keep it out of both
        # coverage and the public "prices only" count even if the provider returned rows.
        return _TickerScan(candles_saved=repository.save_candles(candles), has_history=bool(priced_candles))

    latest, previous, two_periods_ago = indicators[-1], indicators[-2], indicators[-3]

    # The indicators need the whole lookback; the database only needs what changed since
    # the last scan. See candle_persistence for the rule (and the outage that forced it).
    previous_signal = repository.get_previous_signal(ticker.symbol, timeframe, latest.candle_time)
    stored_through = previous_signal_time(repository.get_latest_signal_time(ticker.symbol, timeframe, latest.candle_time))
    candles_saved = repository.save_candles(candles_to_persist(candles, stored_through, zone=exchange_zone(ticker.symbol)))
    indicators_saved = repository.save_indicator(latest)
    score, signal = calculate_signal(ticker, latest, previous, two_periods_ago, settings, previous_signal)
    repository.save_signal_score(score)
    signal_id = repository.save_signal(signal)
    figures = reading_figures([(candle.candle_time, candle.close) for candle in priced_candles if candle.candle_time <= latest.candle_time], exchange_zone(ticker.symbol))
    return _TickerScan(candles_saved, indicators_saved, True, latest, signal, signal_id, previous_signal, previous_close=previous.close, previous_time=previous.candle_time, reading_figures=figures)


def _may_use_operator_chat(user_id: str | None, settings) -> bool:
    """The operator's Telegram chat receives the operator's alerts and unowned (single-operator)
    ones - never another account's, whatever went wrong on the way to that account."""
    return not user_id or user_id == settings.default_user_id


def _added_at(alert_type: str, payload: dict) -> dict:
    """A watched name's move is counted from when it was added: removing and adding it again sets a
    new add-time price, so what was told before that is about a different price."""
    added = payload.get("added_at") if alert_type.startswith("watchlist_price_move_") else None
    return {"not_before": added} if added else {}


def _keyed_for_this_add(repository, decision):
    """The router tells a dedupe key once, for ever. A step told before this add gets the add time
    in its key, so it can be told again; every other step keeps the key it always had."""
    added = _added_at(decision.alert_type, decision.payload).get("not_before")
    key = decision.payload.get("dedupe_key")
    if not added or not decision.user_id or not key or not repository.told_before(decision.user_id, key, added):
        return decision
    stamp = int(datetime.fromisoformat(added.replace("Z", "+00:00")).timestamp())
    return replace(decision, payload={**decision.payload, "dedupe_key": f"{key}:{stamp}"})


def _send_and_log_alert(
    repository: SupabaseRepository,
    signal_id: str | None,
    ticker: Ticker | None,
    signal: SignalResult | None,
    decision_symbol: str,
    alert_type: str,
    message: str,
    payload: dict,
    cooldown_hours: int,
    settings,
    user_id: str | None = None,
    chat_id: str | None = None,
    silent: bool = False,
) -> int:
    if repository.recently_alerted(decision_symbol, alert_type, cooldown_hours, user_id=user_id, **_added_at(alert_type, payload)):
        # The earlier implementation inserted a new "skipped" row every scan. That both bloated
        # stock_alerts and refreshed the cooldown timestamp indefinitely. A duplicate is already
        # evidenced by the original sent row; keep the worker log, not another DB row.
        LOGGER.info("Alert deduped by cooldown: %s", alert_type)
        return 0

    if not chat_id and not _may_use_operator_chat(user_id, settings):
        # send_telegram_message(chat_id=None) means "the operator's chat": never for someone else.
        LOGGER.info("Alert not sent: that account has no delivery channel of its own")
        return 0

    result = send_telegram_message(message, settings, chat_id=chat_id, silent=silent)
    count_send("alert", "telegram", result.sent_status)
    log_send(getattr(repository, "client", None), user_id or settings.default_user_id, alert_type, "telegram", result.sent_status, symbol=decision_symbol)
    repository.save_alert(
        signal_id=signal_id,
        symbol=decision_symbol,
        alert_type=alert_type,
        channel="telegram",
        message=message,
        sent_status=result.sent_status,
        error_message=result.error_message,
        payload=payload,
        user_id=user_id,
    )
    return 1 if result.sent_status == "sent" else 0


def _message_for_signal(signal: SignalResult, ticker: Ticker, previous_score: float | None, alert_type: str) -> str:
    if alert_type == "signal_invalidated":
        return build_invalidation_message(signal, ticker, previous_score)
    return build_telegram_message(signal, ticker, previous_score)


def _overlay_relevance(decision) -> float:
    """Deterministic relevance for portfolio/watchlist alerts so the user's relevance
    floor in the JS router actually applies (previously these defaulted to 100, which
    bypassed the floor entirely). Risk alerts stay 100 - they are safety-critical.
    Price-move alerts scale with the move: 60 base + 4 per percent, capped at 95."""
    if decision.alert_type == "portfolio_risk" or decision.alert_type.startswith("reader_level_"):
        return 100.0
    score = decision.payload.get("signal_score")
    if score is not None:
        return float(score)
    move_pct = decision.payload.get("current_move_pct")
    if move_pct is not None:
        return min(95.0, 60.0 + abs(float(move_pct)) * 4.0)
    return 70.0


def _signal_dispatch_body(signal: SignalResult) -> str:
    """Concise stat line for the multi-channel dispatch body. The JS notification layer adds the
    'Why' line and the 'Research, not advice.' suffix, so this stays a clean data line - unlike the
    verbose legacy Telegram message (which carries its own multi-section framing + disclaimer)."""
    metrics = signal.raw_payload or {}
    head = f"Score {signal.signal_score:.0f}/100"
    if signal.signal_score_delta is not None:
        head += f" ({signal.signal_score_delta:+.0f})"
    parts = [head]
    rsi = metrics.get("rsi_14")
    if rsi is not None:
        parts.append(f"RSI {float(rsi):.0f}")
    macd_hist = metrics.get("macd_histogram")
    if macd_hist is not None:
        parts.append(f"MACD hist {float(macd_hist):+.2f}")
    vol = metrics.get("volume_ratio")
    if vol is not None:
        parts.append(f"vol {float(vol):.1f}x")
    state = measured_state(signal.action_state)
    if state:
        parts.append(state)
    return ", ".join(parts)


def _route_signal_alert(repository, settings, signal_id, ticker, signal, decision, message) -> int:
    """Deliver a signal alert. Prefers multi-channel dispatch (web push + WhatsApp + Telegram)
    stamped with the operator user_id, and falls back to legacy single-operator Telegram ONLY when
    dispatch is unconfigured. Previously signal alerts hit legacy Telegram exclusively and never
    reached web push - the core alert type the user actually watches."""
    user_id = settings.default_user_id or None
    if is_small(decision.symbol) and decision.symbol.upper() not in own_symbols(repository, user_id):
        LOGGER.info("A small company's setup alert was not sent: the reader does not hold or watch it.")
        return 0
    rich_payload = {"reason": decision.reason, **decision.payload, "signal_score": getattr(signal, "signal_score", None)}

    if repository.recently_alerted(
        decision.symbol,
        decision.alert_type,
        decision.cooldown_hours,
        user_id=user_id,
    ):
        LOGGER.info("Signal alert deduped by cooldown: %s %s", decision.symbol, decision.alert_type)
        return 0

    if user_id and settings.notification_dispatch_enabled:
        # Respect per-type toggles before dispatching. Quiet hours are the router's: it HOLDS the
        # event and releases it when the window ends.
        user_prefs = repository.load_user_alert_preferences(user_id)
        can_send, gate_reason = should_send_alert_to_user(user_prefs, {}, decision.alert_type)
        if not can_send:
            LOGGER.info("Signal alert gated on %s: %s", decision.symbol, gate_reason)
            return 0
        dispatch_result = dispatch_notification(
            settings,
            user_id=user_id,
            symbol=decision.symbol,
            alert_type=decision.alert_type,
            title=f"{decision.symbol} {decision.alert_type.replace('_', ' ')}",
            body=_signal_dispatch_body(signal),
            reason=decision.reason,
            payload=rich_payload,
            relevance_score=float(getattr(signal, "signal_score", 0) or 0),
        )
        # The router's durable notification_events row already proves a dedupe. Saving another
        # stock_alerts row on every hourly attempt produced 8k+ duplicate rows in one week.
        if not dispatch_result.deduped:
            repository.save_alert(
                signal_id=signal_id, symbol=decision.symbol, alert_type=decision.alert_type,
                channel="multi_channel", message=message,
                sent_status=dispatch_result.log_status,
                error_message=dispatch_result.error_message,
                payload={**rich_payload, "dispatch_response": dispatch_result.response, "deduped": False},
                user_id=user_id,
            )
        if not dispatch_result.ok:
            # On the alert log already. Raised so the run is not reported as a success.
            raise RuntimeError("signal alert dispatch failed")
        # Counted only when it reached someone - an accepted-then-suppressed alert is not "sent".
        return 1 if dispatch_result.reached_someone else 0

    # Legacy fallback: single-operator Telegram (dispatch unconfigured). It never skips; inside
    # quiet hours it arrives without a sound. An unreadable setting means the default window, not a
    # lost alert.
    try:
        quiet_prefs = repository.load_user_alert_preferences(user_id) if user_id else {}
    except Exception as exc:  # noqa: BLE001 - this read only chooses the sound
        LOGGER.warning("Quiet hours could not be read: %s", type(exc).__name__)
        quiet_prefs = {}
    if quiet_prefs.get("frequency") == "briefings_only":
        return 0
    return _send_and_log_alert(
        repository, signal_id, ticker, signal, decision.symbol, decision.alert_type,
        message, {"reason": decision.reason, **decision.payload}, decision.cooldown_hours, settings,
        silent=in_quiet_hours(quiet_prefs),
    )


def _capture_market_context(repository: SupabaseRepository) -> None:
    """Best-effort market-context snapshot. Fully self-contained: any failure here
    (network, schema, parsing) is logged and swallowed so it can NEVER break the
    deterministic signal scan, which remains the source of truth."""
    try:
        snapshot = build_market_context()
        LOGGER.info("Market regime: %s (VIX=%s, Fear&Greed=%s)", snapshot.regime, snapshot.vix_price, snapshot.fear_greed_index)
        repository.save_market_context_snapshot(
            payload=snapshot.to_dict(),
            regime=snapshot.regime,
            fear_greed=snapshot.fear_greed_index,
            vix=snapshot.vix_price,
        )
    except Exception:  # noqa: BLE001 - market context is non-critical context, never fatal
        LOGGER.warning("Market-context capture skipped (non-fatal)", exc_info=True)


def main() -> None:
    settings = load_settings()
    if settings.default_user_id and not settings.notification_dispatch_enabled:
        LOGGER.warning(
            "DEFAULT_USER_ID is set but notification dispatch is unconfigured "
            "(APP_BASE_URL / NOTIFICATION_DISPATCH_SECRET) - web push + WhatsApp will NOT fire; "
            "only legacy single-operator Telegram. Set them in the GitHub Actions Production env."
        )
    repository = SupabaseRepository(settings)
    provider = create_provider(settings.market_data_provider)

    run_id = repository.create_run("hourly_stock_scanner", settings.default_timeframe)
    tickers_scanned = 0
    candles_saved = 0
    indicators_saved = 0
    signals_created = 0
    portfolio_overlays_created = 0
    watchlist_overlays_created = 0
    alerts_sent = 0

    latest_by_symbol: dict[str, IndicatorSnapshot] = {}
    signal_by_symbol: dict[str, SignalResult] = {}
    previous_close_by_symbol: dict[str, float | None] = {}
    previous_time_by_symbol: dict[str, datetime | None] = {}
    signal_id_by_symbol: dict[str, str | None] = {}
    ticker_by_symbol: dict[str, Ticker] = {}
    # Kept apart from signal_by_symbol, which is written to the public run record.
    signal_by_symbol_added: dict[str, SignalResult] = {}

    try:
        if not should_run_now(settings):
            LOGGER.info("Scanner skipped by market-hours guard")
            repository.finish_run(run_id, status="skipped")
            return

        _capture_market_context(repository)

        tickers = repository.load_active_tickers()
        LOGGER.info("Scanning %s tickers with %s", len(tickers), settings.market_data_provider)

        tickers_with_history = 0
        failed_symbols: list[str] = []
        stale_symbols: list[str] = []
        not_scored_reasons: dict[str, str] = {}
        # Asked only when a price is far from our last stored close; one lookup per symbol per run.
        company_names = {letters.upper(): ticker.company_name for ticker in tickers for letters in (ticker.symbol, ticker.provider_symbol)}
        split_events = YahooSplits(company_names).splits
        price_only_symbols: list[str] = []
        alert_errors = 0

        for ticker in tickers:
            ticker_by_symbol[ticker.symbol] = ticker
            try:
                scan = _scan_ticker(repository, provider, settings, ticker, split_events)
            except Exception as exc:  # noqa: BLE001 - one ticker must never take the scan down with it
                failed_symbols.append(ticker.symbol)
                LOGGER.warning("Ticker %s failed: %s", ticker.symbol, describe_error(exc))
                continue

            candles_saved += scan.candles_saved
            indicators_saved += scan.indicators_saved
            tickers_with_history += scan.has_history
            if scan.not_scored:
                stale_symbols.append(ticker.symbol)
                not_scored_reasons[ticker.symbol] = scan.not_scored[:NOT_SCORED_REASON_CHARS]
            signal = scan.signal
            if signal is None:
                if scan.has_history:
                    price_only_symbols.append(ticker.symbol)
                continue

            latest_by_symbol[ticker.symbol] = scan.latest
            signal_by_symbol[ticker.symbol] = signal
            signal_id_by_symbol[ticker.symbol] = scan.signal_id
            previous_close_by_symbol[ticker.symbol] = scan.previous_close
            previous_time_by_symbol[ticker.symbol] = scan.previous_time
            signals_created += 1
            tickers_scanned += 1

            try:
                previous_signal = scan.previous_signal
                decision = signal_alert_decision(signal, previous_signal, settings)
                if decision.should_send:
                    previous_score_raw = previous_signal.get("signal_score") if previous_signal else None
                    previous_score = float(previous_score_raw) if previous_score_raw is not None else None
                    message = _message_for_signal(signal, ticker, previous_score, decision.alert_type)
                    # The day's move and whether the day had closed, for the short message. Not stored with every signal.
                    decision = replace(decision, payload={**decision.payload, **scan.reading_figures})
                    alerts_sent += _route_signal_alert(repository, settings, scan.signal_id, ticker, signal, decision, message)
            except Exception as exc:  # noqa: BLE001 - counted: the run goes red once every ticker is done
                alert_errors += 1
                LOGGER.error("Signal alert for %s failed: %s", ticker.symbol, describe_error(exc))

        # PHASE 3: Per-user overlay loop
        # A failed read of the account list raises (it must never look like "no accounts", which
        # would pool every account's book into the operator's). Past that, one account's failure is
        # isolated from the others, and nothing about it reaches the public log but its type.
        holding_decisions: list = []
        all_watchlist_overlays: list = []
        account_errors = 0

        # Only the live source has a split history to read; the other sources run records as written.
        split_history = YahooSplits(saved_names(getattr(repository, "client", None))) if "yfinance" in str(getattr(provider, "source", "")) else None

        active_user_ids = repository.load_active_user_ids()
        if active_user_ids:
            LOGGER.info("Multi-user mode: processing %s active users", len(active_user_ids))
        # Names people added by hand: scored for their owners' own rows only (see added_names).
        added: dict = {}
        added_failed = False
        added_decisions: list = []
        try:
            extra = []
            if settings.added_names_scoring_enabled:
                extra = repository.load_added_tickers({t.symbol for t in tickers}, unowned_only=not active_user_ids)
            if extra:
                added = read_added_names(provider, settings, extra)
                from workers.stock_scanner import added_names as _added

                LOGGER.info("Added names: scored=%s not_scored=%s skipped_by_reason=%s", len(added), len(extra) - len(added), _added.last_skips)
        except Exception as exc:  # noqa: BLE001 - counted; the universe's overlays still run
            added_failed = True
            LOGGER.error("Added names could not be read: %s", type(exc).__name__)
        for symbol, read in added.items():
            latest_by_symbol[symbol] = read.latest
            signal_by_symbol_added[symbol] = read.signal
            ticker_by_symbol[symbol] = read.ticker
            previous_close_by_symbol[symbol] = read.previous_close
            previous_time_by_symbol[symbol] = read.previous_time
        overlay_signals = {**signal_by_symbol, **signal_by_symbol_added}

        # None = single-operator mode: only rows that belong to no account.
        for user_id in active_user_ids or [None]:
            try:
                if user_id is None:
                    positions = repository.load_portfolio_positions(unowned_only=True)
                    items = repository.load_watchlist_items(unowned_only=True)
                else:
                    positions = repository.load_portfolio_positions(user_id=user_id)
                    items = repository.load_watchlist_items(user_id=user_id)

                if split_history:
                    prices = {symbol: snapshot.close for symbol, snapshot in latest_by_symbol.items()}
                    positions, items = split_adjusted(positions, items, prices, split_history, user_id)
                portfolio_overlays = with_readings(calculate_portfolio_overlays(positions, latest_by_symbol, overlay_signals), added)
                watchlist_overlays = with_readings(calculate_watchlist_overlays(items, latest_by_symbol, overlay_signals), added)

                owner = user_id or settings.default_user_id
                if owner:
                    portfolio_overlays = [replace(overlay, user_id=owner) for overlay in portfolio_overlays]
                    watchlist_overlays = [replace(overlay, user_id=owner) for overlay in watchlist_overlays]

                # Added names are kept apart: they send only what happened after their first score.
                new_positions = [o for o in portfolio_overlays if o.symbol in added]
                new_watched = [o for o in watchlist_overlays if o.symbol in added]
                portfolio_overlays = [o for o in portfolio_overlays if o.symbol not in added]
                watchlist_overlays = [o for o in watchlist_overlays if o.symbol not in added]
                try:
                    portfolio_overlays, holding_news = after_first_scan(
                        portfolio_overlays,
                        lambda ids: repository.load_alert_baselines("portfolio_signal_overlay", "position_id", ids, unrecorded=[]),
                        portfolio_alert_decisions,
                    )
                    holding_decisions.extend(holding_news)
                except Exception as exc:  # noqa: BLE001 - counted; with no baseline they are neither saved nor sent, and the next scan tries again
                    portfolio_overlays = []
                    account_errors += 1
                    LOGGER.error("An account's holdings could not be compared: %s", type(exc).__name__)
                all_watchlist_overlays.extend(watchlist_overlays)
                if new_positions or new_watched:
                    try:
                        new_positions, position_news = after_baseline(
                            new_positions,
                            repository.load_alert_baselines("portfolio_signal_overlay", "position_id", [o.position_id for o in new_positions]),
                            portfolio_alert_decisions,
                        )
                        new_watched, watch_news = after_baseline(
                            new_watched,
                            repository.load_alert_baselines("watchlist_signal_overlay", "watchlist_item_id", [o.watchlist_item_id for o in new_watched]),
                            lambda found: reader_level_decisions(found, previous_close_by_symbol, previous_time_by_symbol) + watchlist_alert_decisions(found, settings),
                        )
                        added_decisions.extend(position_news + watch_news)
                        portfolio_overlays += new_positions
                        watchlist_overlays += new_watched
                    except Exception as exc:  # noqa: BLE001 - with no baseline they are neither saved nor sent
                        added_failed = True
                        LOGGER.error("Added names could not be compared: %s", type(exc).__name__)
                portfolio_overlays_created += repository.save_portfolio_overlays(portfolio_overlays)
                watchlist_overlays_created += repository.save_watchlist_overlays(watchlist_overlays)
            except Exception as exc:  # noqa: BLE001 - counted: the run goes red once every account is done
                account_errors += 1
                LOGGER.error("An account's overlays failed: %s", type(exc).__name__)

        # PHASE 4: Per-user alerts with gating
        # "Now meets your rule" is told once per run of being met, not on every scan while it stays met.
        # If the record cannot be read, nothing is taken as untold (fewer alerts, never more).
        met = [o for o in all_watchlist_overlays if o.watchlist_trigger_state == "triggered"]
        try:
            untold = repository.load_untold_rules(met) if met else set()
        except Exception as exc:  # noqa: BLE001 - counted; the next scan reads again
            untold = set()
            alert_errors += 1
            LOGGER.error("Watch rules' earlier states could not be read: %s", type(exc).__name__)
        all_decisions = (
            reader_level_decisions(all_watchlist_overlays, previous_close_by_symbol, previous_time_by_symbol)
            + holding_decisions
            + watchlist_alert_decisions(all_watchlist_overlays, settings, untold)
            + added_decisions
        )
        # One reading sends one alert: of the steps a move passed since the last scan, the deepest.
        for decision in one_alert_per_reading(all_decisions):
            try:
                if not decision.should_send:
                    continue

                # A deeper step already told to this reader covers the shallower ones the same way.
                if any(
                    repository.recently_alerted(
                        decision.symbol,
                        kind,
                        decision.cooldown_hours,
                        user_id=decision.user_id,
                        **_added_at(decision.alert_type, decision.payload),
                    )
                    for kind in covering_alert_types(decision)
                ):
                    LOGGER.info("User alert deduped by cooldown: %s", decision.alert_type)
                    continue

                # For multi-user, check per-user alert preferences before sending. Quiet hours never
                # skip: the router holds and releases, and a direct send from here goes silently.
                chat_id = None
                silent = False
                if decision.user_id:
                    user_prefs = repository.load_user_alert_preferences(decision.user_id)
                    ticker_prefs = repository.load_ticker_alert_preferences(decision.user_id, decision.symbol)
                    silent = in_quiet_hours(user_prefs)
                    can_send, gate_reason = should_send_alert_to_user(user_prefs, ticker_prefs, decision.alert_type)
                    if not can_send:
                        LOGGER.info("User alert gated: %s", decision.alert_type)
                        continue

                    # Get user's notification channel (Telegram chat_id)
                    channel = repository.load_notification_channel(decision.user_id, channel_type="telegram")
                    if channel:
                        chat_id = channel.get("destination")

                signal = overlay_signals.get(decision.symbol)
                ticker = ticker_by_symbol.get(decision.symbol, Ticker(symbol=decision.symbol, provider_symbol=decision.symbol, company_name=decision.symbol))
                signal_id = signal_id_by_symbol.get(decision.symbol)
                is_level = decision.alert_type.startswith("reader_level_")
                title = f"{decision.symbol}: your level" if is_level else f"{decision.symbol} {decision.alert_type.replace('_', ' ')}"
                if is_level:
                    message = f"{decision.reason}\n\nNot financial advice."
                elif signal:
                    message = _message_for_signal(signal, ticker, signal.previous_signal_score, decision.alert_type)
                else:
                    message = f"{decision.alert_type.replace('_', ' ').title()}\n\n{decision.reason}\n\nNot financial advice."

                if decision.user_id and settings.notification_dispatch_enabled:
                    decision = _keyed_for_this_add(repository, decision)
                    dispatch_result = dispatch_notification(
                        settings,
                        user_id=decision.user_id,
                        symbol=decision.symbol,
                        alert_type=decision.alert_type,
                        title=title,
                        body=decision.reason,
                        reason=decision.reason,
                        payload={"reason": decision.reason, **decision.payload},
                        relevance_score=_overlay_relevance(decision),
                    )
                    if not dispatch_result.deduped:
                        repository.save_alert(
                            signal_id=signal_id,
                            symbol=decision.symbol,
                            alert_type=decision.alert_type,
                            channel="multi_channel",
                            message=message,
                            sent_status=dispatch_result.log_status,
                            error_message=dispatch_result.error_message,
                            payload={
                                "reason": decision.reason,
                                **decision.payload,
                                "dispatch_response": dispatch_result.response,
                                "deduped": False,
                            },
                            user_id=decision.user_id,
                        )
                    if dispatch_result.ok:
                        alerts_sent += 1 if dispatch_result.reached_someone else 0
                        continue
                    alert_errors += 1
                    if not _may_use_operator_chat(decision.user_id, settings):
                        # The router is the only way to another account (it owns their mutes and quiet
                        # hours). The failure is on the alert log, and a failed row starts no cooldown,
                        # so the next scan tries again.
                        continue

                alerts_sent += _send_and_log_alert(
                    repository,
                    signal_id,
                    ticker,
                    signal,
                    decision.symbol,
                    decision.alert_type,
                    message,
                    {"reason": decision.reason, **decision.payload},
                    decision.cooldown_hours,
                    settings,
                    user_id=decision.user_id,
                    chat_id=chat_id,
                    silent=silent,
                )
            except Exception as exc:  # noqa: BLE001 - counted: the run goes red once every alert is tried
                alert_errors += 1
                LOGGER.error("A user alert (%s) failed: %s", decision.alert_type, type(exc).__name__)

        problems: list[str] = []
        if tickers and (tickers_scanned == 0 or tickers_with_history < len(tickers) * MIN_SCAN_COVERAGE):
            problems.append(
                f"scan coverage too low: scored {tickers_scanned} of {len(tickers)} tickers "
                f"({tickers_with_history} returned data, {len(failed_symbols)} raised)"
            )
        if added_failed:
            problems.append("hand-added names could not be read")
        if account_errors:
            problems.append(f"{account_errors} account(s) failed")
        if alert_errors:
            problems.append(f"{alert_errors} alert(s) failed")

        if stale_symbols:
            print("::warning::Not scored (stale, missing, no longer that company or price out of line): "
                  + "; ".join(f"{symbol} - {not_scored_reasons[symbol]}" for symbol in stale_symbols[:NOT_SCORED_REASONS_SHOWN]))
        repository.finish_run(
            run_id,
            status="failed" if problems else "success",
            tickers_scanned=tickers_scanned,
            candles_saved=candles_saved,
            indicators_saved=indicators_saved,
            signals_created=signals_created,
            portfolio_overlays_created=portfolio_overlays_created,
            watchlist_overlays_created=watchlist_overlays_created,
            alerts_sent=alerts_sent,
            error_message="; ".join(problems) or None,
            # Universe symbols only. This table is readable with the browser's anon key, so what
            # anyone holds or watches must never be written to it.
            payload={
                "symbols_scanned": sorted(signal_by_symbol.keys()),
                "symbols_not_scored": stale_symbols,
                # Why, for each: the run record is where a held-back name is read, not only the log line.
                "not_scored_reasons": dict(list(not_scored_reasons.items())[:NOT_SCORED_REASONS_SHOWN]),
                "symbols_failed": sorted(failed_symbols),
                # Versioned, same-run public-universe coverage. Readers must leave older run
                # records without this object unknown; listed minus scored includes failed and
                # unpriced names. finished_at on this row is the snapshot's completion time.
                "scan_coverage": {
                    "version": 1,
                    "universe": "active_scan_tickers",
                    "listed_count": len(tickers),
                    "scored_count": len(signal_by_symbol),
                    "price_only_count": len(price_only_symbols),
                    "price_only_symbols": sorted(price_only_symbols),
                },
            },
        )
        LOGGER.info(
            "Scanner finished: tickers=%s candles=%s indicators=%s signals=%s portfolio_overlays=%s watchlist_overlays=%s alerts=%s failed_tickers=%s",
            tickers_scanned,
            candles_saved,
            indicators_saved,
            signals_created,
            portfolio_overlays_created,
            watchlist_overlays_created,
            alerts_sent,
            len(failed_symbols),
        )
        if failed_symbols:
            print(f"::warning::{len(failed_symbols)} ticker(s) failed this scan: {', '.join(sorted(failed_symbols)[:20])}")
        if problems:
            print(f"::error::Scanner FAILED: {'; '.join(problems)}")
            raise SystemExit(1)
    except Exception as exc:
        # No traceback: error text can quote account rows, and this log is public.
        LOGGER.error("Scanner failed: %s", describe_error(exc))
        repository.finish_run(
            run_id,
            status="failed",
            tickers_scanned=tickers_scanned,
            candles_saved=candles_saved,
            indicators_saved=indicators_saved,
            signals_created=signals_created,
            portfolio_overlays_created=portfolio_overlays_created,
            watchlist_overlays_created=watchlist_overlays_created,
            alerts_sent=alerts_sent,
            error_message=describe_error(exc),
        )
        raise


if __name__ == "__main__":
    main()
