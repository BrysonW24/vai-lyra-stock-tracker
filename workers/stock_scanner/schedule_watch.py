"""Did the scheduled jobs actually run? A check made from a DIFFERENT workflow than the jobs it watches.

The delivery canary can only notice a missed slot through the send queue, and it is itself a scheduled
job: when the scheduler never fires, nothing is there to notice. This runs inside Nightly Maintenance
(its own cron) and reads stock_scanner_runs, the table every scheduled job writes a row to when it starts,
then fails the run - so the notify-failure page fires - when a watched job has no row inside its window.

What it can and cannot see: it catches a job that stopped firing for a day or more. It cannot catch a
GitHub-wide outage (this job would not run either), and it is not a per-slot check. That needs a heartbeat
from outside GitHub - a choice for the founder, not made here.

Windows: the hourly scanner runs round the clock, so 27 hours; the morning guide follows the US trading week
(no send over a weekend or a US holiday), so 80 hours - which catches a multi-day stop, not a single missed day.

Run: python -m workers.stock_scanner.schedule_watch   (.github/workflows/nightly-maintenance.yml)
"""

from __future__ import annotations

import os
import sys
from datetime import datetime, timedelta, timezone
from typing import Any

from workers.stock_scanner.config import load_settings
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("stock_scanner.schedule_watch")

TIGHT = timedelta(hours=27)
LOOSE = timedelta(hours=80)  # a weekend, plus a US holiday's missing session, with margin

LOOKBACK = timedelta(hours=120)


def windows(now: datetime, guide_enabled: bool) -> dict[str, timedelta]:
    """How far back each watched job must have a run, as of `now`. The scanner is hourly, round the
    clock and weekends too, so a day without a row is a real gap. The morning guide follows the US
    trading week, so a weekend or a US holiday legitimately leaves days with nothing sent: it gets the
    long window, and a short outage of it is not seen here."""
    out = {"hourly_stock_scanner": TIGHT}
    if guide_enabled:
        out["morning_guide"] = LOOSE
    return out


def overdue(last_started: dict[str, datetime | None], now: datetime, guide_enabled: bool = True) -> list[str]:
    """One line per watched job with no run inside its window; empty when all are fine."""
    lines: list[str] = []
    for job, window in windows(now, guide_enabled).items():
        last = last_started.get(job)
        if last is None or now - last > window:
            seen = "no run in the last 5 days" if last is None else f"last run {int((now - last).total_seconds() // 3600)}h ago"
            lines.append(f"{job}: {seen}, expected one within {int(window.total_seconds() // 3600)}h")
    return lines


def _parse(value: Any) -> datetime | None:
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def run(now: datetime | None = None) -> int:
    now = now or datetime.now(timezone.utc)
    settings = load_settings()
    client = SupabaseRepository(settings).client
    if client is None:
        LOGGER.info("Supabase is not configured - nothing to watch.")
        return 0
    guide_enabled = os.getenv("ENABLE_MORNING_GUIDE", "true").strip().lower() not in {"false", "0", "no", "off"}
    rows = (
        client.table("stock_scanner_runs")
        .select("job_name,started_at")
        .in_("job_name", list(windows(now, guide_enabled)))
        .gte("started_at", (now - LOOKBACK).isoformat())
        .order("started_at", desc=True)
        .limit(500)
        .execute()
        .data
        or []
    )
    last: dict[str, datetime | None] = {}
    for row in rows:
        started = _parse(row.get("started_at"))
        job = str(row.get("job_name"))
        if started and (last.get(job) is None or started > last[job]):  # type: ignore[operator]
            last[job] = started
    problems = overdue(last, now, guide_enabled)
    for line in problems:
        LOGGER.error("schedule watch: %s", line)
    LOGGER.info("schedule watch: watched=%d overdue=%d", len(windows(now, guide_enabled)), len(problems))
    return 1 if problems else 0


def main() -> None:
    sys.exit(run())


if __name__ == "__main__":
    main()
