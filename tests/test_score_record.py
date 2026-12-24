"""The score's daily record: the hash is the same on two honest runs, and every quiet rewrite shows."""

from __future__ import annotations

import hashlib
from datetime import date, datetime, timezone
from pathlib import Path

from workers.stock_scanner.score_record import call_text, due_day, read_record, run

D20, D21, D22 = date(2026, 12, 20), date(2026, 12, 21), date(2026, 12, 22)


def call(symbol: str, at: str, band: str = "strong_setup", score: object = 81) -> dict:
    return {"symbol": symbol, "candle_time": at, "signal_status": band, "signal_score": score}


def outcome(symbol: str, at: str, band: str = "strong_setup", score: object = 81) -> dict:
    return {"symbol": symbol, "signal_candle_time": at, "signal_status": band, "signal_score": score}


CALLS = [
    call("NVDA", "2026-12-21T20:30:00+00:00", score=81),
    call("AAPL", "2026-12-21T15:30:00+00:00", "watchlist_setup", 64.5),
    call("MSFT", "2026-12-22T14:30:00+00:00", score=77.25),
]


def night(record: Path, now: str, calls: list[dict], outcomes: list[dict] | None = None, **more):
    def within(rows: list[dict], key: str):
        return lambda start, end: [row for row in rows if start.isoformat() <= row[key][:10] < end.isoformat()]

    first = lambda: min(date.fromisoformat(row["candle_time"][:10]) for row in calls) if calls else None  # noqa: E731
    return run(
        record,
        datetime.fromisoformat(now).replace(tzinfo=timezone.utc),
        within(calls, "candle_time"),
        within(outcomes or [], "signal_candle_time"),
        first,
        **more,
    )


def test_a_call_is_written_the_same_however_the_database_returns_it():
    # A time with an offset, a Z, or microseconds, and a score as a whole number, a float or text.
    assert call_text("NVDA", "2026-12-22T20:30:00+00:00", "strong_setup", 81) == "NVDA|2026-12-22T20:30:00Z|strong_setup|81.00"
    assert call_text("NVDA", "2026-12-22T20:30:00.000000Z", "strong_setup", 81.0) == "NVDA|2026-12-22T20:30:00Z|strong_setup|81.00"
    assert call_text("NVDA", "2026-12-23T07:30:00+11:00", "strong_setup", "81.004") == "NVDA|2026-12-22T20:30:00Z|strong_setup|81.00"


def test_the_days_hash_is_worked_by_hand_and_does_not_depend_on_row_order(tmp_path: Path):
    by_hand = hashlib.sha256(
        b"AAPL|2026-12-21T15:30:00Z|watchlist_setup|64.50\nNVDA|2026-12-21T20:30:00Z|strong_setup|81.00\n"
    ).hexdigest()
    one, other = tmp_path / "one.txt", tmp_path / "other.txt"
    night(one, "2026-12-21T22:40:00", CALLS)
    night(other, "2026-12-21T22:40:00", list(reversed(CALLS)))
    assert one.read_text() == other.read_text() == f"2026-12-21 2 {by_hand} v1 after:start\n"


def test_calls_are_ordered_by_symbol_then_time_not_by_the_whole_line(tmp_path: Path):
    # BHP sorts before BHP.AX and A before AA, though the bar between fields sorts after both a dot and a letter.
    calls = [
        call("BHP.AX", "2026-12-21T01:00:00+00:00"),
        call("BHP", "2026-12-21T15:30:00+00:00"),
        call("AA", "2026-12-21T15:30:00+00:00"),
        call("A", "2026-12-21T16:30:00+00:00"),
        call("A", "2026-12-21T15:30:00+00:00"),
    ]
    by_hand = hashlib.sha256(
        b"A|2026-12-21T15:30:00Z|strong_setup|81.00\nA|2026-12-21T16:30:00Z|strong_setup|81.00\n"
        b"AA|2026-12-21T15:30:00Z|strong_setup|81.00\nBHP|2026-12-21T15:30:00Z|strong_setup|81.00\n"
        b"BHP.AX|2026-12-21T01:00:00Z|strong_setup|81.00\n"
    ).hexdigest()
    record = tmp_path / "record.txt"
    night(record, "2026-12-21T22:40:00", calls)
    assert record.read_text().split(" ")[2] == by_hand


def test_a_day_is_written_only_once_it_is_over():
    assert due_day(datetime(2026, 12, 22, 21, 59, tzinfo=timezone.utc)) == D21
    assert due_day(datetime(2026, 12, 22, 22, 0, tzinfo=timezone.utc)) == D22
    # A run GitHub starts late, after midnight UTC, still writes the day that ended.
    assert due_day(datetime(2026, 12, 23, 3, 0, tzinfo=timezone.utc)) == D22


def test_a_day_with_no_call_gets_a_line_and_a_second_run_the_same_night_adds_nothing(tmp_path: Path):
    record = tmp_path / "record.txt"
    night(record, "2026-12-20T22:40:00", CALLS)
    empty = hashlib.sha256(b"").hexdigest()
    assert record.read_text() == f"2026-12-20 0 {empty} v1 after:start\n"
    said, failed = night(record, "2026-12-20T23:50:00", CALLS)
    assert said[0] == "2026-12-20 is already in the record; nothing written"
    assert not failed
    assert len(record.read_text().splitlines()) == 1


def test_honest_nights_pass_and_each_line_follows_from_the_one_before(tmp_path: Path):
    record = tmp_path / "record.txt"
    night(record, "2026-12-21T22:40:00", CALLS)
    said, failed = night(record, "2026-12-22T22:40:00", CALLS, [outcome("NVDA", "2026-12-21T20:30:00+00:00")])
    assert not failed
    assert said[-1].startswith("checked: 1 days match the record; 0 no longer checkable")
    first, second = read_record(record.read_text())
    assert second.after == hashlib.sha256(first.text.encode()).hexdigest()
    assert (second.day, second.count) == (D22, 1)


def test_a_score_changed_after_the_day_was_recorded_fails_and_names_the_day(tmp_path: Path):
    record = tmp_path / "record.txt"
    night(record, "2026-12-21T22:40:00", CALLS)
    rewritten = [call("NVDA", "2026-12-21T20:30:00+00:00", score=91), *CALLS[1:]]
    said, failed = night(record, "2026-12-22T22:40:00", rewritten)
    assert failed
    assert "FAIL a band or a score was changed on: 2026-12-21" in said


def test_a_band_changed_after_the_day_was_recorded_fails(tmp_path: Path):
    record = tmp_path / "record.txt"
    night(record, "2026-12-21T22:40:00", CALLS)
    rewritten = [CALLS[0], call("AAPL", "2026-12-21T15:30:00+00:00", "strong_setup", 64.5), CALLS[2]]
    assert night(record, "2026-12-22T22:40:00", rewritten)[1]


def test_a_call_added_to_a_past_day_fails(tmp_path: Path):
    record = tmp_path / "record.txt"
    night(record, "2026-12-21T22:40:00", CALLS)
    said, failed = night(record, "2026-12-22T22:40:00", [*CALLS, call("TSLA", "2026-12-21T16:30:00+00:00")])
    assert failed
    assert "FAIL calls were added after the day was recorded on: 2026-12-21" in said


def test_rows_gone_from_a_past_day_are_said_and_are_not_a_failure(tmp_path: Path):
    record = tmp_path / "record.txt"
    night(record, "2026-12-21T22:40:00", CALLS)
    said, failed = night(record, "2026-12-22T22:40:00", CALLS[1:])
    assert not failed
    assert said[-1].startswith("checked: 0 days match the record; 1 no longer checkable")


def test_a_stored_outcome_that_does_not_match_the_days_calls_fails(tmp_path: Path):
    record = tmp_path / "record.txt"
    night(record, "2026-12-21T22:40:00", CALLS)
    said, failed = night(record, "2026-12-22T22:40:00", CALLS, [outcome("NVDA", "2026-12-21T20:30:00+00:00", score=95)])
    assert failed
    assert "FAIL a stored outcome does not match that day's calls on: 2026-12-21" in said


def test_a_missed_night_is_written_as_a_gap_and_never_filled_in(tmp_path: Path):
    record = tmp_path / "record.txt"
    night(record, "2026-12-20T22:40:00", CALLS)
    said, failed = night(record, "2026-12-22T22:40:00", CALLS)
    assert not failed
    gap = read_record(record.read_text())[1]
    assert (gap.day, gap.count, gap.hash, gap.marks) == (D21, None, None, ("gap",))
    # The 21st had two calls, and stays a gap on every later night.
    said, failed = night(record, "2026-12-23T22:40:00", CALLS)
    assert not failed
    assert read_record(record.read_text())[1].gap
    assert said[-1].endswith("1 gaps")


def test_an_edited_or_cut_record_file_fails(tmp_path: Path):
    record = tmp_path / "record.txt"
    for day in ("20", "21", "22"):
        night(record, f"2026-12-{day}T22:40:00", CALLS)
    lines = record.read_text().splitlines()
    # Someone rewrites the 21st's line to match changed rows, and leaves the rest.
    lines[1] = lines[1].replace(" 2 ", " 3 ")
    record.write_text("\n".join(lines) + "\n")
    said, failed = night(record, "2026-12-23T22:40:00", CALLS)
    assert failed
    assert any(line.startswith("FAIL the record file does not follow line to line from: 2026-12-22") for line in said)
    # A line removed from the middle shows too.
    record.write_text("\n".join([lines[0], lines[2]]) + "\n")
    assert night(record, "2026-12-23T23:00:00", CALLS)[1]


def test_the_first_run_can_write_earlier_days_marked_backfilled_and_only_the_first(tmp_path: Path):
    record = tmp_path / "record.txt"
    said, failed = night(record, "2026-12-22T22:40:00", CALLS, backfill=True)
    assert not failed
    first, last = read_record(record.read_text())
    assert (first.day, first.count, first.marks) == (D21, 2, ("backfilled",))
    assert (last.day, last.count, last.marks) == (D22, 1, ())
    # Asked again on a record that has lines, it writes only the night that is due.
    night(record, "2026-12-23T22:40:00", CALLS, backfill=True)
    assert [entry.marks for entry in read_record(record.read_text())] == [("backfilled",), (), ()]


def test_only_the_line_and_counts_are_said_never_a_row(tmp_path: Path):
    said, _ = night(tmp_path / "record.txt", "2026-12-21T22:40:00", CALLS)
    assert not any("NVDA" in line or "AAPL" in line for line in said)
