"""Nightly outcome-labeling job: fills `signal_outcomes` with forward returns for every
setup the scanner published, then sends the coaching follow-up ("your NVDA setup from
Jul 9 is +8.2% after 5 days; cohort median +3.2%") once a signal's 5-day horizon resolves.

Everything here is deterministic and engine-owned: returns come from the SAME stored
candles the score used (`stock_candles`), horizons/medians from `outcome_engine`. Signals
inside the window are re-labeled every night (upsert) so horizons fill in as bars accrue;
once all horizons resolve the numbers stop changing forever.

Run: python -m workers.stock_scanner.outcome_job (scheduled by nightly-maintenance.yml).
Backfill: OUTCOME_LOOKBACK_DAYS=365 (outcome-backfill.yml, run by hand) labels older setups and
sends no follow-ups.
Demo-safe: no Supabase configured = clean no-op.
"""

from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone
from typing import Any

from workers.stock_scanner.call_outcomes import label_calls
from workers.stock_scanner.config import Settings, load_settings
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.market_data import MarketDataProvider, create_provider
from workers.stock_scanner.notification_dispatch import dispatch_notification
from workers.stock_scanner.outcome_baseline import INDEX_SYMBOL, CloseSeries, Yardsticks, is_us_name
from workers.stock_scanner.outcome_engine import (
    WIN_THRESHOLD_PCT,
    OutcomeDistribution,
    OutcomeResult,
    aggregate_outcomes,
    compute_outcome,
)
from workers.stock_scanner.paper_idea_levels import label_levels
from workers.stock_scanner.paper_idea_outcomes import label_pretend_buys
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("stock_scanner.outcome_job")

# Longer than the 120-day signal cut-off of scripts/prune-old-rows.sql: every setup is therefore labelled
# several times before it can be pruned, and a night or two the job missed can never leave an old setup
# unmeasured (which makes the prune refuse to run at all). Re-labelling is an upsert, so the longer window
# only costs rows read, not rows written.
LOOKBACK_DAYS = 125
LABELED_STATUSES: tuple[str, ...] = ("strong_setup", "watchlist_setup")
# Hourly-bar horizons, matching outcome_engine defaults (7 bars ~ 1 US trading day).
HORIZONS_BARS = {"1d": 7, "5d": 35, "20d": 140, "60d": 420}
MIN_BARS_TO_LABEL = HORIZONS_BARS["1d"]
FOLLOWUP_MIN_BARS = HORIZONS_BARS["5d"]
# Only follow up on recent signals so a first-ever backfill can't spam months of history.
FOLLOWUP_MAX_AGE_DAYS = 14
# A busy fortnight holds hundreds of resolved setups: send the strongest few, one per symbol.
MAX_FOLLOWUPS_PER_RUN = 3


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


def label_outcomes(
    repo: SupabaseRepository,
    settings: Settings,
    now: datetime | None = None,
    window_days: int = LOOKBACK_DAYS,
) -> tuple[list[OutcomeResult], list[dict[str, Any]]]:
    """Compute forward returns for every labelable setup in the window.

    Returns (outcomes, followup_candidates) where followup_candidates carry the raw
    signal rows whose 5d horizon has resolved recently enough to message about.
    """
    if now is None:
        now = datetime.now(timezone.utc)
    since = now - timedelta(days=window_days)
    timeframe = settings.default_timeframe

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
        outcomes.append(outcome)

        if len(candles_after) >= FOLLOWUP_MIN_BARS and candle_time >= followup_age_floor:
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

    index: CloseSeries | None = None
    try:
        candles = provider.fetch_ohlcv(INDEX_SYMBOL, timeframe, (now - start).days + 5)
        if candles:
            index = CloseSeries.build((candle.candle_time, candle.close) for candle in candles)
    except Exception as exc:  # noqa: BLE001 - see the docstring
        LOGGER.warning("Index yardstick skipped: %s", describe_error(exc))
    if index is None:
        LOGGER.warning("No %s prices this run: the index columns are left as they are", INDEX_SYMBOL)
    return Yardsticks(scanned, index, HORIZONS_BARS)


def outcome_records(outcomes: list[OutcomeResult], yardsticks: Yardsticks | None) -> list[dict[str, Any]]:
    """The rows to store: each outcome, with its yardsticks where there are any."""
    return [
        {**outcome.to_record(), **(yardsticks.fields(outcome.symbol, outcome.signal_candle_time) if yardsticks else {})}
        for outcome in outcomes
    ]


def older_outcomes(repo: SupabaseRepository) -> list[dict[str, Any]]:
    """Stored outcomes with no yardstick; none when they cannot be read, as before migration 124 is applied."""
    try:
        return repo.load_outcomes_without_yardsticks()
    except Exception as exc:  # noqa: BLE001 - the backfill's labels come first
        LOGGER.warning("Older outcomes get no yardsticks this run: %s", describe_error(exc))
        return []


def older_yardstick_records(rows: list[dict[str, Any]], yardsticks: Yardsticks) -> list[dict[str, Any]]:
    """Yardsticks for stored outcomes whose signal row is pruned, so they can no longer be labelled again.

    Only the key, the score the table requires and the yardsticks: the stored returns are not touched.
    """
    return [{**row, **yardsticks.fields(str(row["symbol"]), parse_ts(row["signal_candle_time"]))} for row in rows]


def _format_pct(value: float | None) -> str:
    return "n/a" if value is None else f"{value:+.1f}%"


def build_followup_body(
    outcome: OutcomeResult,
    distribution: OutcomeDistribution | None,
) -> str:
    """Engine-owned follow-up copy: realised returns plus the cohort baseline.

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
    if distribution and distribution.sample_size >= 5:
        parts.append(
            f"Cohort baseline for {status_label} (n={distribution.sample_size}):"
            f" median 5d {_format_pct(distribution.return_5d_median)},"
            f" win rate {distribution.return_5d_win_rate:.0f}%."
        )
    return " ".join(parts) + "\nResearch, not advice."


def cohort_figures(distribution: OutcomeDistribution | None) -> dict[str, Any]:
    """How similar setups went, as figures for the short message. Empty under five of them, as the sentence is."""
    if not distribution or distribution.sample_size < 5:
        return {}
    return {
        "cohort_sample_size": distribution.sample_size,
        "cohort_win_rate": distribution.return_5d_win_rate,
        "cohort_win_threshold_pct": WIN_THRESHOLD_PCT,
    }


def send_followups(
    repo: SupabaseRepository,
    settings: Settings,
    followup_candidates: list[dict[str, Any]],
    distributions: dict[str, OutcomeDistribution],
) -> int:
    """Dispatch one signal_followup per resolved setup, deduped via stock_alerts."""
    user_id = settings.default_user_id or None
    if not user_id or not settings.notification_dispatch_enabled:
        return 0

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

        distribution = distributions.get(f"{outcome.signal_type}|{outcome.signal_status}")
        body = build_followup_body(outcome, distribution)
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
                **cohort_figures(distribution),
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

        outcomes, followup_candidates = label_outcomes(repo, settings, window_days=window_days)
        if backfill:
            followup_candidates = []  # history is for the record, never a message
        # A backfill also measures stored outcomes that no longer have a signal row to label from.
        older = older_outcomes(repo) if backfill else []
        starts = [outcome.signal_candle_time for outcome in outcomes] + [parse_ts(row["signal_candle_time"]) for row in older]
        yardsticks = (
            load_yardsticks(repo, settings, create_provider(settings.market_data_provider), min(starts)) if starts else None
        )
        saved = repo.save_signal_outcomes(outcome_records(outcomes, yardsticks))
        if older and yardsticks:
            relabelled = {(o.symbol, o.signal_candle_time, o.signal_type, o.signal_status) for o in outcomes}
            older = [
                row for row in older
                if (row["symbol"], parse_ts(row["signal_candle_time"]), row["signal_type"], row["signal_status"]) not in relabelled
            ]
            measured = repo.save_signal_outcomes(older_yardstick_records(older, yardsticks))
            LOGGER.info("Yardsticks added to %s older outcomes", measured)
        distributions = aggregate_outcomes(outcomes)
        followups_sent = send_followups(repo, settings, followup_candidates, distributions)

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
