"""Nightly outcome-labeling job: fills `signal_outcomes` with forward returns for every
setup the scanner published, then sends the coaching follow-up ("your NVDA setup from
Jul 9 is +8.2% after 5 days; cohort median +3.2%") once a signal's 5-day horizon resolves.

Everything here is deterministic and engine-owned: returns come from the SAME stored
candles the score used (`stock_candles`), medians from `outcome_engine`. A result is read at
the setup's own hour on the Nth day its exchange trades (`outcome_days`), never by counting
hourly prices: a day that closes early has fewer of them. Signals inside the window are
read every night so horizons fill in as days pass and a corrected price reaches its results.
Each stored row names the results that were read by the calendar. A saved figure the row does
not name was read the old way, before the day fix: it is written back exactly as it was saved,
and stands until a step someone approved changes it (`outcome_day_fix`).

Run: python -m workers.stock_scanner.outcome_job (scheduled by nightly-maintenance.yml).
Backfill: OUTCOME_LOOKBACK_DAYS=365 (outcome-backfill.yml, run by hand) labels older setups and
sends no follow-ups.
Demo-safe: no Supabase configured = clean no-op.
"""

from __future__ import annotations

import os
from bisect import bisect_left
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from statistics import median
from typing import Any, Mapping

from workers.stock_scanner.call_outcomes import label_calls
from workers.stock_scanner.config import Settings, load_settings
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.market_data import MarketDataProvider, create_provider
from workers.stock_scanner.notification_dispatch import dispatch_notification
from workers.stock_scanner.outcome_baseline import INDEX_SYMBOL, CloseSeries, Yardsticks, is_us_name
from workers.stock_scanner.outcome_days import HORIZON_DAYS, marked, price_time_on_day, read_by_day
from workers.stock_scanner.outcome_engine import (
    WIN_THRESHOLD_PCT,
    OutcomeResult,
    aggregate_outcomes,
    compute_outcome,
)
from workers.stock_scanner.paper_idea_levels import label_levels
from workers.stock_scanner.paper_idea_outcomes import label_pretend_buys
from workers.stock_scanner.score_label import SCORE_UNTESTED
from workers.stock_scanner.small_names import is_small, own_symbols
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("stock_scanner.outcome_job")

# Longer than the 120-day signal cut-off of scripts/prune-old-rows.sql: every setup is therefore labelled
# several times before it can be pruned, and a night or two the job missed can never leave an old setup
# unmeasured (which makes the prune refuse to run at all). Re-labelling is an upsert, so the longer window
# only costs rows read, not rows written.
LOOKBACK_DAYS = 125
LABELED_STATUSES: tuple[str, ...] = ("strong_setup", "watchlist_setup")
# A full US day has 7 hourly prices. These counts no longer decide which price a new result is read from
# (outcome_days.py does, by the exchange's calendar). They say when a setup is old enough to label at all, how
# far max upside and drawdown look, and which price a result saved before the day fix was read from.
HORIZONS_BARS = {"1d": 7, "5d": 35, "20d": 140, "60d": 420}
MIN_BARS_TO_LABEL = HORIZONS_BARS["1d"]
# A stored outcome's key: symbol, the signal's candle time, signal type, signal status.
Key = tuple[str, datetime, str, str]
# Only follow up on recent signals so a first-ever backfill can't spam months of history.
FOLLOWUP_MAX_AGE_DAYS = 14
# A busy fortnight holds hundreds of resolved setups: send the strongest few, one per symbol.
MAX_FOLLOWUPS_PER_RUN = 3
# A stock that stays a setup is one setup, not one an hour (STRETCH_DAYS in src/lib/score-test.ts).
SETUP_STRETCH = timedelta(days=28)
# Under this many, a percentage says more than the count can carry.
COHORT_PERCENT_FROM = 20


def parse_ts(value: Any) -> datetime:
    """Parse a Supabase timestamptz (handles trailing Z) into an aware UTC datetime."""
    text = str(value).replace("Z", "+00:00")
    parsed = datetime.fromisoformat(text)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def lookback_days() -> int:
    """The nightly window, unless OUTCOME_LOOKBACK_DAYS asks for a backfill."""
    raw = os.getenv("OUTCOME_LOOKBACK_DAYS", "").strip()
    if not raw:
        return LOOKBACK_DAYS
    if not raw.isdigit() or int(raw) < 1:
        raise SystemExit("OUTCOME_LOOKBACK_DAYS must be a whole number of days, 1 or more")
    return int(raw)


def priced_closes(candles: list[Any]) -> tuple[list[datetime], list[float]]:
    """A share's priced bars as two lists in step, oldest first: when, and the close."""
    priced = sorted((c.candle_time, float(c.close)) for c in candles if c.close is not None and c.close > 0)
    return [at for at, _ in priced], [close for _, close in priced]


def returns_by_trading_day(
    symbol: str, start: datetime, entry_price: float, priced: tuple[list[datetime], list[float]]
) -> dict[str, float | None]:
    """Each result column, in percent from `entry_price`: the close at the setup's own hour on the Nth day its
    exchange trades (outcome_days.py). None until that price is stored, and when that day has no price."""
    times, closes = priced
    returns: dict[str, float | None] = {}
    for horizon, days in HORIZON_DAYS.items():
        at = price_time_on_day(times, symbol, start, days) if entry_price > 0 else None
        returns[f"return_{horizon}"] = None if at is None else (closes[bisect_left(times, at)] - entry_price) / entry_price * 100
    return returns


def outcome_key(row: Mapping[str, Any]) -> Key:
    return (str(row["symbol"]), parse_ts(row["signal_candle_time"]), str(row["signal_type"]), str(row["signal_status"]))


def saved_by_key(rows: list[dict[str, Any]]) -> dict[Key, dict[str, Any]]:
    """Saved outcomes, each under its key."""
    return {outcome_key(row): row for row in rows}


def standing_results(
    symbol: str, start: datetime, entry_price: float, priced: tuple[list[datetime], list[float]], old: Mapping[str, Any] | None
) -> dict[str, Any]:
    """Each result as it will stand, and the row's marker.

    A figure saved the old way (the marker does not name it as read by the calendar) stays exactly as saved. Every
    other result is read by the calendar each night, as before, so one read from a price that was later corrected
    (a split, say) is put right the next night; it is named in the marker. A read that finds no price never
    blanks a figure that is saved.
    """
    fresh = returns_by_trading_day(symbol, start, entry_price, priced)
    marker = old.get("sample_horizon_bars") if old else None
    by_day = read_by_day(marker)
    results: dict[str, Any] = {}
    for horizon in HORIZON_DAYS:
        name = f"return_{horizon}"
        kept = old.get(name) if old else None
        if kept is not None and (horizon not in by_day or fresh[name] is None):
            results[name] = float(kept)
            continue
        results[name] = fresh[name]
        if fresh[name] is not None:
            by_day.add(horizon)
    results["sample_horizon_bars"] = marked(marker, by_day, HORIZONS_BARS)
    return results


def standing_yardsticks(
    yardsticks: Yardsticks, symbol: str, start: datetime, marker: object, old: Mapping[str, Any] | None, own: CloseSeries | None = None
) -> dict[str, float | None]:
    """The yardstick fields for one row, each moving with its result.

    For a result read by the calendar (named in the marker) or not read yet, the yardsticks are measured by the
    calendar each night. For a result saved the old way, a saved yardstick stays exactly as saved and an empty one
    is measured over the old count of hourly prices, the hours that result was read over. A measure that finds
    nothing never blanks a yardstick that is saved.

    `own` is the closes of a name that has left the scan. They measure a result that comes in with this run only: one
    saved before with no yardstick keeps none.
    """
    by_day = read_by_day(marker)
    by_calendar = yardsticks.fields(symbol, start)
    by_own = by_calendar if own is None else yardsticks.fields(symbol, start, own)
    by_count: dict[str, float | None] | None = None
    fields: dict[str, float | None] = {}
    for horizon in HORIZON_DAYS:
        saved_before = bool(old) and old.get(f"return_{horizon}") is not None
        old_way = horizon not in by_day and saved_before
        if old_way and by_count is None:
            by_count = yardsticks.fields_by_count(symbol, start, HORIZONS_BARS)
        source = by_count if old_way else by_calendar if saved_before else by_own
        for name in (f"scan_return_{horizon}", f"index_return_{horizon}"):
            if name not in source:  # the index fields are absent when the index was not read
                continue
            kept = old.get(name) if old else None
            fields[name] = kept if kept is not None and (old_way or source[name] is None) else source[name]
    return fields


def label_outcomes(
    repo: SupabaseRepository,
    settings: Settings,
    now: datetime | None = None,
    window_days: int = LOOKBACK_DAYS,
    saved: Mapping[Key, Mapping[str, Any]] | None = None,
) -> tuple[list[OutcomeResult], list[dict[str, Any]]]:
    """Compute forward returns for every labelable setup in the window.

    `saved` is what is stored for the window already (read here when not given): a saved figure is kept.

    Returns (outcomes, followup_candidates) where followup_candidates carry the raw
    signal rows whose 5d horizon has resolved recently enough to message about.
    """
    if now is None:
        now = datetime.now(timezone.utc)
    since = now - timedelta(days=window_days)
    timeframe = settings.default_timeframe
    if saved is None:
        saved = saved_by_key(repo.load_saved_outcomes(since))

    signals = repo.load_signals_for_outcomes(since, LABELED_STATUSES, timeframe)
    if not signals:
        return [], []

    # One candle load per symbol, from that symbol's earliest signal onward.
    earliest_by_symbol: dict[str, datetime] = {}
    for row in signals:
        symbol = str(row["symbol"])
        candle_time = parse_ts(row["candle_time"])
        if symbol not in earliest_by_symbol or candle_time < earliest_by_symbol[symbol]:
            earliest_by_symbol[symbol] = candle_time

    candles_by_symbol = {
        symbol: repo.load_candles_from(symbol, timeframe, start)
        for symbol, start in earliest_by_symbol.items()
    }

    priced_by_symbol = {symbol: priced_closes(candles) for symbol, candles in candles_by_symbol.items()}

    outcomes: list[OutcomeResult] = []
    followup_candidates: list[dict[str, Any]] = []
    followup_age_floor = now - timedelta(days=FOLLOWUP_MAX_AGE_DAYS)

    for row in signals:
        symbol = str(row["symbol"])
        candle_time = parse_ts(row["candle_time"])
        candles = candles_by_symbol.get(symbol) or []
        entry = next(
            (c for c in candles if c.candle_time == candle_time and c.close is not None),
            None,
        )
        if entry is None or entry.close is None:
            continue
        # Stop at the longest horizon, so max upside and drawdown mean the same thing whether
        # the setup is labelled this month or a year later.
        candles_after = [c for c in candles if c.candle_time > candle_time][: HORIZONS_BARS["60d"]]
        if len(candles_after) < MIN_BARS_TO_LABEL:
            continue  # too young - horizons would be filled from a partial window

        outcome = compute_outcome(
            symbol=symbol,
            signal_candle_time=candle_time,
            signal_type=str(row["signal_type"]),
            signal_status=str(row["signal_status"]),
            signal_score=float(row["signal_score"]),
            entry_price=float(entry.close),
            candles_after=candles_after,
            horizons_bars=HORIZONS_BARS,
        )
        old = saved.get((symbol, candle_time, str(row["signal_type"]), str(row["signal_status"])))
        outcome = replace(outcome, **standing_results(symbol, candle_time, float(entry.close), priced_by_symbol[symbol], old))
        outcomes.append(outcome)

        if outcome.return_5d is not None and candle_time >= followup_age_floor:
            followup_candidates.append({**row, "outcome": outcome})

    return outcomes, followup_candidates


def load_yardsticks(
    repo: SupabaseRepository,
    settings: Settings,
    provider: MarketDataProvider,
    start: datetime,
    now: datetime | None = None,
) -> Yardsticks | None:
    """What the scanned names and the index did since `start`, or None when the names cannot be read.

    The yardsticks are extra: nothing here may cost the night its labels.
    """
    if now is None:
        now = datetime.now(timezone.utc)
    timeframe = settings.default_timeframe
    try:
        scanned = {
            ticker.symbol: CloseSeries.build(repo.load_closes_from(ticker.symbol, timeframe, start))
            for ticker in repo.load_active_tickers()
            if is_us_name(ticker.symbol)
        }
    except Exception as exc:  # noqa: BLE001 - see the docstring
        LOGGER.warning("Outcome yardsticks skipped, labels kept: %s", describe_error(exc))
        return None

    return Yardsticks(scanned, load_index(provider, timeframe, start, now), HORIZON_DAYS)


def load_index(provider: MarketDataProvider, timeframe: str, start: datetime, now: datetime) -> CloseSeries | None:
    """The index fund's closes since `start`, in one request; None when they could not be read."""
    index: CloseSeries | None = None
    try:
        candles = provider.fetch_ohlcv(INDEX_SYMBOL, timeframe, (now - start).days + 5)
        if candles:
            index = CloseSeries.build((candle.candle_time, candle.close) for candle in candles)
    except Exception as exc:  # noqa: BLE001 - the yardsticks are extra
        LOGGER.warning("Index yardstick skipped: %s", describe_error(exc))
    if index is None:
        LOGGER.warning("No %s prices this run: the index columns are left as they are", INDEX_SYMBOL)
    return index


def closes_off_the_scan(
    repo: SupabaseRepository, timeframe: str, outcomes: list[OutcomeResult], yardsticks: Yardsticks
) -> dict[str, CloseSeries]:
    """The stored closes of each US name with an outcome that is no longer scanned, from its first setup on.

    A name whose closes cannot be read is left out, and its results are saved with no yardstick.
    """
    first: dict[str, datetime] = {}
    for outcome in outcomes:
        if is_us_name(outcome.symbol) and not yardsticks.scans(outcome.symbol):
            first[outcome.symbol] = min(outcome.signal_candle_time, first.get(outcome.symbol, outcome.signal_candle_time))
    closes: dict[str, CloseSeries] = {}
    for symbol, start in first.items():
        try:
            closes[symbol] = CloseSeries.build(repo.load_closes_from(symbol, timeframe, start))
        except Exception as exc:  # noqa: BLE001 - the yardsticks are extra, the labels come first
            LOGGER.warning("No yardsticks for one name that has left the scan: %s", describe_error(exc))
    return closes


def outcome_records(
    outcomes: list[OutcomeResult],
    yardsticks: Yardsticks | None,
    saved: Mapping[Key, Mapping[str, Any]] | None = None,
    off_scan: Mapping[str, CloseSeries] | None = None,
) -> list[dict[str, Any]]:
    """The rows to store: each outcome, with its yardsticks where there are any. `saved` is what is stored already,
    and `off_scan` the closes of the names that have left the scan."""
    saved = saved or {}
    off_scan = off_scan or {}
    records = []
    for outcome in outcomes:
        old = saved.get((outcome.symbol, outcome.signal_candle_time, outcome.signal_type, outcome.signal_status))
        measured = (
            standing_yardsticks(yardsticks, outcome.symbol, outcome.signal_candle_time, outcome.sample_horizon_bars, old, off_scan.get(outcome.symbol))
            if yardsticks else {}
        )
        records.append({**outcome.to_record(), **measured})
    return records


def older_outcomes(repo: SupabaseRepository) -> list[dict[str, Any]]:
    """Stored outcomes with no yardstick; none when they cannot be read, as before migration 124 is applied."""
    try:
        return repo.load_outcomes_without_yardsticks()
    except Exception as exc:  # noqa: BLE001 - the backfill's labels come first
        LOGGER.warning("Older outcomes get no yardsticks this run: %s", describe_error(exc))
        return []


OLDER_KEYS = ("symbol", "signal_candle_time", "signal_type", "signal_status", "signal_score")


def older_yardstick_records(rows: list[dict[str, Any]], yardsticks: Yardsticks) -> list[dict[str, Any]]:
    """Yardsticks for stored outcomes whose signal row is pruned, so they can no longer be labelled again.

    Only the key, the score the table requires and the yardsticks: the stored returns are not touched, and a
    yardstick the row already has is written back as it is.
    """
    return [
        {
            **{key: row[key] for key in OLDER_KEYS},
            **standing_yardsticks(yardsticks, str(row["symbol"]), parse_ts(row["signal_candle_time"]), row.get("sample_horizon_bars"), row),
        }
        for row in rows
    ]


def _format_pct(value: float | None) -> str:
    if value is None:
        return "n/a"
    shown = round(value, 1)
    return "0.0%" if shown == 0 else f"{shown:+.1f}%"


def similar_moves(outcome: OutcomeResult, outcomes: list[OutcomeResult]) -> list[float]:
    """The 5-day moves of setups like this one in other stocks, smallest first.

    The scan flags a stock every hour it stays a setup, so each stock counts once in each four-week stretch, at its
    first flag, as the market test on the Track Record counts them. The stock the message is about is left out: its
    own setup is not a similar one. A setup whose five days are not up yet has no move, so it is not counted.
    Small companies move far more than the rest, so the two are never counted together.
    """
    small = is_small(outcome.symbol)
    alike = [
        o for o in outcomes
        if (o.signal_type, o.signal_status) == (outcome.signal_type, outcome.signal_status) and o.symbol != outcome.symbol
        and is_small(o.symbol) == small
    ]
    if not alike:
        return []
    start = min(o.signal_candle_time for o in alike)
    first: dict[tuple[str, int], OutcomeResult] = {}
    for o in sorted(alike, key=lambda o: o.signal_candle_time):
        first.setdefault((o.symbol, (o.signal_candle_time - start) // SETUP_STRETCH), o)
    return sorted(o.return_5d for o in first.values() if o.return_5d is not None)


def cohort_line(moves: list[float]) -> str:
    """How similar setups went, as a real count at any size. A percentage and the middle move only from 20 up."""
    if not moves:
        return ""
    figures = cohort_figures(moves)
    rose, of = figures["cohort_rose"], figures["cohort_setups"]
    bar = f"more than {WIN_THRESHOLD_PCT:g}% in 5 trading days."
    if of == 1:
        return f"The one similar setup {'rose' if rose else 'did not rise'} {bar}"
    if of < COHORT_PERCENT_FROM:
        return f"{rose:,} of {of:,} similar setups rose {bar}"
    return f"{rose:,} of {of:,} similar setups ({int(100 * rose / of + 0.5)}%) rose {bar} The middle one moved {_format_pct(figures['cohort_median_pct'])}."


def build_followup_body(outcome: OutcomeResult, moves: list[float]) -> str:
    """Engine-owned follow-up copy: realised returns, then how similar setups went.

    The research line closes the body on a line of its own, so every renderer that adds its own
    closing line drops this one whole and the reader sees it once.
    """
    signal_day = outcome.signal_candle_time.date().isoformat()
    status_label = outcome.signal_status.replace("_", " ")
    parts = [
        f"{outcome.symbol} {status_label} from {signal_day} (score {outcome.signal_score:.0f}):"
        f" {_format_pct(outcome.return_5d)} after 5 trading days"
        f" (1d {_format_pct(outcome.return_1d)},"
        f" max upside {_format_pct(outcome.max_upside_pct)},"
        f" max drawdown {_format_pct(outcome.max_drawdown_pct)})."
    ]
    if moves:
        parts.append(cohort_line(moves))
    parts.append(SCORE_UNTESTED)
    return " ".join(parts) + "\nResearch, not advice."


def cohort_figures(moves: list[float]) -> dict[str, Any]:
    """How similar setups went, as figures for the short message, which words them the same way. Empty when none have."""
    if not moves:
        return {}
    return {
        "cohort_setups": len(moves),
        "cohort_rose": sum(1 for move in moves if move > WIN_THRESHOLD_PCT),
        "cohort_median_pct": median(moves),
        "cohort_win_threshold_pct": WIN_THRESHOLD_PCT,
    }


def send_followups(
    repo: SupabaseRepository,
    settings: Settings,
    followup_candidates: list[dict[str, Any]],
    outcomes: list[OutcomeResult],
) -> int:
    """Dispatch one signal_followup per resolved setup, deduped via stock_alerts."""
    user_id = settings.default_user_id or None
    if not user_id or not settings.notification_dispatch_enabled:
        return 0

    if any(is_small(c["outcome"].symbol) for c in followup_candidates):
        # Taken out before the loop, so a small company the reader does not hold or watch never uses up a place.
        own = own_symbols(repo, user_id)
        followup_candidates = [c for c in followup_candidates if not is_small(c["outcome"].symbol) or c["outcome"].symbol.upper() in own]

    sent = 0
    messaged: set[str] = set()
    strongest_first = sorted(
        followup_candidates,
        key=lambda c: (c["outcome"].signal_score, c["outcome"].signal_candle_time),
        reverse=True,
    )
    for candidate in strongest_first:
        if len(messaged) >= MAX_FOLLOWUPS_PER_RUN:
            break
        outcome: OutcomeResult = candidate["outcome"]
        signal_time_iso = outcome.signal_candle_time.isoformat()
        if outcome.symbol in messaged or repo.followup_already_sent(outcome.symbol, signal_time_iso):
            continue
        messaged.add(outcome.symbol)

        moves = similar_moves(outcome, outcomes)
        body = build_followup_body(outcome, moves)
        result = dispatch_notification(
            settings,
            user_id=user_id,
            symbol=outcome.symbol,
            alert_type="signal_followup",
            title=f"{outcome.symbol} follow-up: {_format_pct(outcome.return_5d)} in 5 days",
            body=body,
            reason=f"5-day horizon resolved for the {outcome.signal_status} signal from {signal_time_iso}",
            payload={
                "signal_candle_time": signal_time_iso,
                "signal_status": outcome.signal_status,
                "return_1d": outcome.return_1d,
                "return_5d": outcome.return_5d,
                "max_upside_pct": outcome.max_upside_pct,
                "max_drawdown_pct": outcome.max_drawdown_pct,
                **cohort_figures(moves),
                "dedupe_key": f"signal_followup:{outcome.symbol}:{signal_time_iso}",
            },
            relevance_score=float(outcome.signal_score),
            notification_type="signal_followup",
        )
        repo.save_alert(
            signal_id=None,
            symbol=outcome.symbol,
            alert_type="signal_followup",
            channel="multi_channel",
            message=body,
            sent_status=result.log_status,
            error_message=result.error_message,
            payload={"signal_candle_time": signal_time_iso, "deduped": result.deduped},
            user_id=user_id,
        )
        if result.reached_someone:
            sent += 1
    return sent


def main() -> None:
    settings = load_settings()
    repo = SupabaseRepository(settings)
    window_days = lookback_days()
    backfill = window_days > LOOKBACK_DAYS
    run_id = repo.create_run("outcome_backfill" if backfill else "nightly_outcomes", settings.default_timeframe)
    try:
        if not repo.enabled:
            LOGGER.info("Supabase not configured - outcome job is a no-op (demo mode)")
            repo.finish_run(run_id, status="skipped")
            return

        now = datetime.now(timezone.utc)
        # What is stored already. Without it a saved figure could be written over, so a failed read fails the run.
        standing = saved_by_key(repo.load_saved_outcomes(now - timedelta(days=window_days)))
        outcomes, followup_candidates = label_outcomes(repo, settings, now=now, window_days=window_days, saved=standing)
        if backfill:
            followup_candidates = []  # history is for the record, never a message
        # A backfill also measures stored outcomes that no longer have a signal row to label from.
        older = older_outcomes(repo) if backfill else []
        starts = [outcome.signal_candle_time for outcome in outcomes] + [parse_ts(row["signal_candle_time"]) for row in older]
        yardsticks = (
            load_yardsticks(repo, settings, create_provider(settings.market_data_provider), min(starts)) if starts else None
        )
        off_scan = closes_off_the_scan(repo, settings.default_timeframe, outcomes, yardsticks) if yardsticks else {}
        saved = repo.save_signal_outcomes(outcome_records(outcomes, yardsticks, standing, off_scan))
        if older and yardsticks:
            relabelled = {(o.symbol, o.signal_candle_time, o.signal_type, o.signal_status) for o in outcomes}
            older = [
                row for row in older
                if (row["symbol"], parse_ts(row["signal_candle_time"]), row["signal_type"], row["signal_status"]) not in relabelled
            ]
            measured = repo.save_signal_outcomes(older_yardstick_records(older, yardsticks))
            LOGGER.info("Yardsticks added to %s older outcomes", measured)
        distributions = aggregate_outcomes(outcomes)
        followups_sent = send_followups(repo, settings, followup_candidates, outcomes)

        # The owner's recorded calls are measured on the same run (rows 287, 288).
        label_calls(getattr(repo, "client", None))
        # And whether each pretend buy's idea paid, beside its index fund (migration 134).
        label_pretend_buys(getattr(repo, "client", None))
        # And the day its stop or target was reached, up to the sale.
        label_levels(getattr(repo, "client", None))

        LOGGER.info(
            "Outcome job finished: labeled=%s saved=%s cohorts=%s followups_sent=%s",
            len(outcomes), saved, len(distributions), followups_sent,
        )
        repo.finish_run(
            run_id,
            status="success",
            signals_created=saved,
            alerts_sent=followups_sent,
            payload={
                "outcomes_labeled": len(outcomes),
                "cohorts": sorted(distributions.keys()),
                "followup_candidates": len(followup_candidates),
            },
        )
    except Exception as exc:
        # No traceback: this job reads accounts, the log is public and so is the run table.
        LOGGER.error("Outcome job failed: %s", describe_error(exc))
        repo.finish_run(run_id, status="failed", error_message=describe_error(exc))
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
