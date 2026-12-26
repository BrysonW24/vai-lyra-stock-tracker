"""Daily digest + weekly report emitter: the loop-closer the notification types,
router rules, and default-ON preferences have promised since migration 024.

Composes an end-of-session summary from data the deterministic engine already
persisted (latest signals, alerts sent, labeled outcomes) and dispatches it through
the JS notification router as `daily_digest` (and `weekly_report` on Fridays UTC).
No number in the digest is invented here - everything is read back from the tables
the scanner and outcome job wrote.

Run: python -m workers.stock_scanner.digest_job (scheduled by nightly-maintenance.yml).
Demo-safe: no Supabase / no dispatch secret = clean no-op.
"""

from __future__ import annotations

from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any

from workers.stock_scanner.candle_persistence import exchange_zone
from workers.stock_scanner.cgt_radar import send_cgt_notices
from workers.stock_scanner.reader_day import reader_date
from workers.stock_scanner.config import Settings, load_settings
from workers.stock_scanner.day_move import day_move, read_to_the_close
from workers.stock_scanner.event_radar import send_event_notices
from workers.stock_scanner.goal_standing import add_goal_standing
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.macro_calendar import seed_macro_calendar, send_macro_companions
from workers.stock_scanner.morning_guide import long_day
from workers.stock_scanner.notification_dispatch import (
    dispatch_notification,
    log_dispatch_outcome,
    log_dispatch_skip,
    tally_outcomes,
)
from workers.stock_scanner.reader_guide import guide_replaces_digest
from workers.stock_scanner.send_queue import open_queue, queued_send
from workers.stock_scanner.review_job import (
    PortfolioPerformance,
    format_pct,
    left_out_words,
    portfolio_performance_for_user,
    send_periodic_reviews,
)
from workers.stock_scanner.score_label import SCORE_UNTESTED
from workers.stock_scanner.same_company import saved_names
from workers.stock_scanner.small_names import has_small, is_small, may_be_named, own_symbols
from workers.stock_scanner.splits import YahooSplits, adjust_watchlist_for_splits
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("stock_scanner.digest_job")

TOP_SETUPS_IN_DIGEST = 3
# Far enough back to hold the close before a long weekend; a handful of rows per name.
DAY_MOVE_LOOKBACK_DAYS = 7


def _count(number: int, noun: str) -> str:
    """"1 alert", "3 alerts": the noun agrees with its number."""
    return f"{number} {noun}" if number == 1 else f"{number} {noun}s"


def digest_title(strong_count: int, watch_count: int, window_label: str) -> str:
    """The digest's title as a sentence, like the other messages' titles: "2 strong setups and 1 to watch today".
    The message's own label already says it is the digest, so the title does not say it again."""
    if strong_count and watch_count:
        return f"{_count(strong_count, 'strong setup')} and {watch_count} to watch {window_label}"
    if strong_count:
        return f"{_count(strong_count, 'strong setup')} {window_label}"
    if watch_count:
        return f"{_count(watch_count, 'setup')} to watch {window_label}"
    return f"No active setups {window_label}"


def session_read(signals: list[dict[str, Any]]) -> tuple[str | None, bool]:
    """The exchange day a digest is about, as an ISO date, and whether it was read to its close. The day is
    the one most of its names were last read on, each on its own exchange (a US close is the day before in
    Sydney); it closed when most of those names have the session's last bar. (None, False) with nothing to go by."""
    days: Counter[Any] = Counter()
    closed: Counter[Any] = Counter()
    for row in signals:
        try:
            stamp = datetime.fromisoformat(str(row.get("candle_time")).replace("Z", "+00:00"))
        except ValueError:
            continue
        if stamp.tzinfo is None:
            stamp = stamp.replace(tzinfo=timezone.utc)
        zone = exchange_zone(str(row.get("symbol") or ""))
        day = stamp.astimezone(zone).date()
        days[day] += 1
        closed[day] += read_to_the_close(stamp, zone)
    if not days:
        return None, False
    most = max(days.values())
    day = max(day for day, count in days.items() if count == most)
    return day.isoformat(), closed[day] * 2 > days[day]


def strongest(latest_signals: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The strong setups a short digest names, best score first."""
    strong = [row for row in latest_signals if str(row.get("signal_status")) == "strong_setup"]
    strong.sort(key=lambda row: float(row.get("signal_score") or 0), reverse=True)
    return strong[:TOP_SETUPS_IN_DIGEST]


def day_moves(repo: Any, timeframe: str, rows: list[dict[str, Any]], now: datetime) -> dict[str, tuple[float, Any]]:
    """Each named setup's move on its latest exchange day, from the stored closes. A name whose closes
    cannot be read is left out, and is then shown without a figure: one name must not cost the digest."""
    moves: dict[str, tuple[float, Any]] = {}
    for row in rows:
        symbol = str(row.get("symbol") or "")
        try:
            found = day_move(repo.load_closes_from(symbol, timeframe, now - timedelta(days=DAY_MOVE_LOOKBACK_DAYS)), exchange_zone(symbol))
        except Exception as exc:  # noqa: BLE001 - counted in the log; the name is still listed
            LOGGER.error("A setup's day move could not be read: %s", type(exc).__name__)
            continue
        if found:
            moves[symbol] = found
    return moves


def compose_digest(
    latest_signals: list[dict[str, Any]],
    alerts: list[dict[str, Any]],
    window_label: str,
    moves: dict[str, tuple[float, Any]] | None = None,
    whole_window: bool = False,
) -> tuple[str, str, dict[str, Any]]:
    """Pure composer: (title, body, payload) from engine-persisted rows.

    latest_signals: one most-recent signal row per symbol (symbol, signal_status,
    signal_score, signal_score_delta). alerts: stock_alerts rows in the window.
    `whole_window` counts a name at the best it read at any time in the window (the weekly report):
    strong on Tuesday and quiet by Friday is one of the week's strong setups. Without it a name counts
    as it stands now. The names listed are always the ones that are setups now.
    """
    setups = [
        row
        for row in latest_signals
        if str(row.get("signal_status")) in {"strong_setup", "watchlist_setup"}
    ]
    setups.sort(key=lambda row: float(row.get("signal_score") or 0), reverse=True)
    top = setups[:TOP_SETUPS_IN_DIGEST]

    sent_alerts = [a for a in alerts if str(a.get("sent_status")) == "sent"]
    counted = [set((row.get("statuses") if whole_window else None) or [row.get("signal_status")]) for row in latest_signals]
    strong_count = sum(1 for statuses in counted if "strong_setup" in statuses)
    watch_count = sum(1 for statuses in counted if "watchlist_setup" in statuses and "strong_setup" not in statuses)

    lines: list[str] = []
    lines.append(
        f"Scanner {window_label}: {_count(len(latest_signals), 'symbol')} scored, "
        f"{_count(strong_count, 'strong setup')}, {_count(watch_count, 'watchlist setup')}, "
        f"{_count(len(sent_alerts), 'alert')} sent."
    )
    if top:
        top_bits = []
        for row in top:
            score = float(row.get("signal_score") or 0)
            delta = row.get("signal_score_delta")
            delta_text = f" ({float(delta):+.0f})" if delta is not None else ""
            top_bits.append(f"{row.get('symbol')} {score:.0f}/100{delta_text}")
        lines.append("Top setups: " + ", ".join(top_bits) + ".")
        lines.append(SCORE_UNTESTED)
    else:
        lines.append("No active setups right now - the scan found nothing in the reset band.")
    lines.append("Research, not advice.")

    title = digest_title(strong_count, watch_count, window_label)
    day, day_closed = session_read(latest_signals)
    payload = {
        "symbols_scored": len(latest_signals),
        "strong_setups": strong_count,
        "watchlist_setups": watch_count,
        "alerts_sent": len(sent_alerts),
        "session_date": day,
        "session_closed": day_closed,
        "top_setups": [
            {"symbol": row.get("symbol"), "signal_score": row.get("signal_score")} for row in top
        ],
        # The names the short message lists: strong setups only, each with its own day's move when known.
        "strong_names": [
            {
                "symbol": row.get("symbol"),
                **(
                    {"day_change_pct": round(moves[str(row.get("symbol"))][0], 2), "day": moves[str(row.get("symbol"))][1].isoformat()}
                    if moves and str(row.get("symbol")) in moves
                    else {}
                ),
            }
            for row in strongest(latest_signals)
        ],
    }
    return title, "\n".join(lines), payload


def quiet_levels_line(levels: int, alerts: list[dict[str, Any]], unscanned: int = 0) -> str | None:
    """What to say about the reader's levels. `levels` counts those on scanned names, the only ones
    checked; `unscanned` counts the rest, so none of them is reported as not crossed."""
    parts: list[str] = []
    if levels > 0 and not any(str(row.get("alert_type", "")).startswith("reader_level_") for row in alerts):
        parts.append("The level you set was not crossed today." if levels == 1 else f"None of the {levels} levels you set was crossed today.")
        if unscanned:
            parts[0] = parts[0].replace("you set", "you set on names Lyra scans")
    if unscanned:
        count = "1 level you set is" if unscanned == 1 else f"{unscanned} levels you set are"
        parts.append(f"{count} saved but not yet checked: Lyra only checks names it scans.")
    return " ".join(parts) or None


def _digest_enabled(prefs: dict[str, Any], key: str) -> bool:
    value = prefs.get(key)
    return True if value is None else bool(value)


def with_weekly_performance(
    title: str,
    body: str,
    payload: dict[str, Any],
    performance: PortfolioPerformance,
) -> tuple[str, str, dict[str, Any]]:
    """Fold the engine-measured weekly portfolio return into a composed weekly report.
    The line lands before the closing 'Research, not advice.' suffix; the pct also goes
    into the payload so the stored event carries the measured number."""
    left_out = left_out_words(performance)
    if performance.performance_pct is None:
        line = f"Portfolio this week: no return to show, {left_out}."
    else:
        line = (
            f"Portfolio this week: {format_pct(performance.performance_pct)} across "
            f"{performance.positions_measured} measured position"
            f"{'s' if performance.positions_measured != 1 else ''}."
            + (f" {left_out}." if left_out else "")
        )
    lines = body.split("\n")
    lines.insert(max(len(lines) - 1, 0), line)
    # The figures the short message is drawn from: how many were measured and what the return leaves out.
    payload = {
        **payload,
        "positions_measured": performance.positions_measured,
        "positions_skipped": performance.positions_skipped,
        "left_out": left_out,
    }
    if performance.performance_pct is not None:
        payload = {**payload, "performance_pct": performance.performance_pct}
    return title, "\n".join(lines), payload


def aud_terms_line(
    repo: SupabaseRepository,
    window_start: datetime,
    usd_pct: float,
) -> str | None:
    """The week's return in the user's own currency: combine the measured USD return with
    the stored AUD/USD move ((1+usd)*(1+fx_gain)-1, where a falling AUD lifts the AUD
    value of USD holdings). 'About' wording is deliberate - positions are marked at
    stored closes, not an executable FX rate. None until snapshot history covers the
    window; the line is then omitted, never guessed."""
    start_rate = repo.load_snapshot_value_at_or_after("audusd_price", window_start)
    latest_rate = repo.load_latest_snapshot_value("audusd_price")
    if not start_rate or not latest_rate or start_rate <= 0:
        return None
    fx_move_pct = ((latest_rate - start_rate) / start_rate) * 100
    aud_pct = ((1 + usd_pct / 100) * (1 + (-fx_move_pct) / 100) - 1) * 100
    direction = "fell" if fx_move_pct < 0 else "rose"
    return (
        f"In AUD terms: about {format_pct(aud_pct)} "
        f"(AUD {direction} {abs(fx_move_pct):.1f}% against the USD this week)."
    )


def send_digests(
    repo: SupabaseRepository,
    settings: Settings,
    now: datetime | None = None,
    split_history: Any = None,
) -> int:
    """Dispatch the daily digest (and Friday weekly report) to every opted-in user."""
    if now is None:
        now = datetime.now(timezone.utc)
    if not settings.notification_dispatch_enabled:
        LOGGER.info("Notification dispatch unconfigured - digest job is a no-op")
        return 0

    user_ids = repo.load_active_user_ids()
    if not user_ids and settings.default_user_id:
        user_ids = [settings.default_user_id]
    if not user_ids:
        LOGGER.info("No target users for digest")
        return 0

    split_history = split_history or YahooSplits(saved_names(getattr(repo, "client", None)))
    # One run a week-night, so the Friday session's weekly report is decided on the run's weekday; every date a
    # reader sees or a dedupe key carries is the READER's calendar day (row 529), set per account below.
    is_friday = now.weekday() == 4
    sent = 0

    daily_since = now - timedelta(hours=24)
    daily_signals = repo.load_latest_signals_snapshot(settings.default_timeframe, daily_since)
    # Read once for the run: the same few names for every reader.
    # A small company is named only to a reader who holds or watches it, so its move is read as well.
    small_strong = [row for row in daily_signals if is_small(str(row.get("symbol") or "")) and str(row.get("signal_status")) == "strong_setup"]
    daily_moves = day_moves(repo, settings.default_timeframe, [*strongest(may_be_named(daily_signals)), *small_strong], now)

    weekly_signals: list[dict[str, Any]] = []
    if is_friday:
        weekly_since = now - timedelta(days=7)
        weekly_signals = repo.load_latest_signals_snapshot(settings.default_timeframe, weekly_since)

    # The exactly-once queue, when ENABLE_SEND_QUEUE is on and migration 077 is applied; otherwise None.
    client = getattr(repo, "client", None)
    queue = open_queue(client) if client else None
    unreadable = 0
    # One line per reader per message, and a tally at the end: "digests=0" alone never said why (row 607).
    outcomes: Counter[str] = Counter()

    def note(job: str, outcome: str) -> None:
        outcomes[f"{job} {outcome}"] += 1

    for user_id in user_ids:
        try:
            prefs = repo.load_user_alert_preferences(user_id)
        except Exception as exc:  # noqa: BLE001 - unknown preferences means send nothing
            unreadable += 1
            LOGGER.error("An account's alert preferences could not be read: %s", type(exc).__name__)
            note("digest", log_dispatch_skip(LOGGER, "digest", user_id, "prefs_unreadable"))
            if unreadable == len(user_ids):
                raise
            continue
        today = reader_date(now, user_id)
        day = today.isoformat()
        jobs: list[tuple[str, str, list[dict[str, Any]], datetime]] = []
        # With reader guides on, a holder's morning message is their guide: one, not two.
        guided = guide_replaces_digest(getattr(repo, "client", None), user_id)
        weekly = is_friday and _digest_enabled(prefs, "weekly_digest_enabled")
        if not _digest_enabled(prefs, "digest_enabled"):
            note("daily_digest", log_dispatch_skip(LOGGER, "daily_digest", user_id, "digest_off"))
        elif guided:
            note("daily_digest", log_dispatch_skip(LOGGER, "daily_digest", user_id, "guide_replaces_digest"))
        elif weekly:
            # One message, not two: on a Friday the weekly report stands in for the day's digest.
            note("daily_digest", log_dispatch_skip(LOGGER, "daily_digest", user_id, "weekly_replaces_digest"))
        else:
            jobs.append(("daily_digest", "today", daily_signals, daily_since))
        # weekly_digest_enabled is the REAL column (migration 024) and the same gate the JS
        # router reads (prefs.weeklyDigest) and review_job._reviews_enabled mirrors. This used
        # to read the phantom key "weekly_report_enabled" - a column that exists in no schema -
        # so the missing key defaulted open and a user's weekly opt-out was silently ignored.
        if is_friday:
            if weekly:
                jobs.append(("weekly_report", "this week", weekly_signals, now - timedelta(days=7)))
            else:
                note("weekly_report", log_dispatch_skip(LOGGER, "weekly_report", user_id, "weekly_off"))

        own = own_symbols(repo, user_id) if any(has_small(signals) for _, _, signals, _ in jobs) else set()
        for notification_type, window_label, signals, since in jobs:
            signals = may_be_named(signals, own)
            alerts = repo.load_alerts_since(since, user_id=user_id)
            weekly_report = notification_type == "weekly_report"
            title, body, payload = compose_digest(signals, alerts, window_label, None if weekly_report else daily_moves, whole_window=weekly_report)
            if notification_type == "daily_digest":
                # The instant, read per name on its exchange session; `today` is the reader's date, for display.
                items = adjust_watchlist_for_splits(repo.load_watchlist_items(user_id=user_id), split_history, now)
                # A level that cannot be checked is never reported as not crossed.
                resplit = [item.level_note for item in sorted(items, key=lambda item: item.symbol) if item.target_unchecked]
                levelled = [item.symbol for item in items if item.target_price]
                scanned = {ticker.symbol for ticker in repo.load_active_tickers()} if levelled else set()
                checked = sum(1 for symbol in levelled if symbol in scanned)
                quiet = quiet_levels_line(checked, alerts, len(levelled) - checked)
                # The same count for the short message, which says "not crossed" only of levels that were checked.
                sure = sum(1 for item in items if item.target_price and item.symbol in scanned and not item.target_unchecked)
                payload = {
                    **payload,
                    "levels_checked": sure,
                    "levels_unchecked": len(levelled) - sure,
                    "level_crossed": any(str(row.get("alert_type", "")).startswith("reader_level_") for row in alerts),
                }
                if resplit:
                    quiet = " ".join(filter(None, [quiet, *resplit]))
                if quiet:
                    lines = body.split("\n")
                    lines.insert(max(len(lines) - 1, 0), quiet)
                    body = "\n".join(lines)
            # The weekly report is an outcome type: attach the REAL portfolio return
            # over the week, measured from stored candles. None (no positions / no
            # data) degrades to the plain digest - never an invented number.
            performance = None
            if notification_type == "weekly_report":
                performance = portfolio_performance_for_user(repo, settings, user_id, since, split_history)
                if performance is not None:
                    title, body, payload = with_weekly_performance(title, body, payload, performance)
                    aud_line = None if performance.performance_pct is None else aud_terms_line(repo, since, performance.performance_pct)
                    if aud_line is not None:
                        lines = body.split("\n")
                        lines.insert(max(len(lines) - 1, 0), aud_line)
                        body = "\n".join(lines)
                body = add_goal_standing(repo, settings.default_timeframe, user_id, body, now, split_history)
            result = queued_send(queue, user_id, notification_type, "evening", today, now, lambda: dispatch_notification(
                settings,
                user_id=user_id,
                symbol="MARKET",
                alert_type=notification_type,
                title=title,
                body=body,
                # The day in words, as the other scheduled messages write it; the dedupe key keeps the ISO date.
                reason=f"Scheduled {notification_type.replace('_', ' ')} for {long_day(today)}",
                payload={**payload, "dedupe_key": f"{notification_type}:{user_id}:{day}"},
                relevance_score=100,
                notification_type=notification_type,
                url="/radar",
                performance_pct=performance.performance_pct if performance else None,
            ))
            if result is None:
                # Another run holds or has sent this slot.
                note(notification_type, log_dispatch_skip(LOGGER, notification_type, user_id, "slot_taken"))
                continue
            note(notification_type, log_dispatch_outcome(LOGGER, notification_type, user_id, result))
            repo.save_alert(
                signal_id=None,
                # A digest is market-wide, not about one ticker. stock_alerts.symbol carries a foreign
                # key to stock_tickers, so the old "MARKET" sentinel violated it and crashed the whole
                # digest job every night. The column is nullable - NULL is the honest value.
                symbol=None,
                alert_type=notification_type,
                channel="multi_channel",
                message=title,
                sent_status=result.log_status,
                error_message=result.error_message,
                payload={"deduped": result.deduped, **payload},
                user_id=user_id,
            )
            if result.reached_someone:
                sent += 1
    LOGGER.info("Digest readers: %s", tally_outcomes(outcomes))
    return sent


def main() -> None:
    settings = load_settings()
    repo = SupabaseRepository(settings)
    run_id = repo.create_run("daily_digest", settings.default_timeframe)
    try:
        if not repo.enabled:
            LOGGER.info("Supabase not configured - digest job is a no-op (demo mode)")
            repo.finish_run(run_id, status="skipped")
            return
        # Seed the macro calendar first so tonight's companions (and the frontend
        # calendar) see the rows. Idempotent upsert on event_id - safe every night.
        seeded = seed_macro_calendar(repo)
        split_history = YahooSplits(saved_names(getattr(repo, "client", None)))  # one for the whole run, so each share is asked about once
        sent = send_digests(repo, settings, split_history=split_history)
        reviews_sent = send_periodic_reviews(repo, settings, split_history=split_history)
        macro_sent = send_macro_companions(repo, settings)
        cgt_sent = send_cgt_notices(repo, settings, split_history=split_history)
        events_sent = send_event_notices(repo, settings)
        LOGGER.info(
            "Digest job finished: digests=%s reviews=%s macro=%s cgt=%s events=%s calendar_rows=%s",
            sent, reviews_sent, macro_sent, cgt_sent, events_sent, seeded,
        )
        repo.finish_run(
            run_id,
            status="success",
            alerts_sent=sent + reviews_sent + macro_sent + cgt_sent + events_sent,
            payload={
                "digests_sent": sent,
                "reviews_sent": reviews_sent,
                "macro_companions_sent": macro_sent,
                "cgt_notices_sent": cgt_sent,
                "event_notices_sent": events_sent,
                "macro_calendar_rows": seeded,
            },
        )
    except Exception as exc:
        # No traceback: this job reads accounts, the log is public and so is the run table.
        LOGGER.error("Digest job failed: %s", describe_error(exc))
        repo.finish_run(run_id, status="failed", error_message=describe_error(exc))
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
