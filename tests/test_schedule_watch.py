"""Row 342: the cross-check that a watched scheduled job ran, made from a different workflow.
Instants are absolute UTC and the Sydney weekday is read from them, so the machine's zone is irrelevant."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from workers.stock_scanner import schedule_watch as sw

NOW = datetime(2026, 12, 9, 22, 14, tzinfo=timezone.utc)  # Thu 10 Dec 09:14 Sydney


def ago(hours):
    return NOW - timedelta(hours=hours)


def utc(month, day, hour=21, minute=41):
    return datetime(2026, month, day, hour, minute, tzinfo=timezone.utc)


def test_the_scanner_needs_a_run_inside_27_hours_any_day():
    assert sw.overdue({"hourly_stock_scanner": ago(3), "morning_guide": utc(12, 9)}, NOW) == []
    lines = sw.overdue({"hourly_stock_scanner": ago(40), "morning_guide": utc(12, 9)}, NOW)
    assert len(lines) == 1 and lines[0].startswith("hourly_stock_scanner: last run 40h ago")
    monday = utc(12, 7, 22, 14)  # a Monday night: the scanner ran all weekend, so 50h of silence is real
    assert sw.overdue({"hourly_stock_scanner": monday - timedelta(hours=50), "morning_guide": utc(12, 7)}, monday) != []


def test_friday_us_holiday_weekend_is_green():
    # Christmas Day 2026 is a Friday: no guide row Fri. Monday night's check sees Thursday's row, 96h old.
    now = utc(12, 28, 22, 5)
    assert sw.overdue({"hourly_stock_scanner": now - timedelta(hours=2), "morning_guide": utc(12, 24)}, now) == []


def test_monday_us_holiday_is_green():
    # Labor Day, Monday 7 Sep 2026: the last row is the Friday before, checked on Tuesday night (~120h).
    now = utc(9, 8, 22, 5)
    assert sw.overdue({"hourly_stock_scanner": now - timedelta(hours=2), "morning_guide": utc(9, 4)}, now) == []


def test_one_missed_or_quiet_guide_day_is_green_but_a_two_day_stop_is_red():
    now = utc(12, 10, 22, 5)  # Thursday night
    assert sw.overdue({"hourly_stock_scanner": now - timedelta(hours=2), "morning_guide": utc(12, 8)}, now) == []
    red = sw.overdue({"hourly_stock_scanner": now - timedelta(hours=2), "morning_guide": utc(12, 7)}, now)
    assert len(red) == 1 and red[0].startswith("morning_guide:")


def test_the_guide_never_seen_is_red_once_two_sessions_are_due():
    assert sw.overdue({"hourly_stock_scanner": ago(1)}, NOW)[0].startswith("morning_guide: no run in the last 5 days")


def test_a_job_that_never_ran_in_the_lookback_is_overdue():
    assert sw.overdue({"morning_guide": utc(12, 9)}, NOW) == ["hourly_stock_scanner: no run in the last 5 days, expected one within 27h"]


def test_the_guide_is_not_watched_when_switched_off():
    assert sw.overdue({"hourly_stock_scanner": ago(3)}, NOW, guide_enabled=False) == []


class _Query:
    def __init__(self, rows):
        self.rows = rows

    def __getattr__(self, _name):
        return lambda *_a, **_k: self

    def execute(self):
        return SimpleNamespace(data=self.rows)


def _run(monkeypatch, rows, *, briefings=None, events=(), now=NOW):
    """rows: stock_scanner_runs. briefings: a reader on briefings_only when truthy. events: sent edition keys."""
    tables = {
        "stock_scanner_runs": rows,
        "user_alert_preferences": [{"user_id": "user-1"}] if briefings else [],
        "notification_events": [{"dedupe_key": key} for key in events],
    }
    monkeypatch.setattr(sw, "load_settings", lambda: SimpleNamespace())
    monkeypatch.setattr(sw, "SupabaseRepository", lambda _s: SimpleNamespace(client=SimpleNamespace(table=lambda n: _Query(tables[n]))))
    return sw.run(now=now)


def test_run_fails_with_a_clear_line_when_the_scheduler_did_not_fire(monkeypatch, caplog):
    rows = [{"job_name": "hourly_stock_scanner", "started_at": ago(70).isoformat()}]
    with caplog.at_level("ERROR"):
        assert _run(monkeypatch, rows) == 1
    assert "schedule watch: hourly_stock_scanner: last run 70h ago" in caplog.text
    assert "schedule watch: morning_guide: no run in the last 5 days" in caplog.text


def test_run_passes_when_every_watched_job_has_a_recent_row(monkeypatch):
    rows = [
        {"job_name": "hourly_stock_scanner", "started_at": ago(2).isoformat()},
        {"job_name": "morning_guide", "started_at": ago(22).isoformat()},
    ]
    assert _run(monkeypatch, rows) == 0


def test_the_overdue_line_gives_the_founder_sydney_time_with_utc_in_brackets():
    from workers.stock_scanner.schedule_watch import _sydney

    assert _sydney(datetime(2026, 7, 29, 21, 41, tzinfo=timezone.utc)) == "Thu 30 Jul 07:41 Sydney"


# Scheduled briefings (18 Dec): the guide's chat moved to three Sydney editions a day, sent by a Vercel cron
# and recorded as notification_events rows. Saturday 19 Dec 09:10 Sydney is the nightly check's time.
CHECK = datetime(2026, 12, 18, 22, 10, tzinfo=timezone.utc)
ALL_THREE = {"sydney-read/2026-12-19/morning", "sydney-read/2026-12-18/evening", "sydney-read/2026-12-18/noon"}


def test_the_watched_briefing_slots_are_the_last_three_past_their_grace():
    assert [key for key, _ in sw.briefing_slots(CHECK)] == [
        "sydney-read/2026-12-19/morning",
        "sydney-read/2026-12-18/evening",
        "sydney-read/2026-12-18/noon",
    ]


def test_all_three_briefing_slots_present_is_green():
    assert sw.missing_briefings(ALL_THREE, CHECK) == []


def test_one_briefing_slot_missing_past_its_grace_is_red():
    lines = sw.missing_briefings(ALL_THREE - {"sydney-read/2026-12-18/noon"}, CHECK)
    assert lines == ["scheduled briefing: no noon edition recorded for Fri 18 Dec 12:00 Sydney"]


def test_a_briefing_slot_not_yet_due_is_not_watched():
    # 08:30 Sydney: this morning's edition is inside its grace, so only yesterday's three are judged.
    early = datetime(2026, 12, 18, 21, 30, tzinfo=timezone.utc)
    assert "sydney-read/2026-12-19/morning" not in {key for key, _ in sw.briefing_slots(early)}
    yesterday = {"sydney-read/2026-12-18/evening", "sydney-read/2026-12-18/noon", "sydney-read/2026-12-18/morning"}
    assert sw.missing_briefings(yesterday, early) == []


def test_a_briefing_that_really_stops_fails_the_run(monkeypatch, caplog):
    rows = [
        {"job_name": "hourly_stock_scanner", "started_at": (CHECK - timedelta(hours=1)).isoformat()},
        {"job_name": "morning_guide", "started_at": (CHECK - timedelta(minutes=25)).isoformat()},  # its skipped row
    ]
    assert _run(monkeypatch, rows, briefings=True, events=ALL_THREE, now=CHECK) == 0
    with caplog.at_level("ERROR"):
        assert _run(monkeypatch, rows, briefings=True, events=(), now=CHECK) == 1
    assert caplog.text.count("scheduled briefing: no ") == 3


def test_briefings_are_not_watched_when_no_reader_is_on_them(monkeypatch):
    rows = [
        {"job_name": "hourly_stock_scanner", "started_at": (CHECK - timedelta(hours=1)).isoformat()},
        {"job_name": "morning_guide", "started_at": (CHECK - timedelta(minutes=25)).isoformat()},
    ]
    assert _run(monkeypatch, rows, briefings=False, events=(), now=CHECK) == 0
