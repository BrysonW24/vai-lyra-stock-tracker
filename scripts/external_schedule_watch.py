"""Check a Nightly cron slot from a process scheduled outside GitHub Actions.

No alert is sent here. The independent scheduler must treat a nonzero exit as a failure.
The public GitHub API needs no token for this repository. --runs-file permits offline rehearsal.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

SLOT_HOUR = 22
SLOT_MINUTE = 5
GRACE = timedelta(hours=2)
REPO = "BrysonW24/vai-lyra-stock-tracker"
WORKFLOW = "nightly-maintenance.yml"


def expected_slot(now: datetime) -> datetime:
    """Newest Mon-Fri 22:05 UTC Nightly slot whose two-hour grace has ended."""
    if now.tzinfo is None:
        raise ValueError("now must include a timezone")
    now = now.astimezone(timezone.utc)
    day = now.date()
    for _ in range(8):
        slot = datetime(day.year, day.month, day.day, SLOT_HOUR, SLOT_MINUTE, tzinfo=timezone.utc)
        if day.weekday() < 5 and slot + GRACE <= now:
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


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", default=REPO)
    parser.add_argument("--workflow", default=WORKFLOW)
    parser.add_argument("--runs-file", type=Path, help="read saved GitHub API JSON; no network request")
    parser.add_argument("--now", help="ISO UTC time for an offline rehearsal")
    args = parser.parse_args(argv)
    try:
        now = datetime.fromisoformat(args.now.replace("Z", "+00:00")) if args.now else datetime.now(timezone.utc)
        slot = expected_slot(now)
        payload = json.loads(args.runs_file.read_text()) if args.runs_file else fetch_runs(args.repo, args.workflow)
        seen = scheduled_run_after(payload, slot, now.astimezone(timezone.utc))
    except (OSError, ValueError, TypeError, json.JSONDecodeError) as error:
        print(f"UNKNOWN: could not verify Nightly schedule: {error}", file=sys.stderr)
        return 2
    if seen is None:
        print(f"MISSED: no scheduled Nightly run since {slot.isoformat()} (grace {GRACE})")
        return 1
    print(f"OK: scheduled Nightly run {seen.isoformat()} covers {slot.isoformat()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
