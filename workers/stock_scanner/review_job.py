"""Periodic review emitter: monthly / quarterly / yearly reviews with REAL portfolio
performance, measured from stored candles - the scheduler the review notification types
and renderers (v0.38.0) promised but never had. The Friday weekly report stays in
digest_job; this module owns the longer cadences and the shared performance math.

Scheduling is self-healing: a period becomes due on its LAST WEEKDAY (the nightly job
only runs Mon-Fri) and stays due for GRACE_DAYS after the period ends, so a skipped
Actions run delivers the review a night late instead of never. The server-side dedupe
key (`monthly_review:{user}:{period}`) makes every attempt after the first collapse,
so the grace window can never double-send.

Performance doctrine: every number is measured, never inferred. A position held at the
window open is measured from the first stored close at/after the window start; a position
BOUGHT during the window is measured from its actual cost base (quantity * avg price +
fee) - measuring it from the window open would credit or blame price action the user
never held. Positions with no stored candles are skipped and the skip is counted, not
hidden. No currency symbols: positions may be in mixed currencies, so the review speaks
in percentages and counts only.

Run via digest_job (nightly-maintenance.yml). Demo-safe: no Supabase / no dispatch
secret = clean no-op.
"""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable
from zoneinfo import ZoneInfo

from workers.stock_scanner.ended_listings import ended_on, ended_words
from workers.stock_scanner.config import Settings
from workers.stock_scanner.goal_standing import add_goal_standing
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.models import PortfolioPosition
from workers.stock_scanner.notification_dispatch import (
    dispatch_notification,
    log_dispatch_outcome,
    log_dispatch_skip,
    tally_outcomes,
)
from workers.stock_scanner.reader_day import reader_date, reader_zone
from workers.stock_scanner.send_queue import open_queue, queued_send
from workers.stock_scanner.splits import YahooSplits, adjust_positions_for_splits
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("stock_scanner.review_job")

# How many days after a period ends a missed review may still fire. Wide enough to
# survive a long weekend plus a couple of failed runs; the dedupe key prevents doubles.
GRACE_DAYS = 5

MOVERS_IN_REVIEW = 2  # best + toughest


@dataclass(frozen=True)
class ReviewTarget:
    """One review that is due tonight: which cadence, for which period."""

    notification_type: str  # monthly_review | quarterly_review | yearly_review
    period_key: str  # dedupe-stable: "2026-07" | "2026-q3" | "2026"
    period_label: str  # human: "July 2026" | "Q3 2026" | "2026"
    window_start: datetime  # UTC instant the measurement window opens


@dataclass(frozen=True)
class PortfolioPerformance:
    """Engine-measured portfolio return over a window, from stored candles."""

    performance_pct: float | None  # None: nothing could be measured for want of a cost
    positions_measured: int
    positions_skipped: int
    positions_from_entry: int  # measured from cost base (bought inside the window)
    movers: tuple[tuple[str, float], ...]  # (symbol, pct) sorted best -> worst
    positions_without_cost: int = 0
    positions_without_day: int = 0  # no buy day, and saved inside the window: held for part of it, nobody knows how much
    positions_split_unclear: int = 0  # the record does not say which side of a share split it is on
    positions_splits_unread: int = 0  # the split history could not be read this time
    ended: tuple[str, ...] = ()  # one sentence for each name that was bought, renamed or switched off


def _next_weekday(day: date) -> date:
    candidate = day + timedelta(days=1)
    while candidate.weekday() >= 5:
        candidate += timedelta(days=1)
    return candidate


def _quarter_of(day: date) -> int:
    return (day.month - 1) // 3 + 1


def _month_period(day: date) -> tuple[str, str, date]:
    return f"{day.year:04d}-{day.month:02d}", day.strftime("%B %Y"), day.replace(day=1)


def _quarter_period(day: date) -> tuple[str, str, date]:
    quarter = _quarter_of(day)
    start = date(day.year, (quarter - 1) * 3 + 1, 1)
    return f"{day.year:04d}-q{quarter}", f"Q{quarter} {day.year}", start


def _year_period(day: date) -> tuple[str, str, date]:
    return f"{day.year:04d}", str(day.year), date(day.year, 1, 1)


def _target_for_cadence(
    today: date,
    notification_type: str,
    period_of: Callable[[date], tuple[str, str, date]],
    same_period: Callable[[date, date], bool],
) -> ReviewTarget | None:
    """Due when today is the period's last weekday, or within GRACE_DAYS of its end."""

    def build(period_day: date) -> ReviewTarget:
        key, label, start = period_of(period_day)
        return ReviewTarget(
            notification_type=notification_type,
            period_key=key,
            period_label=label,
            window_start=datetime(start.year, start.month, start.day, tzinfo=timezone.utc),
        )

    # Last weekday of the current period: the next weekday falls in a different period.
    if not same_period(today, _next_weekday(today)):
        return build(today)

    # Grace: the previous period ended within GRACE_DAYS (dedupe suppresses doubles).
    _, _, current_start = period_of(today)
    previous_last_day = current_start - timedelta(days=1)
    if (today - previous_last_day).days <= GRACE_DAYS:
        return build(previous_last_day)
    return None


def review_targets(now: datetime, zone: ZoneInfo | None = None) -> list[ReviewTarget]:
    """Every review due at `now`, on the reader's own calendar (`zone`; UTC when none is given). Month/quarter/year ends stack by design - on
    Dec 31 all three fire, each measuring its own window."""
    today = now.astimezone(zone or timezone.utc).date()
    targets = [
        _target_for_cadence(
            today,
            "monthly_review",
            _month_period,
            lambda a, b: (a.year, a.month) == (b.year, b.month),
        ),
        _target_for_cadence(
            today,
            "quarterly_review",
            _quarter_period,
            lambda a, b: (a.year, _quarter_of(a)) == (b.year, _quarter_of(b)),
        ),
        _target_for_cadence(
            today,
            "yearly_review",
            _year_period,
            lambda a, b: a.year == b.year,
        ),
    ]
    return [target for target in targets if target is not None]


def _parse_purchase_date(value: str | None) -> date | None:
    if not value:
        return None
    try:
        return date.fromisoformat(value[:10])
    except ValueError:
        return None


def compute_portfolio_performance(
    positions: list[PortfolioPosition],
    start_close_by_symbol: dict[str, float | None],
    latest_close_by_symbol: dict[str, float | None],
    window_start: date,
) -> PortfolioPerformance | None:
    """Pure aggregation. Returns None when nothing is measurable (no positions, or no
    position has both a baseline and a current close)."""
    # Counted by name: a holding bought on several days is several lots, and one position to its reader.
    skipped: set[str] = set()
    from_entry: set[str] = set()
    without_cost: set[str] = set()
    without_day: set[str] = set()
    values: dict[str, list[float]] = {}

    for position in positions:
        latest = latest_close_by_symbol.get(position.symbol)
        if latest is None or latest <= 0 or position.quantity <= 0:
            skipped.add(position.symbol)
            continue

        cost_base = position.cost_base
        purchase = _parse_purchase_date(position.purchase_date)
        # With no buy day, the day it was saved is the latest it can have been bought. Saved before the window, it
        # was held all through it. Saved inside it, nothing says how much of the window it was held for.
        saved = _parse_purchase_date(position.created_at)
        if purchase is None and saved is not None and saved >= window_start:
            without_day.add(position.symbol)
            continue
        bought_in_window = purchase is not None and purchase >= window_start

        if bought_in_window:
            start_value = cost_base
        else:
            start_close = start_close_by_symbol.get(position.symbol)
            if start_close is not None and start_close > 0:
                start_value = position.quantity * start_close
            else:
                # No candle covers the window open (e.g. symbol added recently) - fall
                # back to cost base, which measures honestly from the user's entry.
                start_value = cost_base
                bought_in_window = True

        if start_value is None:
            # Only the cost could say where this one started.
            without_cost.add(position.symbol)
            continue
        if start_value <= 0:
            skipped.add(position.symbol)
            continue

        end_value = position.quantity * latest
        held = values.setdefault(position.symbol, [0.0, 0.0])
        held[0] += start_value
        held[1] += end_value
        if bought_in_window:
            from_entry.add(position.symbol)

    total_start = sum(start for start, _ in values.values())
    total_end = sum(end for _, end in values.values())
    if not values or total_start <= 0:
        return PortfolioPerformance(None, 0, len(skipped), 0, (), len(without_cost), len(without_day)) if without_cost or without_day else None

    per_position = sorted(((symbol, (end - start) / start * 100) for symbol, (start, end) in values.items()), key=lambda item: item[1], reverse=True)
    return PortfolioPerformance(
        performance_pct=((total_end - total_start) / total_start) * 100,
        positions_measured=len(values),
        positions_skipped=len(skipped),
        positions_from_entry=len(from_entry),
        movers=tuple(per_position),
        positions_without_cost=len(without_cost),
        positions_without_day=len(without_day),
    )


def portfolio_performance_for_user(
    repo: SupabaseRepository,
    settings: Settings,
    user_id: str,
    window_start: datetime,
    history: YahooSplits | None = None,
) -> PortfolioPerformance | None:
    """Load the user's active positions and the two closes each needs, then aggregate. Closes are restated
    for a split and a saved lot is not, so with `history` lots are counted in today's shares first."""
    positions = repo.load_portfolio_positions(user_id)
    if not positions:
        return None
    start_closes: dict[str, float | None] = {}
    latest_closes: dict[str, float | None] = {}
    # A name that ended is measured to its last real price before that day, and says so. It never takes a later
    # price (the letters may be another security's) or a split read under them.
    stopped: list[PortfolioPosition] = []
    last_days: dict[str, str] = {}  # the last real day of each ended name that has something to measure
    for symbol in sorted({position.symbol for position in positions}):
        ended_day = ended_on(symbol)
        if ended_day is None:
            continue
        end = datetime(ended_day.year, ended_day.month, ended_day.day, tzinfo=timezone.utc)
        last = repo.last_close_between(symbol, settings.default_timeframe, window_start, end) if end > window_start else None
        lots = [p for p in positions if p.symbol == symbol and not (p.purchase_date and p.purchase_date[:10] >= ended_day.isoformat())]
        if last and lots:
            start_closes[symbol] = repo.first_close_at_or_after(symbol, settings.default_timeframe, window_start)
            latest_closes[symbol] = last[1]
            stopped += lots
            last_days[symbol] = f"{last[0].day} {last[0]:%b %Y}"
    ended_symbols = sorted({position.symbol for position in positions if ended_on(position.symbol)})
    positions = [position for position in positions if ended_on(position.symbol) is None]
    for symbol in {position.symbol for position in positions}:
        start_closes[symbol] = repo.first_close_at_or_after(symbol, settings.default_timeframe, window_start)
        latest_closes[symbol] = repo.latest_close(symbol, settings.default_timeframe)
    unclear = unread = 0
    if history:
        counted = adjust_positions_for_splits(positions, latest_closes, history)
        unclear = len({position.symbol for position in positions} - {position.symbol for position in counted})
        unread = len({position.symbol for position in counted if position.splits_unread})
        positions = [position for position in counted if not position.splits_unread]
    performance = compute_portfolio_performance([*positions, *stopped], start_closes, latest_closes, window_start.date())
    # Said only once the sum is done: a lot with no buy day or no cost is left out there, and must not read as counted.
    measured = {symbol for symbol, _ in performance.movers} if performance else set()
    ended: list[str] = []
    for symbol in ended_symbols:
        why = ended_words(symbol)
        why = why[0].lower() + why[1:]
        if symbol in measured:
            ended.append(f"{symbol} counted to {last_days[symbol]} - {why}")
        elif performance and symbol in last_days:
            ended.append(f"{symbol}: {why}")  # why it was left out is already said above
        else:
            ended.append(f"{symbol} left out - {why}")
    if not unclear and not unread and not ended:
        return performance
    return replace(
        performance or PortfolioPerformance(None, 0, 0, 0, ()), positions_split_unclear=unclear, positions_splits_unread=unread, ended=tuple(ended)
    )


def without_cost_words(count: int) -> str:
    return f"{count} position{'s' if count != 1 else ''} left out - no cost saved"


def without_day_words(count: int) -> str:
    return f"{count} position{'s' if count != 1 else ''} left out - no buy day saved"


def left_out_words(performance: PortfolioPerformance) -> str:
    """What the return does not cover, as one clause for each reason."""
    unclear = performance.positions_split_unclear
    unread = performance.positions_splits_unread
    return ", ".join(
        words
        for words in (
            without_cost_words(performance.positions_without_cost) if performance.positions_without_cost else "",
            without_day_words(performance.positions_without_day) if performance.positions_without_day else "",
            f"{unclear} position{'s' if unclear != 1 else ''} left out - share count unclear after a split" if unclear else "",
            f"{unread} position{'s' if unread != 1 else ''} left out - share split history could not be read" if unread else "",
            *performance.ended,
        )
        if words
    )


def format_pct(value: float) -> str:
    """Signed one-decimal percent, e.g. +8.2% / -3.1%. Shared with the weekly digest."""
    sign = "+" if value > 0 else ""
    return f"{sign}{value:.1f}%"


def benchmark_line(
    repo: SupabaseRepository,
    window_start: datetime,
    portfolio_pct: float,
) -> str | None:
    """'You vs the S&P 500' from stored market-context snapshots - the index close at
    the window open vs the latest. None until snapshot history covers the window (the
    capture bug fixed in this release means history starts accruing now); the line is
    then omitted, never estimated."""
    start_value = repo.load_snapshot_value_at_or_after("sp500_price", window_start)
    latest_value = repo.load_latest_snapshot_value("sp500_price")
    if not start_value or not latest_value or start_value <= 0:
        return None
    index_pct = ((latest_value - start_value) / start_value) * 100
    delta = portfolio_pct - index_pct
    verdict = "ahead of" if delta > 0 else "behind" if delta < 0 else "level with"
    return (
        f"S&P 500 over the same window: {format_pct(index_pct)}. "
        f"You are {format_pct(abs(delta)) if delta != 0 else '0.0%'} {verdict} the index."
    )


def _mover(mover: tuple[str, float]) -> dict[str, Any]:
    return {"symbol": mover[0], "pct": round(mover[1], 2)}


def compose_review(
    target: ReviewTarget,
    performance: PortfolioPerformance | None,
) -> tuple[str, str, dict[str, Any]]:
    """Pure composer: (title, body, payload). Percentages and counts only - positions may
    be in mixed currencies, so a currency symbol here would be an invented number."""
    cadence_word = {
        "monthly_review": "month",
        "quarterly_review": "quarter",
        "yearly_review": "year",
    }.get(target.notification_type, "period")

    lines: list[str] = []
    payload: dict[str, Any] = {"period": target.period_key, "period_label": target.period_label}

    if performance is None:
        lines.append(
            f"No portfolio positions were measurable this {cadence_word}. "
            "Add your holdings in Lyra to see your return here."
        )
        title = f"{target.period_label} review: no positions tracked"
    elif performance.performance_pct is None:
        lines.append(f"No return to show this {cadence_word}: {left_out_words(performance)}.")
        if performance.positions_skipped:
            lines.append(
                f"{performance.positions_skipped} position"
                f"{'s' if performance.positions_skipped != 1 else ''} skipped - no stored price data."
            )
        title = f"{target.period_label} review: no return to show"
        payload.update({"positions_measured": 0, "positions_without_cost": performance.positions_without_cost})
    else:
        lines.append(
            f"Portfolio return: {format_pct(performance.performance_pct)} across "
            f"{performance.positions_measured} measured position"
            f"{'s' if performance.positions_measured != 1 else ''}."
        )
        if performance.movers:
            best_symbol, best_pct = performance.movers[0]
            mover_bits = [f"Best: {best_symbol} {format_pct(best_pct)}."]
            if len(performance.movers) > 1:
                worst_symbol, worst_pct = performance.movers[-1]
                mover_bits.append(f"Toughest: {worst_symbol} {format_pct(worst_pct)}.")
            lines.append(" ".join(mover_bits))
        if performance.positions_from_entry:
            lines.append(
                f"{performance.positions_from_entry} position"
                f"{'s' if performance.positions_from_entry != 1 else ''} measured from entry "
                f"(bought during the {cadence_word})."
            )
        if performance.positions_skipped:
            lines.append(
                f"{performance.positions_skipped} position"
                f"{'s' if performance.positions_skipped != 1 else ''} skipped - no stored price data."
            )
        if left_out := left_out_words(performance):
            lines.append(f"{left_out}.")
        title = f"{target.period_label} review: portfolio {format_pct(performance.performance_pct)}"
        payload.update(
            {
                "performance_pct": performance.performance_pct,
                "positions_measured": performance.positions_measured,
                "positions_skipped": performance.positions_skipped,
                "positions_from_entry": performance.positions_from_entry,
                "movers": [
                    {"symbol": symbol, "pct": round(pct, 2)}
                    for symbol, pct in performance.movers[:MOVERS_IN_REVIEW]
                ],
                # The two names the sentence above calls best and toughest, for the short message.
                "best": _mover(performance.movers[0]) if performance.movers else None,
                "worst": _mover(performance.movers[-1]) if len(performance.movers) > 1 else None,
                "left_out": left_out_words(performance),
            }
        )
    lines.append("Research, not advice.")
    return title, "\n".join(lines), payload


def _reviews_enabled(prefs: dict[str, Any]) -> bool:
    """Worker-side mirror of the router's periodic-reports gate (prefs.weeklyDigest,
    column weekly_digest_enabled). Defaults open; the JS router is the true gate."""
    value = prefs.get("weekly_digest_enabled")
    return True if value is None else bool(value)


def send_periodic_reviews(
    repo: SupabaseRepository,
    settings: Settings,
    now: datetime | None = None,
    split_history: YahooSplits | None = None,
) -> int:
    """Dispatch every due review to every opted-in user. Returns fresh (non-deduped) sends."""
    if now is None:
        now = datetime.now(timezone.utc)
    if not settings.notification_dispatch_enabled:
        LOGGER.info("Notification dispatch unconfigured - review job is a no-op")
        return 0

    user_ids = repo.load_active_user_ids()
    if not user_ids and settings.default_user_id:
        user_ids = [settings.default_user_id]
    if not user_ids:
        LOGGER.info("No target users for periodic reviews")
        return 0

    # The exactly-once queue, when ENABLE_SEND_QUEUE is on and migration 077 is applied; otherwise None.
    client = getattr(repo, "client", None)
    queue = open_queue(client) if client else None
    sent = 0
    unreadable = 0
    # One line per reader (and per review sent), and a tally at the end: "reviews=0" alone never said why (row 607).
    outcomes: Counter[str] = Counter()

    def note(job: str, outcome: str) -> None:
        outcomes[f"{job} {outcome}"] += 1

    for user_id in user_ids:
        try:
            prefs = repo.load_user_alert_preferences(user_id)
        except Exception as exc:  # noqa: BLE001 - unknown preferences means send nothing
            unreadable += 1
            LOGGER.error("An account's alert preferences could not be read: %s", type(exc).__name__)
            note("review", log_dispatch_skip(LOGGER, "review", user_id, "prefs_unreadable"))
            if unreadable == len(user_ids):
                raise
            continue
        if not _reviews_enabled(prefs):
            note("review", log_dispatch_skip(LOGGER, "review", user_id, "reviews_off"))
            continue
        # Due on THIS reader's calendar: a Sydney reader on 1 January is past the December month-end already.
        targets = review_targets(now, reader_zone(user_id))
        if not targets:
            # Most nights: no week, month, quarter or year ended on this reader's calendar.
            note("review", log_dispatch_skip(LOGGER, "review", user_id, "none_due"))
        for target in targets:
            performance = portfolio_performance_for_user(repo, settings, user_id, target.window_start, split_history)
            title, body, payload = compose_review(target, performance)
            if performance is not None and performance.performance_pct is not None:
                versus = benchmark_line(repo, target.window_start, performance.performance_pct)
                if versus is not None:
                    # Land before the closing research suffix, like the weekly fold.
                    lines = body.split("\n")
                    lines.insert(max(len(lines) - 1, 0), versus)
                    body = "\n".join(lines)
            if target.notification_type == "monthly_review":
                body = add_goal_standing(repo, settings.default_timeframe, user_id, body, now, split_history)
            dedupe_key = f"{target.notification_type}:{user_id}:{target.period_key}"
            result = queued_send(queue, user_id, f"{target.notification_type}:{target.period_key}", "evening", reader_date(now, user_id), now, lambda: dispatch_notification(
                settings,
                user_id=user_id,
                symbol="PORTFOLIO",
                alert_type=target.notification_type,
                title=title,
                body=body,
                reason=f"Scheduled {target.period_label} review",
                payload={**payload, "dedupe_key": dedupe_key},
                relevance_score=100,
                notification_type=target.notification_type,
                url="/portfolio",
                performance_pct=performance.performance_pct if performance else None,
            ))
            if result is None:
                # Another run holds or has sent this slot.
                note(target.notification_type, log_dispatch_skip(LOGGER, target.notification_type, user_id, "slot_taken", period=target.period_key))
                continue
            note(target.notification_type, log_dispatch_outcome(LOGGER, target.notification_type, user_id, result, period=target.period_key))
            repo.save_alert(
                signal_id=None,
                # Market-wide like the digest: stock_alerts.symbol is a ticker FK, so NULL.
                symbol=None,
                alert_type=target.notification_type,
                channel="multi_channel",
                message=title,
                sent_status=result.log_status,
                error_message=result.error_message,
                payload={"deduped": result.deduped, **payload},
                user_id=user_id,
            )
            if result.reached_someone:
                sent += 1
                LOGGER.info(
                    "Review sent: type=%s period=%s", target.notification_type, target.period_key
                )
    LOGGER.info("Review readers: %s", tally_outcomes(outcomes))
    return sent
