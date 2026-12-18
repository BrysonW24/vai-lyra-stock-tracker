"""Every seeded macro row names where its date came from and the day that schedule was checked (migration 119).

read_at is the check day, a constant beside the dates, at midnight UTC: never the time the nightly re-seeds it.
Before migration 119 is applied, the write goes through without the three columns.
"""
from datetime import datetime, timezone

from workers.stock_scanner import macro_calendar as mc
from workers.stock_scanner import rba_schedule
from workers.stock_scanner.supabase_repo import SupabaseRepository


def test_every_row_names_its_schedule_page_and_check_day():
    rows = mc.macro_calendar_rows()
    assert rows
    for row in rows:
        if row["event_id"].startswith("rba-"):
            assert row["source_name"] == "RBA board meeting schedule"
            assert row["source_url"] == rba_schedule.RBA_SCHEDULE_URL
            assert row["read_at"] == f"{rba_schedule.RBA_SCHEDULE_CHECKED_ON}T00:00:00+00:00"
        else:
            assert row["event_id"].startswith("fomc-")
            assert row["source_name"] == "Federal Reserve FOMC calendar"
            assert row["source_url"] == mc.FOMC_SCHEDULE_URL
            assert row["read_at"] == f"{mc.FOMC_SCHEDULE_CHECKED_ON}T00:00:00+00:00"
        assert row["source_url"].startswith("https://")


def test_read_at_is_the_check_day_not_the_run_time():
    first = mc.macro_calendar_rows()
    later = mc.macro_calendar_rows()
    assert [r["read_at"] for r in first] == [r["read_at"] for r in later]
    today = datetime.now(timezone.utc).date().isoformat()
    for row in first:
        assert row["read_at"].endswith("T00:00:00+00:00")
        assert row["read_at"][:10] <= today


def test_a_bad_check_day_fails_loudly():
    import pytest

    with pytest.raises(ValueError):
        mc.schedule_source("x", "https://example.com", "7 Dec 2026")


class _MissingColumns(Exception):
    code = "PGRST204"


class _Client:
    """Fails the first write the way PostgREST does before migration 119 is applied."""

    def __init__(self):
        self.calls = []

    def table(self, name):
        self.name = name
        return self

    def upsert(self, rows, on_conflict=None, **_):
        self.calls.append((self.name, rows, on_conflict))
        return self

    def execute(self):
        if len(self.calls) == 1:
            raise _MissingColumns("Could not find the 'read_at' column of 'market_calendar_events' in the schema cache")


def test_the_nightly_seed_still_writes_before_the_columns_exist():
    repo = SupabaseRepository.__new__(SupabaseRepository)
    repo.client = _Client()
    rows = mc.macro_calendar_rows()
    assert repo.upsert_market_calendar_events(rows) == len(rows)
    (_, first, _), (table, retried, conflict) = repo.client.calls
    assert table == "market_calendar_events" and conflict == "event_id"
    assert "source_name" in first[0]
    for row in retried:
        assert not {"source_name", "source_url", "read_at"} & set(row)
    assert len(retried) == len(rows)
