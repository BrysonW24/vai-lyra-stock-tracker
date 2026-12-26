"""The daily count of stories by feed and theme: a feed that was not read is missing, never a quiet day."""

from __future__ import annotations

import copy
import logging
import re
from datetime import date, datetime, timedelta, timezone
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
        self.change = None

    def select(self, columns):
        return self

    def eq(self, column, value):
        return self._where(lambda row: row.get(column) == value)

    def lt(self, column, value):
        return self._where(lambda row: row[column] < value)

    def gte(self, column, value):
        return self._where(lambda row: row[column] is not None and row[column] >= value)

    def is_(self, column, value):
        assert value == "null"
        return self._where(lambda row: row[column] is None)

    def update(self, values, returning=None):
        self.change = values
        return self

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
            if self.table == td.STORY_FEEDS:  # the foreign key: a listing is of a story that is stored
                assert {row["story_id"] for row in rows} <= {story["id"] for story in self.client.tables["scout_items"]}
            for row in rows:
                old = next((r for r in held if all(r[k] == row[k] for k in keys)), None)
                if old is None:
                    held.append({"stories": None, "themes": {}, "lists": None, "recounted": False, **row})
                elif not keep:
                    old.update(row)
            return SimpleNamespace(data=[])
        if self.change:
            for row in held:
                if all(test(row) for test in self.tests):
                    row.update(self.change)
            return SimpleNamespace(data=[])
        rows = sorted((r for r in held if all(test(r) for test in self.tests)), key=lambda r: [r[k] for k in self.keys])
        return SimpleNamespace(data=rows[slice(*self.bounds)] if self.bounds else rows)


class _Client:
    def __init__(self, stories=(), days=(), missing=False):
        self.tables = {"scout_items": list(stories), td.TABLE: list(days), td.STORY_FEEDS: []}
        self.missing = missing

    def table(self, name):
        return _Query(self, name)

    def store(self, items, created):
        """What the scout does first: one row a story, under the first feed that has it in this run."""
        first = {i.id: i for i in reversed(items)}
        held = self.tables["scout_items"]
        for i in first.values():
            row = next((r for r in held if r["id"] == i.id), None)
            if row is None:
                held.append(row := {"id": i.id, "created_at": f"{created}T22:06:01.123456+00:00"})
            row.update(source_id=i.source_id, title=i.title, summary=i.summary, published_at=i.published_at.isoformat() if i.published_at else None)

    def day(self, day, source):
        return next((r for r in self.tables[td.TABLE] if (r["day"], r["source_id"]) == (day, source)), None)


def test_only_the_four_feeds_whose_terms_are_settled_are_counted():
    """Settle a feed's terms before adding it here: every other feed, a new one included, stays out."""
    assert td.COUNTED == {NASA, CISA, ROBOHUB, "rss-eia-today-in-energy"}
    assert td.COUNTED <= {source.id for source in load_sources()}
    assert td.ALL_FEEDS not in {source.id for source in load_sources()}


def test_a_feed_not_on_the_list_is_never_marked_listed_counted_or_recounted():
    other = "rss-cnbc-top-news"
    items = [item(NASA, "2026-12-24T09:00:00+00:00"), item(other, "2026-12-24T09:00:00+00:00")]
    old = {"day": "2026-12-23", "source_id": other, "newest_on": "2026-12-23", "stories": 7, "themes": {}, "lists": "2-before", "recounted": False}
    client = _Client(stories=[stored(other, "2026-12-01", "2026-12-01")], days=[old])
    client.store(items, "2026-12-24")
    td.record(client, items, NOW, count=True, held_days=90)
    assert {row["source_id"] for row in client.tables[td.STORY_FEEDS]} == {NASA}
    assert [row for row in client.tables[td.TABLE] if row["source_id"] == other] == [{**old}]
    assert client.day("2026-12-24", td.ALL_FEEDS)["stories"] == 1


def test_a_feed_that_failed_stopped_or_gives_no_dates_is_not_marked_read():
    items = [
        item(NASA, "2026-12-23T10:00:00+00:00"), item(NASA, "2026-12-24T01:00:00+11:00"),  # 23 Dec in UTC
        item(CISA, None), item(ROBOHUB, "2026-09-01T00:00:00+00:00"), item("rss-techcrunch", "2026-12-24T00:00:00+00:00"),
    ]
    assert td.newest_stories(items, date(2026, 12, 24)) == {NASA: date(2026, 12, 23)}


def test_a_daytime_run_marks_a_feed_read_and_does_not_count_or_undo_a_count():
    client = _Client()
    items = [item(NASA, "2026-12-24T10:00:00+00:00")]
    client.store(items, "2026-12-24")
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
            {"day": "2026-12-10", "source_id": td.ALL_FEEDS, "newest_on": "2026-12-10", **done},
            {"day": "2026-12-22", "source_id": NASA, "newest_on": "2026-12-22", **done, "stories": 0},
            {"day": "2026-12-23", "source_id": NASA, "newest_on": "2026-12-22", **done, "stories": None, "lists": None},
        ],
    )
    items = [item(NASA, "2026-12-24T09:00:00+00:00"), item(CISA, "2026-12-23T09:00:00+00:00")]
    client.store(items, "2026-12-24")
    assert td.record(client, items, NOW, count=True, held_days=90) == 7  # four feed-days and three days' totals
    late = client.day("2026-12-22", NASA)
    assert late["stories"] == 1 and late["themes"] == {"space-economy": 1}  # it arrived two days late
    assert client.day("2026-12-23", NASA)["stories"] == 0  # read, and quiet
    assert client.day("2026-12-24", NASA) == {"day": "2026-12-24", "source_id": NASA, "newest_on": "2026-12-24",
                                              "stories": 2, "themes": {}, "lists": LISTS, "recounted": False}
    assert client.day("2026-12-23", CISA) is None  # missing, though a story from that day turned up
    assert client.day("2026-12-24", CISA)["stories"] == 0
    assert client.day("2026-12-10", NASA)["stories"] == 1  # past the week: left as it was


def test_a_story_two_feeds_list_counts_for_each_and_once_in_the_total_whichever_holds_it():
    """Two nights: on the second the first feed has dropped the story, so it is stored again under the other feed."""
    def shared(source):
        return ScoutItem(id="shared", source_id=source, source_kind="rss", url=None, title="Tokamak passes first plasma test",
                         summary="", published_at=datetime(2026, 12, 22, 10, tzinfo=timezone.utc))

    client = _Client(days=[{"day": "2026-12-10", "source_id": NASA, "newest_on": "2026-12-10", "stories": 1, "themes": {}, "lists": LISTS, "recounted": False}])
    expected = {NASA: 1, ROBOHUB: 1, td.ALL_FEEDS: 1}
    for night, items in (
        (22, [shared(NASA), shared(ROBOHUB)]),
        (23, [item(NASA, "2026-12-23T09:00:00+00:00", "Another"), shared(ROBOHUB)]),
        (24, [item(NASA, "2026-12-23T09:00:00+00:00", "Another"), item(ROBOHUB, "2026-12-24T09:00:00+00:00")]),
    ):
        client.store(items, f"2026-12-{night}")
        td.record(client, items, datetime(2026, 12, night, 22, 5, tzinfo=timezone.utc), count=True, held_days=90)
        rows = {source: client.day("2026-12-22", source) for source in expected}
        assert {source: row["stories"] for source, row in rows.items()} == expected, night
        assert all(row["themes"] == {"fusion-energy": 1} for row in rows.values())
    assert client.tables["scout_items"][0]["source_id"] == ROBOHUB


def test_a_story_stored_under_a_feed_that_is_not_counted_still_counts_for_the_one_that_is():
    items = [ScoutItem(id="shared", source_id=source, source_kind="rss", url=None, title="A story", summary="",
                       published_at=datetime(2026, 12, 24, 9, tzinfo=timezone.utc)) for source in ("rss-techcrunch", NASA)]
    client = _Client()
    client.store(items, "2026-12-24")
    assert client.tables["scout_items"][0]["source_id"] == "rss-techcrunch"
    td.record(client, items, NOW, count=True, held_days=90)
    assert client.day("2026-12-24", NASA)["stories"] == 1


def test_the_cap_never_cuts_a_story_the_count_needs(monkeypatch):
    now = datetime.now(timezone.utc)
    items = [item("rss-techcrunch", (now - timedelta(hours=1)).isoformat(), f"Story {n}") for n in range(3)]
    needed = ScoutItem(id="needed", source_id=NASA, source_kind="rss", url=None, title="Late", summary="", published_at=now - timedelta(days=3))
    old = ScoutItem(id="old", source_id=NASA, source_kind="rss", url=None, title="Old", summary="", published_at=now - timedelta(days=20))
    monkeypatch.setattr(scout, "MAX_ITEMS_PER_RUN", 1)
    monkeypatch.setattr(scout, "active_sources", lambda registry=None: [SimpleNamespace(id=NASA)])
    monkeypatch.setattr(scout, "fetch_source", lambda source: [*items, needed, old])
    saved = []
    monkeypatch.setattr(scout, "_persist_items", lambda repo, rows, attachments: saved.extend(row.id for row in rows) or len(rows))
    monkeypatch.setattr(scout, "record_theme_days", lambda *args, **how: 1)
    assert scout.run_scout_worker(object(), SimpleNamespace(client=object()), items_only=True)["status"] == "ok"
    assert "needed" in saved and "old" not in saved and len(saved) == 2


def test_the_first_count_goes_back_over_every_stored_story_and_only_days_proved_read_get_a_row():
    client = _Client(stories=[
        stored(NASA, "2026-10-20", "2026-10-20"), stored(NASA, "2026-10-21", "2026-10-22"), stored(NASA, "2026-10-22", "2026-10-22"),
        stored(NASA, "2026-09-01", "2026-09-30"),  # before what is still stored in full
        stored(ROBOHUB, "2026-08-01", "2026-12-21"),  # an old story listed late proves nothing about the feed
    ])
    today = [item(NASA, "2026-12-24T09:00:00+00:00")]
    client.store(today, "2026-12-24")
    td.record(client, today, NOW, count=True, held_days=90)
    assert {(r["day"], r["source_id"]): (r["stories"], r["recounted"]) for r in client.tables[td.TABLE]} == {
        ("2026-10-20", NASA): (1, True), ("2026-10-22", NASA): (1, True), ("2026-12-24", NASA): (1, False),
        ("2026-10-20", td.ALL_FEEDS): (1, True), ("2026-10-22", td.ALL_FEEDS): (1, True), ("2026-12-24", td.ALL_FEEDS): (1, False),
    }


def test_changed_lists_recount_what_is_stored_and_keeps_which_days_were_really_read():
    client = _Client(
        stories=[stored(NASA, "2026-12-01", "2026-12-01")],
        days=[{"day": "2026-12-01", "source_id": NASA, "newest_on": "2026-12-01", "stories": 9, "themes": {}, "lists": "2-before", "recounted": False}],
    )
    today = [item(NASA, "2026-12-24T09:00:00+00:00")]
    client.store(today, "2026-12-24")
    td.record(client, today, NOW, count=True, held_days=90)
    row = client.day("2026-12-01", NASA)
    assert (row["stories"], row["lists"], row["recounted"]) == (1, LISTS, False)


def test_a_long_stop_is_made_good_and_a_saved_number_is_never_changed(caplog):
    caplog.set_level(logging.INFO)

    def row(day, source, stories):
        return {"day": day, "source_id": source, "newest_on": day, "stories": stories, "themes": {},
                "lists": None if stories is None else LISTS, "recounted": False}

    client = _Client(
        stories=[
            stored(CISA, "2026-12-07", "2026-12-07"),  # its day's total is saved without it
            stored(ROBOHUB, "2026-12-08", "2026-12-08"),  # its day has a saved row, and Robohub was not marked read
            stored(NASA, "2026-12-09", "2026-12-09"),  # its day was marked read and never counted
            stored(NASA, "2026-12-10", "2026-12-10", "NASA awards launch services contract for lunar lander"),
            stored(NASA, "2026-12-11", "2026-12-12"),  # read on the 12th; nothing says anyone read on the 11th
            stored(NASA, "2026-09-20", "2026-09-20"),  # further back than stories are kept
        ],
        days=[
            row("2026-12-07", NASA, 5), row("2026-12-07", td.ALL_FEEDS, 5), row("2026-12-07", CISA, None),
            row("2026-12-08", NASA, 3), row("2026-12-08", td.ALL_FEEDS, 3),
            row("2026-12-09", NASA, None), {**row("2026-12-09", CISA, None), "newest_on": "2026-12-05"},
        ],
    )
    saved = copy.deepcopy(client.tables[td.TABLE][:5])
    today = [item(NASA, "2026-12-24T09:00:00+00:00")]
    client.store(today, "2026-12-24")
    # Today and its total, the added day and its total, and the empty day's two counts and its total.
    assert td.record(client, today, NOW, count=True, held_days=90) == 7
    assert client.tables[td.TABLE][:5] == saved
    counts = {(r["day"], r["source_id"]): (r["stories"], r["recounted"]) for r in client.tables[td.TABLE][5:] if r["day"] < "2026-12-18"}
    assert counts == {
        ("2026-12-09", NASA): (1, False), ("2026-12-09", CISA): (0, False), ("2026-12-09", td.ALL_FEEDS): (1, False),
        ("2026-12-10", NASA): (1, True), ("2026-12-10", td.ALL_FEEDS): (1, True),
    }
    assert client.day("2026-12-10", NASA)["themes"] == {"space-economy": 1}
    assert client.day("2026-12-09", CISA)["lists"] == LISTS  # the table refuses a count without its lists
    assert "days added 1 (2026-12-10); empty counts filled 2; days finished with their total 1 (2026-12-09); days left missing 79" in caplog.text
    assert "empty counts left 1" in caplog.text
    # The next night finds nothing more to do, and changes nothing.
    before = copy.deepcopy(client.tables[td.TABLE])
    assert td.record(client, today, NOW, count=True, held_days=90) == 2
    assert client.tables[td.TABLE] == before


def test_a_saved_nought_is_kept_and_a_day_whose_stories_are_gone_stays_empty(caplog):
    caplog.set_level(logging.INFO)

    def row(day, source, stories, newest):
        return {"day": day, "source_id": source, "newest_on": newest, "stories": stories, "themes": {},
                "lists": None if stories is None else LISTS, "recounted": False}

    client = _Client(
        stories=[
            stored(CISA, "2026-12-07", "2026-12-20"),  # turned up after its feed's nought was saved
            stored(NASA, "2026-12-08", "2026-12-08"),
            stored(NASA, "2026-12-09", "2026-12-09"),
        ],
        days=[
            row("2026-12-07", CISA, 0, "2026-12-01"), row("2026-12-07", td.ALL_FEEDS, 0, "2026-12-01"),
            row("2026-12-08", NASA, None, "2026-12-08"), row("2026-12-08", CISA, 0, "2026-12-01"),
            # CISA had a story on the 9th and none is stored now: NASA's count could be made, the day's total could not.
            row("2026-12-09", NASA, None, "2026-12-09"), row("2026-12-09", CISA, None, "2026-12-09"),
            row("2026-09-01", NASA, None, "2026-09-01"),  # its stories were deleted long ago
        ],
    )
    td.add_missed_days(client, date(2026, 12, 24), held_days=90)
    assert client.day("2026-12-07", CISA)["stories"] == 0 and client.day("2026-12-07", td.ALL_FEEDS)["stories"] == 0
    assert client.day("2026-12-08", NASA)["stories"] == 1 and client.day("2026-12-08", td.ALL_FEEDS)["stories"] == 1
    assert client.day("2026-12-08", CISA)["stories"] == 0
    assert all(client.day(*key)["stories"] is None for key in (("2026-12-09", NASA), ("2026-12-09", CISA), ("2026-09-01", NASA)))
    assert client.day("2026-12-09", td.ALL_FEEDS) is None
    assert "empty counts filled 1; days finished with their total 1 (2026-12-08)" in caplog.text and "empty counts left 3" in caplog.text


def test_a_fill_cut_short_before_the_total_is_finished_the_next_night(monkeypatch, caplog):
    caplog.set_level(logging.INFO)
    empty = {"stories": None, "themes": {}, "lists": None, "recounted": False}
    client = _Client(
        stories=[stored(NASA, day, day) for day in ("2026-12-09", "2026-12-10")],
        days=[{**empty, "day": day, "source_id": NASA, "newest_on": day} for day in ("2026-12-09", "2026-12-10")],
    )
    with monkeypatch.context() as broken:
        broken.setattr(_Query, "upsert", lambda *args, **how: (_ for _ in ()).throw(RuntimeError("cut off")))
        with pytest.raises(RuntimeError):
            td.add_missed_days(client, date(2026, 12, 24), held_days=90)
    assert client.day("2026-12-09", NASA)["stories"] == 1 and client.day("2026-12-09", td.ALL_FEEDS) is None
    assert td.add_missed_days(client, date(2026, 12, 24), held_days=90) == 2
    assert [client.day(day, td.ALL_FEEDS)["stories"] for day in ("2026-12-09", "2026-12-10")] == [1, 1]
    assert [client.day(day, NASA)["stories"] for day in ("2026-12-09", "2026-12-10")] == [1, 1]
    assert "empty counts filled 0; days finished with their total 2 (2026-12-09, 2026-12-10)" in caplog.text


def test_a_count_saved_while_the_empty_ones_are_filled_is_left_as_it_is(monkeypatch):
    empty = {"newest_on": "2026-12-09", "stories": None, "themes": {}, "lists": None, "recounted": False}
    client = _Client(
        stories=[stored(NASA, "2026-12-09", "2026-12-09")],
        days=[{**empty, "day": "2026-12-09", "source_id": NASA}],
    )
    read_stories = td.stored_stories

    def meanwhile(*args):
        client.day("2026-12-09", NASA).update(stories=8, lists="2-other")
        return read_stories(*args)

    monkeypatch.setattr(td, "stored_stories", meanwhile)
    td.add_missed_days(client, date(2026, 12, 24), held_days=90)
    assert (client.day("2026-12-09", NASA)["stories"], client.day("2026-12-09", NASA)["lists"]) == (8, "2-other")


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
    monkeypatch.setattr(scout, "record_company_days", lambda client, today, **how: 0)  # its own tests: test_scout_company_days.py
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
    assert columns == ["day", "source_id", "stories", "themes", "newest_on", "lists", "recounted", "story_id", "source_id"]
    assert sql.count("enable row level security") == 2
    assert "enable row level security" in sql and "create policy" not in sql
