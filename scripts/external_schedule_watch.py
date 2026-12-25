"""Check from outside GitHub Actions that GitHub started a daily job: Nightly, the goal message or the dead-end walk.

No alert is sent here. The independent scheduler must treat a nonzero exit as a failure.
The public GitHub API needs no token for this repository. --runs-file permits offline rehearsal.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from http.client import HTTPException
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

GRACE = timedelta(hours=2)
REPO = "BrysonW24/lyra-stock-intelligence"


@dataclass(frozen=True)
class Job:
    """One daily job: the time of day it is due, on the clock of `zone`."""

    title: str
    workflow: str
    hour: int
    minute: int
    zone: str = "UTC"
    weekdays_only: bool = False
    # A run that starts after the grace does no work, so it does not cover the slot.
    late_is_missed: bool = False


NIGHTLY = Job("Nightly", "nightly-maintenance.yml", 22, 5, weekdays_only=True)
# The app sends from 10am until noon in Sydney (src/lib/circle/goal-send.ts), so the slot follows Sydney's clock and
# not a UTC one: in winter the two firings before 10am do nothing and must not count.
GOAL_MESSAGE = Job("goal message", "goal-message.yml", 10, 0, zone="Australia/Sydney", late_is_missed=True)
WALK = Job("dead-end walk", "no-dead-ends.yml", 16, 10)
JOBS = {"nightly": NIGHTLY, "goal-message": GOAL_MESSAGE, "walk": WALK}


def expected_slot(now: datetime, job: Job = NIGHTLY) -> datetime:
    """The job's newest slot whose two-hour grace has ended, in UTC."""
    if now.tzinfo is None:
        raise ValueError("now must include a timezone")
    now = now.astimezone(timezone.utc)
    zone = timezone.utc if job.zone == "UTC" else ZoneInfo(job.zone)
    day = now.astimezone(zone).date()
    for _ in range(8):
        slot = datetime(day.year, day.month, day.day, job.hour, job.minute, tzinfo=zone).astimezone(timezone.utc)
        if (day.weekday() < 5 or not job.weekdays_only) and slot + GRACE <= now:
            return slot
        day -= timedelta(days=1)
    raise ValueError("no due slot in the previous eight days")


def scheduled_run_after(payload: object, slot: datetime, now: datetime) -> datetime | None:
    """Ignore manual runs; reject malformed API data rather than treating it as a green check."""
    if not isinstance(payload, dict) or not isinstance(payload.get("workflow_runs"), list):
        raise ValueError("GitHub response has no workflow_runs list")
    latest = None
    for run in payload["workflow_runs"]:
        if not isinstance(run, dict):
            raise ValueError("GitHub response contains an invalid run")
        if run.get("event") != "schedule":
            continue
        stamp = run.get("created_at")
        if not isinstance(stamp, str):
            raise ValueError("scheduled run has no created_at")
        created = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
        if created.tzinfo is None:
            raise ValueError("scheduled run timestamp has no timezone")
        created = created.astimezone(timezone.utc)
        if slot <= created <= now and (latest is None or created > latest):
            latest = created
    return latest


def fetch_runs(repo: str, workflow: str) -> object:
    if len(repo.split("/")) != 2 or not all(repo.split("/")):
        raise ValueError("repo must be owner/name")
    endpoint = (
        f"https://api.github.com/repos/{quote(repo, safe='/')}/actions/workflows/"
        f"{quote(workflow, safe='')}/runs?event=schedule&per_page=30"
    )
    request = Request(endpoint, headers={"Accept": "application/vnd.github+json", "User-Agent": "lyra-external-schedule-watch"})
    with urlopen(request, timeout=15) as response:
        return json.load(response)


def check(name: str, job: Job, now: datetime, read: Callable[[], object]) -> int:
    """0 when GitHub started the job for its newest due slot, 1 when it did not, 2 when that could not be read."""
    try:
        slot = expected_slot(now, job)
        until = slot + GRACE if job.late_is_missed else now.astimezone(timezone.utc)
        seen = scheduled_run_after(read(), slot, until)
    # KeyError: this machine has no time zone data. HTTPException: the answer was cut off part way.
    except (OSError, ValueError, TypeError, KeyError, HTTPException) as error:
        print(f"UNKNOWN: could not verify {job.title} schedule ({name}): {error}", file=sys.stderr)
        return 2
    if seen is None:
        print(f"MISSED: no scheduled {job.title} run since {slot.isoformat()} (grace {GRACE})")
        return 1
    print(f"OK: scheduled {job.title} run {seen.isoformat()} covers {slot.isoformat()}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", default=REPO)
    parser.add_argument("--job", choices=[*JOBS, "all"], default="nightly")
    parser.add_argument("--runs-file", type=Path, help="read one job's saved GitHub API JSON; no network request")
    parser.add_argument("--now", help="ISO UTC time for an offline rehearsal")
    args = parser.parse_args(argv)
    if args.runs_file and args.job == "all":
        parser.error("--runs-file holds one job's runs: name that job")
    try:
        now = datetime.fromisoformat(args.now.replace("Z", "+00:00")) if args.now else datetime.now(timezone.utc)
    except ValueError as error:
        print(f"UNKNOWN: --now is not a time: {error}", file=sys.stderr)
        return 2

    def reader(job: Job) -> Callable[[], object]:
        return lambda: json.loads(args.runs_file.read_text()) if args.runs_file else fetch_runs(args.repo, job.workflow)

    names = list(JOBS) if args.job == "all" else [args.job]
    codes = [check(name, JOBS[name], now, reader(JOBS[name])) for name in names]
    # A missed job is the stronger news: an unreadable one beside it must not hide it.
    return 1 if 1 in codes else max(codes)


if __name__ == "__main__":
    raise SystemExit(main())
