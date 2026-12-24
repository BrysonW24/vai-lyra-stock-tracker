"""The score's daily record: one line a day that makes a quiet rewrite of past calls show.

The market test of the score reads which setups the score called and what it scored them. If a past
call's band or score could be changed later without anyone noticing, the test would prove nothing. So
each night this job writes ONE line, for the day ten days earlier:

    2026-12-22 143 <sha256 of that day's calls> v1 after:<sha256 of the line before>

and recomputes every recorded day in the last 125 from the database. The line holds a date, a count and
two hashes: no row, no reader, nothing private (signals are public market readings). The file lives on a
branch kept only for it (score-record.yml), never on main.

Why ten days. The scan runs all night and all weekend and scores a stock's newest bar again each time, so
that bar's score can honestly change until a newer bar arrives: over a weekend, a holiday or a trading halt.
The scan refuses a stock whose newest bar is more than ticker_health.STALE_AFTER_WEEKDAYS weekdays old, and
ten days always hold more weekdays than that. So a recorded day is one no scan can still write to.
What this leaves open: A CHANGE MADE WITHIN THOSE TEN DAYS IS NOT CAUGHT. The record proves a call was not
changed after its line was written, and nothing about the days before that.

The recipe (Lyra-correctness, 24 Dec 2026). Changing any of it is a new version, never a rewrite:
- rows: stock_signals, timeframe 1h, strategy momentum_recovery_v1, band strong_setup or watchlist_setup,
  whose candle_time falls in the UTC day
- one text line a row, "symbol|2026-12-22T20:30:00Z|band|81.00", the score to two places from the decimal
- sorted here by symbol and then by time, each by the bytes of its text, never by the database
- lines joined by a newline with one after the last, UTF-8, SHA-256; a day with no row hashes the empty text

What a night's check says about a recorded day:
- same count, same hash: ok
- same count, different hash: FAIL, a band or a score was changed
- more rows than recorded: FAIL, calls were added after the fact
- fewer rows: no longer checkable (old signals thinned, or a ticker removed), said and never a failure
It also fails when a stored outcome, which is what the market test reads, names a band or score that the
day's calls do not hold, and when the record file itself no longer chains line to line. One exception: a
backfilled day whose outcomes already differed when its line was written is marked so. That is older than
the record, so it is counted and said every night, and never fails one.

A night the job does not run is written as a gap by the next run. A gap is never filled in later.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import sys
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from decimal import ROUND_HALF_EVEN, Decimal
from pathlib import Path
from typing import Any, Callable, Iterable

RECIPE = "v1"
TIMEFRAME = "1h"
STRATEGY = "momentum_recovery_v1"
BANDS: tuple[str, ...] = ("strong_setup", "watchlist_setup")
#: The outcome job's own window (outcome_job.LOOKBACK_DAYS): the days the market test still reads.
CHECK_DAYS = 125
#: How far behind the night the recorded day is: past any day a scan can still write to (see "Why ten days").
DAYS_BEHIND = 10
#: The job starts at 22:40 UTC. A run GitHub starts late, after midnight, is still the night before's.
NIGHT_STARTS_AT = time(22, 0, tzinfo=timezone.utc)
BACKFILLED = "backfilled"
OUTCOMES_DIFFERED = "outcomes-already-differed"
START = "start"
EMPTY = "-"

Row = dict[str, Any]


def parse_time(value: Any) -> datetime:
    """The database's timestamp, whatever text it came back as, as a UTC time."""
    if isinstance(value, datetime):
        moment = value
    else:
        moment = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(timezone.utc)


def score_text(value: Any) -> str:
    """The score to exactly two places, from the decimal and never from a float's binary value."""
    return str(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_EVEN))


def call_text(symbol: Any, at: Any, band: Any, score: Any) -> str:
    return f"{symbol}|{parse_time(at).strftime('%Y-%m-%dT%H:%M:%SZ')}|{band}|{score_text(score)}"


def calls_by_day(rows: Iterable[Row]) -> dict[date, list[str]]:
    """Each UTC day's calls as their text lines, sorted by symbol and then by time, each by its bytes as
    written. Not by the whole line: the bar between fields sorts after letters, which would put BHP.AX
    ahead of BHP."""
    days: dict[date, list[str]] = {}
    for row in rows:
        day = parse_time(row["candle_time"]).date()
        days.setdefault(day, []).append(call_text(row["symbol"], row["candle_time"], row["signal_status"], row["signal_score"]))
    for lines in days.values():
        lines.sort(key=lambda line: tuple(part.encode("utf-8") for part in line.split("|")[:2]))
    return days


def day_hash(lines: list[str]) -> str:
    return hashlib.sha256("".join(f"{line}\n" for line in lines).encode("utf-8")).hexdigest()


def line_hash(line: str) -> str:
    return hashlib.sha256(line.encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class Entry:
    """One line of the record."""

    day: date
    count: int | None  # None on a gap: the night it was due, nothing was written
    hash: str | None
    version: str
    after: str
    marks: tuple[str, ...]
    text: str

    @property
    def gap(self) -> bool:
        return self.count is None


def entry_text(day: date, count: int | None, digest: str | None, after: str, marks: Iterable[str] = ()) -> str:
    counted = EMPTY if count is None else str(count)
    return " ".join([day.isoformat(), counted, digest or EMPTY, RECIPE, f"after:{after}", *marks])


def read_record(text: str) -> list[Entry]:
    """The record's lines. A line that cannot be read is an error: the file is written only by this job."""
    entries: list[Entry] = []
    for number, raw in enumerate(text.splitlines(), start=1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split(" ")
        if len(parts) < 5 or not parts[4].startswith("after:"):
            raise ValueError(f"line {number} of the record cannot be read")
        entries.append(
            Entry(
                day=date.fromisoformat(parts[0]),
                count=None if parts[1] == EMPTY else int(parts[1]),
                hash=None if parts[2] == EMPTY else parts[2],
                version=parts[3],
                after=parts[4][len("after:"):],
                marks=tuple(parts[5:]),
                text=line,
            )
        )
    return entries


def chain_breaks(entries: list[Entry]) -> list[date]:
    """Days whose line does not follow from the line before it: the file was edited, reordered or cut."""
    broken: list[date] = []
    before = START
    last: date | None = None
    for entry in entries:
        if entry.after != before or (last is not None and entry.day != last + timedelta(days=1)):
            broken.append(entry.day)
        before = line_hash(entry.text)
        last = entry.day
    return broken


def due_day(now: datetime) -> date:
    """The UTC day tonight's line is for: ten days before the night, which no scan can still write to."""
    now = now.astimezone(timezone.utc)
    night = now.date() if now.timetz() >= NIGHT_STARTS_AT else now.date() - timedelta(days=1)
    return night - timedelta(days=DAYS_BEHIND)


def outcome_days_that_differ(outcomes: Iterable[Row], calls: dict[date, list[str]]) -> set[date]:
    """Days with a stored outcome that is not one of that day's calls, band and score included."""
    differs: set[date] = set()
    for row in outcomes:
        if row.get("signal_status") not in BANDS:
            continue
        day = parse_time(row["signal_candle_time"]).date()
        if call_text(row["symbol"], row["signal_candle_time"], row["signal_status"], row["signal_score"]) not in calls.get(day, []):
            differs.add(day)
    return differs


def new_lines(
    entries: list[Entry],
    due: date,
    calls: dict[date, list[str]],
    *,
    backfill_from: date | None = None,
    already_differ: Iterable[date] = (),
) -> list[str]:
    """The lines tonight's run adds. Only the day that is due gets a real line. A day whose night was
    missed gets a gap, for good. On the very first run, and only when asked, earlier days are written
    and marked backfilled: that fixes them from tonight on and proves nothing about before. One of those
    whose outcomes differ from its calls tonight is marked with that too."""
    differed = set(already_differ)
    lines: list[str] = []
    after = line_hash(entries[-1].text) if entries else START

    def add(day: date, count: int | None, digest: str | None, *marks: str) -> None:
        nonlocal after
        text = entry_text(day, count, digest, after, marks)
        lines.append(text)
        after = line_hash(text)

    if entries:
        if entries[-1].day >= due:
            return []
        day = entries[-1].day + timedelta(days=1)
        while day < due:
            add(day, None, None, "gap")
            day += timedelta(days=1)
    elif backfill_from is not None:
        day = backfill_from
        while day < due:
            held = calls.get(day, [])
            add(day, len(held), day_hash(held), BACKFILLED, *([OUTCOMES_DIFFERED] if day in differed else []))
            day += timedelta(days=1)
    held = calls.get(due, [])
    add(due, len(held), day_hash(held))
    return lines


@dataclass(frozen=True)
class Verdict:
    ok: int
    not_checkable: list[date]
    changed: list[date]
    added: list[date]
    outcome_differs: list[date]
    older: int
    gaps: int
    differed_before: int = 0

    @property
    def failed(self) -> bool:
        return bool(self.changed or self.added or self.outcome_differs)


def check(entries: list[Entry], calls: dict[date, list[str]], outcomes: Iterable[Row], window_start: date) -> Verdict:
    """Recompute each recorded day in the window, and hold the stored outcomes to the same calls."""
    ok: set[date] = set()
    not_checkable: list[date] = []
    changed: list[date] = []
    added: list[date] = []
    differed_before: set[date] = set()
    older = gaps = 0
    for entry in entries:
        if entry.gap:
            gaps += 1
        elif entry.day < window_start:
            older += 1
        else:
            held = calls.get(entry.day, [])
            if len(held) > (entry.count or 0):
                added.append(entry.day)
            elif len(held) < (entry.count or 0):
                not_checkable.append(entry.day)
            elif day_hash(held) != entry.hash:
                changed.append(entry.day)
            else:
                ok.add(entry.day)
                if OUTCOMES_DIFFERED in entry.marks:
                    differed_before.add(entry.day)

    # The market test reads signal_outcomes. On a day whose calls still match the record, every outcome
    # must be one of those calls, except on a day that already differed when it was backfilled.
    differs = (outcome_days_that_differ(outcomes, calls) & ok) - differed_before
    return Verdict(len(ok - differs), not_checkable, changed, added, sorted(differs), older, gaps, len(differed_before))


def report(verdict: Verdict, broken: list[date]) -> list[str]:
    """What the run says. Dates and counts only."""
    days = lambda found: ", ".join(day.isoformat() for day in found)  # noqa: E731
    lines = [
        f"checked: {verdict.ok} days match the record; {len(verdict.not_checkable)} no longer checkable "
        f"(rows gone since); {verdict.older} older than {CHECK_DAYS} days, not checked; {verdict.gaps} gaps"
    ]
    if verdict.differed_before:
        lines.append(f"{verdict.differed_before} backfilled days had a stored outcome that already differed before the record began")
    if verdict.changed:
        lines.append(f"FAIL a band or a score was changed on: {days(verdict.changed)}")
    if verdict.added:
        lines.append(f"FAIL calls were added after the day was recorded on: {days(verdict.added)}")
    if verdict.outcome_differs:
        lines.append(f"FAIL a stored outcome does not match that day's calls on: {days(verdict.outcome_differs)}")
    if broken:
        lines.append(f"FAIL the record file does not follow line to line from: {days(broken)}")
    return lines


def run(
    record: Path,
    now: datetime,
    load_calls: Callable[[date, date], list[Row]],
    load_outcomes: Callable[[date, date], list[Row]],
    first_call_day: Callable[[], date | None],
    *,
    backfill: bool = False,
) -> tuple[list[str], bool]:
    """Check the record, then add tonight's line. Returns what to print, and whether anything failed."""
    entries = read_record(record.read_text(encoding="utf-8")) if record.exists() else []
    due = due_day(now)
    window_start = due - timedelta(days=CHECK_DAYS)
    backfill_from = first_call_day() if backfill and not entries else None
    read_from = min(window_start, backfill_from) if backfill_from else window_start
    calls = calls_by_day(load_calls(read_from, due + timedelta(days=1)))

    broken = chain_breaks(entries)
    outcomes = load_outcomes(window_start, due + timedelta(days=1))
    verdict = check(entries, calls, outcomes, window_start)
    already_differ = outcome_days_that_differ(outcomes, calls) if backfill_from else ()
    added = new_lines(entries, due, calls, backfill_from=backfill_from, already_differ=already_differ)
    if added:
        with record.open("a", encoding="utf-8") as file:
            file.write("".join(f"{line}\n" for line in added))
    said = [*added] if len(added) <= 3 else [f"{len(added) - 1} earlier lines written", added[-1]]
    if not added:
        said = [f"{due.isoformat()} is already in the record; nothing written"]
    return [*said, *report(verdict, broken)], verdict.failed or bool(broken)


def main() -> None:
    from workers.stock_scanner.config import load_settings
    from workers.stock_scanner.supabase_repo import SupabaseRepository, _every_row

    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--file", required=True, type=Path, help="the record file, on its own branch")
    args = parser.parse_args()

    repo = SupabaseRepository(load_settings())
    if not repo.client:
        raise SystemExit("The database is not configured, so no line can be written tonight.")
    client = repo.client
    edge = lambda day: datetime.combine(day, time(0, tzinfo=timezone.utc)).isoformat()  # noqa: E731

    def load_calls(start: date, end: date) -> list[Row]:
        return _every_row(
            lambda: client.table("stock_signals")
            .select("symbol, candle_time, signal_status, signal_score")
            .eq("timeframe", TIMEFRAME)
            .eq("strategy_code", STRATEGY)
            .in_("signal_status", list(BANDS))
            .gte("candle_time", edge(start))
            .lt("candle_time", edge(end))
            .order("candle_time", desc=False)
            .order("symbol", desc=False)
        )

    def load_outcomes(start: date, end: date) -> list[Row]:
        return _every_row(
            lambda: client.table("signal_outcomes")
            .select("symbol, signal_candle_time, signal_status, signal_score")
            .gte("signal_candle_time", edge(start))
            .lt("signal_candle_time", edge(end))
            .order("signal_candle_time", desc=False)
            .order("symbol", desc=False)
            .order("signal_status", desc=False)
        )

    def first_call_day() -> date | None:
        found = (
            client.table("stock_signals")
            .select("candle_time")
            .eq("timeframe", TIMEFRAME)
            .eq("strategy_code", STRATEGY)
            .in_("signal_status", list(BANDS))
            .order("candle_time", desc=False)
            .limit(1)
            .execute()
            .data
        )
        return parse_time(found[0]["candle_time"]).date() if found else None

    said, failed = run(
        args.file,
        datetime.now(timezone.utc),
        load_calls,
        load_outcomes,
        first_call_day,
        backfill=os.getenv("SCORE_RECORD_BACKFILL", "").strip().lower() == "true",
    )
    print("\n".join(said))
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
