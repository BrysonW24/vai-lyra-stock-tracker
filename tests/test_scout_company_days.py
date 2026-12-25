"""The daily count of stories that name a company: only days a feed was read and counted, and never a guess at a name."""

from __future__ import annotations

from datetime import date, datetime, timezone

import pytest

from tests.test_scout_theme_days import CISA, NASA, _Client, item, stored
from workers.scout import company_days as cd
from workers.scout import main as scout
from workers.scout import theme_days as td

NOW = datetime(2026, 12, 24, 22, 5, tzinfo=timezone.utc)
TODAY = date(2026, 12, 24)


class Client(_Client):
    """The theme count's stand-in for the database, with the two tables of migration 150 (or without them)."""

    def __init__(self, stories=(), days=(), applied=True):
        super().__init__(stories, days)
        if applied:
            self.tables |= {cd.TABLE: [], cd.STORIES: []}

    def table(self, name):
        if name not in self.tables:
            raise type("APIError", (Exception,), {"code": "PGRST205"})("no such table")
        return super().table(name)

    def company_day(self, day, source):
        return next((r["companies"] for r in self.tables[cd.TABLE] if (r["day"], r["source_id"]) == (day, source)), None)


def counted(day: str, source: str, stories: int | None = 0) -> dict:
    return {"day": day, "source_id": source, "newest_on": day, "stories": stories, "themes": {},
            "lists": None if stories is None else "v", "recounted": False}


def test_a_story_counts_for_the_companies_its_headline_or_opening_names():
    assert cd.named("Rocket Lab wins a launch contract", "") == ("RKLB",)
    assert cd.named("Two vendors release security updates", "Fortinet and Palo Alto Networks published fixes.") == ("FTNT", "PANW")
    assert cd.named("Markets today", "Shares of $OKLO and IONQ rose.") == ("IONQ", "OKLO")
    # Named once, counted once, however often the story says it.
    assert cd.named("Okta: what Okta said about Okta", "Okta") == ("OKTA",)
    # Past the opening of a long summary a name is a passing mention.
    assert cd.named("A long report", "x" * cd.SUMMARY_CHARS + " Fortinet") == ()


def test_an_everyday_word_or_a_place_never_counts_for_a_company():
    for title in (
        "International partners agree a new standard",
        "Texas grid operator warns of a cold snap",
        "Taiwan reports a record quarter for exports",
        "A new satellite Constellation reaches orbit",
        "Arm yourself against phishing this season",
        "Quantum Computing explained in five charts",
        "Southern states see higher fuel prices",
        "NASA maps the burn scar left by the Eaton Fire",
        "Smoke from the Eaton fire seen from orbit",
    ):
        assert cd.named(title, "") == (), title
    assert cd.named("IBM and Texas Instruments open a lab; TSMC and Constellation Energy join", "") == ("CEG", "IBM", "TSM", "TXN")
    # The company is still counted where a story is about it, and in a story that has both.
    assert cd.named("Eaton opens a switchgear plant", "") == ("ETN",)
    assert cd.named("After the Eaton Fire, Eaton restores power equipment", "") == ("ETN",)


def test_a_company_is_counted_by_the_name_a_feed_prints_not_only_its_parents():
    assert cd.named("Google patches a flaw in Chrome under active attack", "") == ("GOOGL",)
    assert cd.named("Alphabet reports its quarter", "") == ("GOOGL",)
    assert cd.named("Google and Alphabet", "") == ("GOOGL",)


def test_a_law_firms_advert_and_a_name_listed_outside_the_us_count_for_nobody():
    assert cd.named("Shareholder alert: class action filed against CrowdStrike", "") == ()
    assert all("." not in symbol for symbol in cd.company_names())
    assert "AI.PA" not in cd.company_names() and "MSFT" in cd.company_names()


def test_the_week_is_counted_by_company_for_each_feed_and_once_in_the_total():
    client = Client(
        stories=[
            stored(CISA, "2026-12-23", "2026-12-23", "Fortinet releases a security update"),
            stored(CISA, "2026-12-23", "2026-12-23", "Fortinet and Okta publish advisories"),
            stored(NASA, "2026-12-23", "2026-12-23", "Rocket Lab to launch a science mission"),
            stored(NASA, "2026-12-24", "2026-12-24", "A quiet note about a picnic"),
            stored(NASA, "2026-12-22", "2026-12-24", "Rocket Lab story from a day NASA was not read"),
        ],
        days=[counted("2026-12-23", CISA, 2), counted("2026-12-23", NASA, 1), counted("2026-12-23", td.ALL_FEEDS, 3),
              counted("2026-12-24", NASA, 1), counted("2026-12-24", td.ALL_FEEDS, 1),
              counted("2026-12-24", CISA, None)],  # marked read today, not counted yet
    )
    assert cd.record(client, TODAY, held_days=90) == 5
    assert client.company_day("2026-12-23", CISA) == {"FTNT": 2, "OKTA": 1}
    assert client.company_day("2026-12-23", NASA) == {"RKLB": 1}
    assert client.company_day("2026-12-23", td.ALL_FEEDS) == {"FTNT": 2, "OKTA": 1, "RKLB": 1}
    # Read and counted, and no company named: an empty count, which is not the same as no row.
    assert client.company_day("2026-12-24", NASA) == {}
    # A day the feed was not read, or not counted yet, has no row: missing, never quiet.
    assert client.company_day("2026-12-22", NASA) is None and client.company_day("2026-12-24", CISA) is None
    told = {row["story_id"]: row["symbols"] for row in client.tables[cd.STORIES]}
    assert sorted(told.values()) == [[], ["FTNT"], ["FTNT", "OKTA"], ["RKLB"]]  # the uncounted day's story is not listed


def test_a_story_two_feeds_list_counts_for_each_and_once_in_the_total():
    story = stored(NASA, "2026-12-23", "2026-12-23", "Rocket Lab and a robot arm")
    client = Client(stories=[story], days=[counted("2026-12-23", NASA, 1), counted("2026-12-23", "rss-robohub", 1), counted("2026-12-23", td.ALL_FEEDS, 1)])
    client.tables[td.STORY_FEEDS].append({"story_id": story["id"], "source_id": "rss-robohub"})
    cd.record(client, TODAY, held_days=90)
    assert [client.company_day("2026-12-23", source) for source in (NASA, "rss-robohub", td.ALL_FEEDS)] == [{"RKLB": 1}] * 3


def test_the_first_night_and_a_changed_list_go_back_over_every_stored_story(monkeypatch):
    old = stored(CISA, "2026-11-02", "2026-11-02", "Fortinet releases a security update")
    client = Client(stories=[old], days=[counted("2026-11-02", CISA, 1), counted("2026-11-02", td.ALL_FEEDS, 1), counted("2026-12-24", td.ALL_FEEDS, 0)])
    assert cd.record(client, TODAY, held_days=90) == 3
    assert client.company_day("2026-11-02", CISA) == {"FTNT": 1}
    # The next night only the last week is counted again: the old day is left as it was.
    client.tables["scout_items"].clear()
    assert cd.record(client, TODAY, held_days=90) == 1
    assert client.company_day("2026-11-02", CISA) == {"FTNT": 1}
    # A changed list of names counts everything again, so two lists are never added together.
    before = cd.version()
    monkeypatch.setattr(cd, "OWN_NAMES", {**cd.OWN_NAMES, "FTNT": ("Fortinet Inc",)})
    cd.company_names.cache_clear()
    try:
        assert cd.version() != before
        assert cd.record(client, TODAY, held_days=90) == 3
        assert client.company_day("2026-11-02", CISA) == {}
        assert {row["lists"] for row in client.tables[cd.TABLE]} == {cd.version()}
    finally:
        cd.company_names.cache_clear()


def test_days_the_count_by_company_missed_are_added_and_a_saved_day_is_left_as_it_was(caplog):
    caplog.set_level("INFO")
    client = Client(
        stories=[
            stored(CISA, "2026-12-08", "2026-12-08", "Okta publishes an advisory"),
            stored(CISA, "2026-12-10", "2026-12-10", "Fortinet releases a security update"),
            stored(CISA, "2026-12-12", "2026-12-12", "Okta publishes another advisory"),
        ],
        days=[
            counted("2026-12-08", CISA, 1), counted("2026-12-08", td.ALL_FEEDS, 1),
            counted("2026-12-10", CISA, 1), counted("2026-12-10", td.ALL_FEEDS, 1),
            counted("2026-12-12", CISA, None),  # read, never counted by theme
            counted("2026-12-24", td.ALL_FEEDS, 0),
        ],
    )
    client.tables[cd.TABLE] += [
        {"day": "2026-12-08", "source_id": source, "companies": {"FTNT": 9}, "lists": cd.version()} for source in (CISA, td.ALL_FEEDS)
    ]
    assert cd.record(client, TODAY, held_days=90) == 3
    assert client.company_day("2026-12-10", CISA) == client.company_day("2026-12-10", td.ALL_FEEDS) == {"FTNT": 1}
    assert client.company_day("2026-12-08", CISA) == {"FTNT": 9}
    assert client.company_day("2026-12-12", CISA) is None
    assert [row["symbols"] for row in client.tables[cd.STORIES]] == [["FTNT"]]
    assert "added 1 (2026-12-10); left missing 81" in caplog.text
    assert cd.record(client, TODAY, held_days=90) == 1  # nothing left to add


def test_ten_days_with_the_nightly_stopped_and_the_daytime_runs_going_are_made_good_in_both_counts():
    client = Client(days=[{**counted("2026-12-07", source), "lists": td.lists_version()} for source in (NASA, td.ALL_FEEDS)])
    client.tables[cd.TABLE] += [{"day": "2026-12-07", "source_id": source, "companies": {}, "lists": cd.version()} for source in (NASA, td.ALL_FEEDS)]
    missed = [f"2026-12-{day:02}" for day in range(8, 18)]
    for day in missed:
        items = [item(NASA, f"{day}T03:00:00+00:00", "Rocket Lab wins a launch contract")]
        client.store(items, day)
        td.record(client, items, datetime.fromisoformat(f"{day}T05:40:00+00:00"), count=False, held_days=90)
    assert all(client.day(day, NASA)["stories"] is None for day in missed)
    tonight = [item(NASA, "2026-12-24T09:00:00+00:00")]
    client.store(tonight, "2026-12-24")
    td.record(client, tonight, NOW, count=True, held_days=90)
    cd.record(client, TODAY, held_days=90)
    for source in (NASA, td.ALL_FEEDS):
        assert [client.day(day, source)["stories"] for day in missed] == [1] * 10
        assert [client.company_day(day, source) for day in missed] == [{"RKLB": 1}] * 10


def test_a_missed_day_whose_stories_are_not_all_stored_is_left_out(caplog):
    caplog.set_level("INFO")
    client = Client(
        stories=[stored(CISA, "2026-12-10", "2026-12-10", "Fortinet releases a security update")],
        days=[counted("2026-12-10", CISA, 2), counted("2026-12-10", td.ALL_FEEDS, 2)],  # two were counted, one is left
    )
    assert cd.add_missed_days(client, TODAY, held_days=90, lists=cd.version()) == 0
    assert client.tables[cd.TABLE] == [] and client.tables[cd.STORIES] == []
    assert "added 0 (none)" in caplog.text and "left out 1" in caplog.text


def test_tables_not_applied_yet_are_said_and_any_other_fault_is_raised():
    assert cd.MIGRATION in cd.record(Client(applied=False), TODAY, held_days=90)
    with pytest.raises(AttributeError):
        cd.record(object(), TODAY, held_days=90)


def test_the_nightly_run_counts_by_company_after_the_themes_and_a_daytime_run_does_not(monkeypatch):
    from types import SimpleNamespace

    monkeypatch.setattr(scout, "active_sources", lambda registry=None: [SimpleNamespace(id=NASA)])
    monkeypatch.setattr(scout, "fetch_source", lambda source: [item(NASA, "2026-12-24T09:00:00+00:00")])
    monkeypatch.setattr(scout, "_persist_items", lambda repo, items, attachments: len(items))
    monkeypatch.setattr(scout, "_load_recent_unmapped", lambda repo, days=14: [])
    order = []
    monkeypatch.setattr(scout, "record_theme_days", lambda client, items, now, **how: order.append("themes") or 3)
    monkeypatch.setattr(scout, "record_company_days", lambda client, today, **how: order.append("companies") or 5)
    repo = SimpleNamespace(client=object())
    assert scout.run_scout_worker(object(), repo, items_only=True)["company_days"] == 0 and order == ["themes"]
    summary = scout.run_scout_worker(object(), repo, items_only=False)
    assert summary["company_days"] == 5 and order == ["themes", "themes", "companies"]



def test_a_count_by_company_that_fails_never_fails_the_scout_run_and_the_summary_says_so(monkeypatch, caplog):
    from types import SimpleNamespace

    monkeypatch.setattr(scout, "active_sources", lambda registry=None: [SimpleNamespace(id=NASA)])
    monkeypatch.setattr(scout, "fetch_source", lambda source: [item(NASA, "2026-12-24T09:00:00+00:00")])
    monkeypatch.setattr(scout, "_persist_items", lambda repo, items, attachments: len(items))
    monkeypatch.setattr(scout, "_load_recent_unmapped", lambda repo, days=14: [])
    monkeypatch.setattr(scout, "record_theme_days", lambda client, items, now, **how: 3)

    def broken(*args, **how):
        raise RuntimeError("no room")

    monkeypatch.setattr(scout, "record_company_days", broken)
    summary = scout.run_scout_worker(object(), SimpleNamespace(client=object()), items_only=False)
    assert summary["status"] == "ok" and summary["error"] is None
    assert summary["theme_days"] == 3 and summary["company_days"] == "failed: RuntimeError"
    assert any("count by company failed" in record.message for record in caplog.records)

    # The real step on a client it cannot use at all (no tables): the same, with nothing swapped in for it.
    monkeypatch.undo()
    monkeypatch.setattr(scout, "active_sources", lambda registry=None: [SimpleNamespace(id=NASA)])
    monkeypatch.setattr(scout, "fetch_source", lambda source: [item(NASA, "2026-12-24T09:00:00+00:00")])
    monkeypatch.setattr(scout, "_persist_items", lambda repo, items, attachments: len(items))
    monkeypatch.setattr(scout, "_load_recent_unmapped", lambda repo, days=14: [])
    monkeypatch.setattr(scout, "record_theme_days", lambda client, items, now, **how: 3)
    summary = scout.run_scout_worker(object(), SimpleNamespace(client=object()), items_only=False)
    assert summary["status"] == "ok" and summary["company_days"] == "failed: AttributeError"


def test_the_tables_keep_numbers_and_symbols_only_and_have_no_policy():
    from pathlib import Path

    sql = (Path(__file__).parents[1] / "supabase/migrations/150_scout_company_days.sql").read_text()
    assert sql.count("create table if not exists") == 2 and sql.count("enable row level security") == 2
    assert "create policy" not in sql and "alter table public.scout_theme_days" not in sql and "drop " not in sql.lower()
    assert not {"title", "url", "summary"} & set(__import__("re").findall(r"^  (\w+)\s", sql, __import__("re").M))

