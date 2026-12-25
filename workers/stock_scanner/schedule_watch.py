"""Did the scheduled jobs actually run? A check made from a DIFFERENT workflow than the jobs it watches.

The delivery canary can only notice a missed slot through the send queue, and it is itself a scheduled
job: when the scheduler never fires, nothing is there to notice. This runs inside Nightly Maintenance
(its own cron) and reads stock_scanner_runs, the table every scheduled job writes a row to when it starts,
then fails the run - so the notify-failure page fires - when a watched job has no row inside its window.

What it can and cannot see: it catches a job that stopped firing for a day or more. It cannot catch a
GitHub-wide outage (this job would not run either), and it is not a per-slot check. The app asks about the
scan from its own host, at each start of the briefings job: src/lib/notifications/scan-late.ts.

Windows: the hourly scanner runs round the clock, so it must have a row inside 27 hours. The morning guide
is different: it fires Mon-Fri at 21:41 UTC (the Sydney morning after a US session) and writes its row only
after it has decided there is something to send, so a US market holiday (NYSE_HOLIDAYS, the calendar the guide
itself uses) leaves no row, and so can a quiet day. It is therefore judged against its EXPECTED slots, not a
fixed window: the weekdays that are not NYSE holidays. It is overdue only when its newest row is older than the
second-newest expected slot - one missed or quiet day, or one holiday the table does not know yet, never trips
it, while a two-day stop does. A Friday holiday weekend (last row Thursday, check Monday night) and a Monday
holiday are both green.

When the morning guide's chat is on scheduled briefings it stops early on purpose and writes a "skipped" run row
(reason scheduled_briefings), so its silence is on the record and stays green here. The briefings themselves are
then the thing to watch: a Vercel cron sends one edition at 08:00, 12:00 and 18:00 Sydney every day and records
each as a notification_events row (type market_read, dedupe_key sydney-read/<Sydney date>/<morning|noon|evening>).
While any reader is on briefings_only, each of the last three slots that are past their grace must have its row;
a missing one is a real stop and fails the run.

Run: python -m workers.stock_scanner.schedule_watch   (.github/workflows/nightly-maintenance.yml)
"""

from __future__ import annotations

import os
import sys
from zoneinfo import ZoneInfo
from datetime import datetime, timedelta, timezone
from typing import Any

from workers.stock_scanner.config import load_settings
from workers.stock_scanner.delivery_kind import kind_of, recovery_on
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.morning_guide import NYSE_HOLIDAYS
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("stock_scanner.schedule_watch")

TIGHT = timedelta(hours=27)
GUIDE_SLOT = (21, 41)  # UTC, the first morning-guide cron (.github/workflows/morning-guide.yml)
GUIDE_GRACE = timedelta(hours=3)  # the later retries run by 23:13; a slot counts as due after this
GUIDE_MARGIN = timedelta(hours=1)

LOOKBACK = timedelta(hours=168)

SYDNEY = ZoneInfo("Australia/Sydney")
# src/lib/circle/briefing-edition.ts: the edition slots, in Sydney time, every day of the week.
BRIEFING_SLOTS = ((8, "morning"), (12, "noon"), (18, "evening"))
BRIEFING_GRACE = timedelta(hours=1)  # the cron tries at :00 and :10; the row lands within the first minute
BRIEFING_WATCHED = 3  # one day of editions
BRIEFING_PREFIX = "sydney-read/"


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


def briefing_slots(now: datetime, count: int = BRIEFING_WATCHED) -> list[tuple[str, datetime]]:
    """The newest `count` briefing slots that are past their grace as of `now`, newest first, as
    (dedupe_key, slot time). The key is the one send-edition.ts writes for that slot."""
    out: list[tuple[str, datetime]] = []
    day = now.astimezone(SYDNEY).date()
    for _ in range(4):
        for hour, name in reversed(BRIEFING_SLOTS):
            slot = datetime(day.year, day.month, day.day, hour, tzinfo=SYDNEY)
            if slot + BRIEFING_GRACE <= now:
                out.append((f"{BRIEFING_PREFIX}{day.isoformat()}/{name}", slot))
                if len(out) == count:
                    return out
        day -= timedelta(days=1)
    return out


def missing_briefings(sent_keys: set[str], now: datetime) -> list[str]:
    """One line per due briefing slot with no recorded edition; empty when all are there."""
    return [
        f"scheduled briefing: no {key.rsplit('/', 1)[1]} edition recorded for {_sydney(slot)}"
        for key, slot in briefing_slots(now)
        if key not in sent_keys
    ]


def _sydney(moment: datetime) -> str:
    """The founder reads these lines: Sydney time only - no UTC day or time is shown to anyone."""
    local = moment.astimezone(ZoneInfo("Australia/Sydney"))
    return f"{local:%a %d %b %H:%M} Sydney"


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


def undelivered_briefings(events: list[dict[str, Any]], tries: list[dict[str, Any]], now: datetime) -> list[str]:
    """One line per due briefing slot whose edition was recorded but never delivered: every try failed,
    or a second try was started and never finished. The line says which kind of failure, never a reason."""
    event_of = {str(row.get("dedupe_key")): str(row.get("id")) for row in events}
    lines: list[str] = []
    for key, slot in briefing_slots(now):
        event_id = event_of.get(key)
        if event_id is None:
            continue  # no edition at all: missing_briefings reports that
        mine = [row for row in tries if str(row.get("event_id")) == event_id]
        if any(row.get("status") == "sent" for row in mine):
            continue
        mine.sort(key=lambda row: str(row.get("created_at") or ""))
        newest = mine[-1] if mine else None
        kind = "unknown" if newest is None or newest.get("status") == "retrying" else kind_of(newest.get("error_message"))
        lines.append(f"scheduled briefing: the {key.rsplit('/', 1)[1]} edition for {_sydney(slot)} was not delivered ({kind})")
    return lines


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
    watched = 2 if guide_enabled else 1
    briefings_on = bool(
        client.table("user_alert_preferences").select("user_id").eq("frequency", "briefings_only").limit(1).execute().data
    )
    if briefings_on:
        watched += 1
        events = (
            client.table("notification_events")
            .select("id,dedupe_key")
            .eq("type", "market_read")
            .like("dedupe_key", f"{BRIEFING_PREFIX}%")
            .gte("created_at", (now - timedelta(days=3)).isoformat())
            .limit(50)
            .execute()
            .data
            or []
        )
        problems += missing_briefings({str(row.get("dedupe_key")) for row in events}, now)
        if recovery_on() and events:
            # A slot's row exists even when its send failed. With recovery on the slot must be delivered.
            tries = (
                client.table("notification_deliveries")
                .select("event_id,status,error_message,created_at")
                .in_("event_id", [str(row.get("id")) for row in events])
                .limit(500)
                .execute()
                .data
                or []
            )
            problems += undelivered_briefings(events, tries, now)
    for line in problems:
        LOGGER.error("schedule watch: %s", line)
    LOGGER.info("schedule watch: watched=%d overdue=%d", watched, len(problems))
    return 1 if problems else 0


def main() -> None:
    sys.exit(run())


if __name__ == "__main__":
    main()
