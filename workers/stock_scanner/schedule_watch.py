"""Did the scheduled jobs actually run? A check made from a DIFFERENT workflow than the jobs it watches.

The delivery canary can only notice a missed slot through the send queue, and it is itself a scheduled
job: when the scheduler never fires, nothing is there to notice. This runs inside Nightly Maintenance
(its own cron) and reads stock_scanner_runs, the table every scheduled job writes a row to when it starts,
then fails the run - so the notify-failure page fires - when a watched job has no row inside its window.

What it can and cannot see: it catches a job that stopped firing for a day or more. It cannot catch a
GitHub-wide outage (this job would not run either), and it is not a per-slot check. That needs a heartbeat
from outside GitHub - a choice for the founder, not made here.

Windows: the hourly scanner runs round the clock, so it must have a row inside 27 hours. The morning guide
is different: it fires Mon-Fri at 21:41 UTC (the Sydney morning after a US session) and writes its row only
after it has decided there is something to send, so a US market holiday (NYSE_HOLIDAYS, the calendar the guide
itself uses) leaves no row, and so can a quiet day. It is therefore judged against its EXPECTED slots, not a
fixed window: the weekdays that are not NYSE holidays. It is overdue only when its newest row is older than the
second-newest expected slot - one missed or quiet day, or one holiday the table does not know yet, never trips
it, while a two-day stop does. A Friday holiday weekend (last row Thursday, check Monday night) and a Monday
holiday are both green.

Run: python -m workers.stock_scanner.schedule_watch   (.github/workflows/nightly-maintenance.yml)
"""

from __future__ import annotations

import os
import sys
from zoneinfo import ZoneInfo
from datetime import datetime, timedelta, timezone
from typing import Any

from workers.stock_scanner.config import load_settings
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.morning_guide import NYSE_HOLIDAYS
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("stock_scanner.schedule_watch")

TIGHT = timedelta(hours=27)
GUIDE_SLOT = (21, 41)  # UTC, the first morning-guide cron (.github/workflows/morning-guide.yml)
GUIDE_GRACE = timedelta(hours=3)  # the later retries run by 23:13; a slot counts as due after this
GUIDE_MARGIN = timedelta(hours=1)

LOOKBACK = timedelta(hours=168)


def guide_slots(now: datetime, count: int = 2) -> list[datetime]:
    """The newest `count` morning-guide slots that are due (past their retries) as of `now`: Mon-Fri,
    not an NYSE holiday. Newest first."""
    out: list[datetime] = []
    day = now.astimezone(timezone.utc).date()
    for _ in range(14):
        slot = datetime(day.year, day.month, day.day, *GUIDE_SLOT, tzinfo=timezone.utc)
        if day.weekday() < 5 and day not in NYSE_HOLIDAYS and slot + GUIDE_GRACE <= now:
            out.append(slot)
            if len(out) == count:
                break
        day -= timedelta(days=1)
    return out


def _sydney(moment: datetime) -> str:
    """The founder reads these lines: Sydney time, with UTC in brackets to match a log."""
    local = moment.astimezone(ZoneInfo("Australia/Sydney"))
    return f"{local:%a %d %b %H:%M} Sydney ({moment.astimezone(timezone.utc):%H:%M} UTC)"


def overdue(last_started: dict[str, datetime | None], now: datetime, guide_enabled: bool = True) -> list[str]:
    """One line per watched job with no run where one is expected; empty when all are fine."""
    lines: list[str] = []
    last = last_started.get("hourly_stock_scanner")
    if last is None or now - last > TIGHT:
        seen = "no run in the last 5 days" if last is None else f"last run {int((now - last).total_seconds() // 3600)}h ago"
        lines.append(f"hourly_stock_scanner: {seen}, expected one within {int(TIGHT.total_seconds() // 3600)}h")
    if guide_enabled:
        slots = guide_slots(now)
        if len(slots) == 2:
            floor = slots[1] - GUIDE_MARGIN
            last = last_started.get("morning_guide")
            if last is None or last < floor:
                seen = "no run in the last 5 days" if last is None else f"last run {int((now - last).total_seconds() // 3600)}h ago"
                lines.append(f"morning_guide: {seen}, expected one since {_sydney(slots[1])} (two sessions back)")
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
        .in_("job_name", ["hourly_stock_scanner", "morning_guide"] if guide_enabled else ["hourly_stock_scanner"])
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
    LOGGER.info("schedule watch: watched=%d overdue=%d", 2 if guide_enabled else 1, len(problems))
    return 1 if problems else 0


def main() -> None:
    sys.exit(run())


if __name__ == "__main__":
    main()
