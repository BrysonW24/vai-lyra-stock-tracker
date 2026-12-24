"""The daily count of stories by feed and theme: a feed that was not read is missing, never a quiet day."""

from __future__ import annotations

import re
from datetime import date, datetime, timezone
from pathlib import Path
from types import SimpleNamespace

import pytest

from workers.scout import main as scout
from workers.scout import theme_days as td
from workers.scout.providers import ScoutItem
from workers.scout.sources import load_sources

NASA, CISA, ROBOHUB = "rss-nasa-news-releases", "rss-cisa-advisories", "rss-robohub"
NOW = datetime(2026, 12, 24, 22, 5, tzinfo=timezone.utc)
ROOT = Path(__file__).parents[1]
LISTS = td.lists_version()


def item(source: str, published: str | None, title: str = "A story") -> ScoutItem:
    stamp = datetime.fromisoformat(published) if published else None
    return ScoutItem(id=f"{source}{published}{title}", source_id=source, source_kind="rss", url=None, title=title, summary="", published_at=stamp)


def stored(source: str, published: str, created: str, title: str = "A story") -> dict:
    # The shape PostgREST returns: an offset, and microseconds on created_at.
    return {"id": f"{source}{published}{title}", "source_id": source, "title": title, "summary": "",
            "published_at": f"{published}T09:00:00+00:00", "created_at": f"{created}T22:06:01.123456+00:00"}


class _Query:
    def __init__(self, client, table):
        self.client, self.table, self.tests, self.keys, self.bounds, self.write = client, table, [], [], None, None

    def select(self, columns):
        return self

    def eq(self, column, value):
        return self._where(lambda row: row.get(column) == value)

    def lt(self, column, value):
        return self._where(lambda row: row[column] < value)

    def gte(self, column, value):
        return self._where(lambda row: row[column] is not None and row[column] >= value)

    def in_(self, column, values):
        return self._where(lambda row: row[column] in values)

    def _where(self, test):
        self.tests.append(test)
        return self

    def order(self, column):
        self.keys.append(column)
        return self

    def range(self, start, end):
        self.bounds = (start, end + 1)
        return self

    def limit(self, count):
        self.bounds = (0, count)
        return self

    def upsert(self, rows, on_conflict, ignore_duplicates=False, returning=None):
        self.write = (rows, on_conflict.split(","), ignore_duplicates)
        return self

    def execute(self):
        if self.client.missing and self.table == td.TABLE:
            raise type("APIError", (Exception,), {"code": "PGRST205"})("no such table")
        held = self.client.tables[self.table]
        if self.write:
            rows, keys, keep = self.write
            for row in rows:
                old = next((r for r in held if all(r[k] == row[k] for k in keys)), None)
                if old is None:
                    held.append({"stories": None, "themes": {}, "lists": None, "recounted": False, **row})
                elif not keep:
                    old.update(row)
            return SimpleNamespace(data=[])
        rows = sorted((r for r in held if all(test(r) for test in self.tests)), key=lambda r: [r[k] for k in self.keys])
        return SimpleNamespace(data=rows[slice(*self.bounds)] if self.bounds else rows)


class _Client:
    def __init__(self, stories=(), days=(), missing=False):
        self.tables = {"scout_items": list(stories), td.TABLE: list(days)}
        self.missing = missing

    def table(self, name):
        return _Query(self, name)

    def day(self, day, source):
        return next((r for r in self.tables[td.TABLE] if (r["day"], r["source_id"]) == (day, source)), None)


def test_only_agreed_feeds_are_counted_and_each_is_a_real_one():
    feeds = {source.id for source in load_sources()}
    assert td.COUNTED <= feeds
    left_out = feeds - td.COUNTED
    assert len(left_out) == 17 and "api-finnhub-general" in left_out  # Finnhub and the 16 whose terms limit it
    assert {"rss-prnewswire-tech", "rss-google-news-critical-minerals", "rss-techcrunch"} <= left_out


def test_a_feed_that_failed_stopped_or_gives_no_dates_is_not_marked_read():
    items = [
        item(NASA, "2026-12-23T10:00:00+00:00"), item(NASA, "2026-12-24T01:00:00+11:00"),  # 23 Dec in UTC
        item(CISA, None), item(ROBOHUB, "2026-09-01T00:00:00+00:00"), item("rss-techcrunch", "2026-12-24T00:00:00+00:00"),
    ]
    assert td.newest_stories(items, date(2026, 12, 24)) == {NASA: date(2026, 12, 23)}


def test_a_daytime_run_marks_a_feed_read_and_does_not_count_or_undo_a_count():
    client = _Client()
    items = [item(NASA, "2026-12-24T10:00:00+00:00")]
    assert td.record(client, items, NOW, count=False, held_days=90) == 1
    assert client.day("2026-12-24", NASA)["stories"] is None  # read, not counted yet: not a zero
    client.day("2026-12-24", NASA).update(stories=4, lists=LISTS)
    td.record(client, items, NOW, count=False, held_days=90)
    assert client.day("2026-12-24", NASA)["stories"] == 4


def test_the_nightly_run_counts_the_week_by_theme_and_leaves_an_unread_day_missing():
    done = {"stories": 1, "themes": {}, "lists": LISTS, "recounted": False}
    client = _Client(
        stories=[
            stored(NASA, "2026-12-22", "2026-12-24", "NASA awards launch services contract for lunar lander"),
            stored(NASA, "2026-12-24", "2026-12-24", "A quiet note about a picnic"),
            stored(CISA, "2026-12-23", "2026-12-24"),  # CISA was not read on the 23rd
        ],
        days=[
            {"day": "2026-12-10", "source_id": NASA, "newest_on": "2026-12-10", **done},
            {"day": "2026-12-22", "source_id": NASA, "newest_on": "2026-12-22", **done, "stories": 0},
            {"day": "2026-12-23", "source_id": NASA, "newest_on": "2026-12-22", **done, "stories": None, "lists": None},
        ],
    )
    items = [item(NASA, "2026-12-24T09:00:00+00:00"), item(CISA, "2026-12-23T09:00:00+00:00")]
    assert td.record(client, items, NOW, count=True, held_days=90) == 4
    late = client.day("2026-12-22", NASA)
    assert late["stories"] == 1 and late["themes"] == {"space-economy": 1}  # it arrived two days late
    assert client.day("2026-12-23", NASA)["stories"] == 0  # read, and quiet
    assert client.day("2026-12-24", NASA) == {"day": "2026-12-24", "source_id": NASA, "newest_on": "2026-12-24",
                                              "stories": 1, "themes": {}, "lists": LISTS, "recounted": False}
    assert client.day("2026-12-23", CISA) is None  # missing, though a story from that day turned up
    assert client.day("2026-12-24", CISA)["stories"] == 0
    assert client.day("2026-12-10", NASA)["stories"] == 1  # past the week: left as it was


def test_the_first_count_goes_back_over_every_stored_story_and_only_days_proved_read_get_a_row():
    client = _Client(stories=[
        stored(NASA, "2026-10-20", "2026-10-20"), stored(NASA, "2026-10-21", "2026-10-22"), stored(NASA, "2026-10-22", "2026-10-22"),
        stored(NASA, "2026-09-01", "2026-09-30"),  # before what is still stored in full
        stored(ROBOHUB, "2026-08-01", "2026-12-21"),  # an old story listed late proves nothing about the feed
    ])
    td.record(client, [item(NASA, "2026-12-24T09:00:00+00:00")], NOW, count=True, held_days=90)
    assert {(r["day"], r["source_id"]): (r["stories"], r["recounted"]) for r in client.tables[td.TABLE]} == {
        ("2026-10-20", NASA): (1, True), ("2026-10-22", NASA): (1, True), ("2026-12-24", NASA): (0, False),
    }


def test_changed_lists_recount_what_is_stored_and_keeps_which_days_were_really_read():
    client = _Client(
        stories=[stored(NASA, "2026-12-01", "2026-12-01")],
        days=[{"day": "2026-12-01", "source_id": NASA, "newest_on": "2026-12-01", "stories": 9, "themes": {}, "lists": "2-before", "recounted": False}],
    )
    td.record(client, [item(NASA, "2026-12-24T09:00:00+00:00")], NOW, count=True, held_days=90)
    row = client.day("2026-12-01", NASA)
    assert (row["stories"], row["lists"], row["recounted"]) == (1, LISTS, False)


def test_the_version_moves_when_any_list_does(monkeypatch):
    seen = {LISTS, td.lists_version({("fusion-energy", "tritium")})}
    monkeypatch.setattr(td, "ORDINARY_PHRASES", (*td.ORDINARY_PHRASES, "Navy blue"))
    seen.add(td.lists_version())
    monkeypatch.setattr(td, "BROAD_COMPANIES", td.BROAD_COMPANIES - {"MSFT"})
    seen.add(td.lists_version())
    monkeypatch.setattr(td, "build_index", lambda: {"tokamak": frozenset({"fusion-energy"})})
    seen.add(td.lists_version())
    assert len(seen) == 5 and all(len(version) <= 40 for version in seen)


def test_a_table_not_applied_yet_is_said_and_any_other_fault_is_raised():
    items = [item(NASA, "2026-12-24T09:00:00+00:00")]
    assert "140" in td.record(_Client(missing=True), items, NOW, count=True, held_days=90)
    with pytest.raises(AttributeError):
        td.record(object(), items, NOW, count=True, held_days=90)
    assert td.record(object(), [item("rss-techcrunch", "2026-12-24T09:00:00+00:00")], NOW, count=True, held_days=90) == "no counted feed answered"


@pytest.mark.parametrize("items_only", [True, False])
def test_the_scout_run_records_what_answered_and_a_failed_count_turns_it_red(monkeypatch, items_only):
    monkeypatch.setattr(scout, "active_sources", lambda registry=None: [SimpleNamespace(id=NASA)])
    monkeypatch.setattr(scout, "fetch_source", lambda source: [item(NASA, "2026-12-24T09:00:00+00:00")])
    monkeypatch.setattr(scout, "_persist_items", lambda repo, items, attachments: len(items))
    monkeypatch.setattr(scout, "_load_recent_unmapped", lambda repo, days=14: [])
    calls = []
    monkeypatch.setattr(scout, "record_theme_days", lambda client, items, now, **how: calls.append((len(items), how["count"])) or 3)
    repo = SimpleNamespace(client=object())
    summary = scout.run_scout_worker(object(), repo, items_only=items_only)
    assert summary["status"] == "ok" and summary["theme_days"] == 3 and calls == [(1, not items_only)]

    def broken(*args, **how):
        raise RuntimeError("no room")

    monkeypatch.setattr(scout, "record_theme_days", broken)
    summary = scout.run_scout_worker(object(), repo, items_only=items_only)
    assert summary["status"] == "failed" and summary["items_persisted"] == 1


def test_the_table_keeps_numbers_only():
    sql = (ROOT / "supabase/migrations/140_scout_theme_days.sql").read_text()
    columns = re.findall(r"^  (\w+)\s+(?:date|text|integer|jsonb|smallint|boolean)", sql, re.M)
    assert columns == ["day", "source_id", "stories", "themes", "newest_on", "lists", "recounted"]
    assert "enable row level security" in sql and "create policy" not in sql
