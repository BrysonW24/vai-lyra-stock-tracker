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


def test_the_scanner_needs_a_run_inside_27_hours_any_day():
    assert sw.overdue({"hourly_stock_scanner": ago(3), "morning_guide": ago(30)}, NOW) == []
    lines = sw.overdue({"hourly_stock_scanner": ago(40), "morning_guide": ago(30)}, NOW)
    assert len(lines) == 1 and lines[0].startswith("hourly_stock_scanner: last run 40h ago")
    # a Monday morning is no different for the scanner: it ran all weekend
    monday = datetime(2026, 12, 6, 22, 14, tzinfo=timezone.utc)
    assert sw.overdue({"hourly_stock_scanner": monday - timedelta(hours=50), "morning_guide": monday - timedelta(hours=72)}, monday) != []


def test_the_guide_gets_the_long_window_for_weekends_and_us_holidays():
    assert sw.overdue({"hourly_stock_scanner": ago(3), "morning_guide": ago(72)}, NOW) == []
    assert sw.overdue({"hourly_stock_scanner": ago(3), "morning_guide": ago(90)}, NOW)[0].startswith("morning_guide: last run 90h ago")


def test_a_job_that_never_ran_in_the_lookback_is_overdue():
    assert sw.overdue({"morning_guide": ago(5)}, NOW) == ["hourly_stock_scanner: no run in the last 5 days, expected one within 27h"]


def test_the_guide_is_not_watched_when_switched_off():
    assert sw.overdue({"hourly_stock_scanner": ago(3)}, NOW, guide_enabled=False) == []


class _Query:
    def __init__(self, rows):
        self.rows = rows

    def __getattr__(self, _name):
        return lambda *_a, **_k: self

    def execute(self):
        return SimpleNamespace(data=self.rows)


def _run(monkeypatch, rows):
    monkeypatch.setattr(sw, "load_settings", lambda: SimpleNamespace())
    monkeypatch.setattr(sw, "SupabaseRepository", lambda _s: SimpleNamespace(client=SimpleNamespace(table=lambda _n: _Query(rows))))
    return sw.run(now=NOW)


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
