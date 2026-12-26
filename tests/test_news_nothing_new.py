"""Two reads of the news an hour apart can find the same stories. That is nothing new, and a pass. A database that refuses
the stories, or takes them and does not have them, is still a failure."""

from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

from workers.intelligence_worker import main as intelligence_main
from workers.intelligence_worker.news_provider import NewsItem
from workers.stock_scanner import config
from workers.stock_scanner.models import Ticker


class _Query:
    """One question to the database below, answered when it is executed."""

    def __init__(self, database, name):
        self.database, self.name, self.rows, self.asked = database, name, None, {}

    def upsert(self, rows, *, on_conflict, ignore_duplicates=False):
        self.rows, self.key, self.ignore = rows, on_conflict.split(","), ignore_duplicates
        return self

    def select(self, _columns):
        return self

    def eq(self, column, value):
        self.asked[column] = value
        return self

    def limit(self, _count):
        return self

    def execute(self):
        doing = "read" if self.rows is None else "write"
        if (doing, self.name) in self.database.refuses:
            raise RuntimeError("57014 statement timeout")
        stored = self.database.tables.setdefault(self.name, [])
        if self.rows is None:
            self.database.looked_up.append(self.asked)
            return SimpleNamespace(data=[row for row in stored if all(row[key] == value for key, value in self.asked.items())])
        if self.name in self.database.drops:
            return SimpleNamespace(data=[])
        # As Postgres answers "on conflict do nothing": only the rows it added.
        have = {tuple(row[key] for key in self.key) for row in stored}
        added = [row for row in self.rows if not self.ignore or tuple(row[key] for key in self.key) not in have]
        stored.extend(added)
        return SimpleNamespace(data=added)


class _Database:
    def __init__(self):
        self.tables, self.refuses, self.drops, self.looked_up = {}, set(), set(), []

    def table(self, name):
        return _Query(self, name)


class _Repo:
    enabled = True

    def __init__(self, client):
        self.client = client

    def load_active_tickers(self):
        return [Ticker(symbol="NVDA")]


def story(number):
    return NewsItem(
        symbol="NVDA", headline=f"NVDA raised to conviction buy on datacentre demand, part {number}", summary="NVDA orders at capacity.",
        source="Reuters", source_domain="reuters.com", category="Analyst upgrade",
        published_at=datetime(2026, 12, 24, number // 60, number % 60, tzinfo=timezone.utc), url="https://reuters.com/x",
    )


@pytest.fixture
def read(monkeypatch):
    """Reads the news once. `stories` is how many the live source has."""
    monkeypatch.delenv("ENABLE_NEWS_TAG_SNAPSHOT", raising=False)

    def run(database, stories=3):
        source = SimpleNamespace(is_live=True, fetch_company_news=lambda _symbol, days=7: [story(number) for number in range(stories)])
        monkeypatch.setattr(intelligence_main, "create_news_provider", lambda: source)
        return intelligence_main.run_intelligence_worker(None, _Repo(database))

    return run


def test_the_same_stories_again_is_nothing_new_and_a_pass(read, caplog) -> None:
    database = _Database()
    assert read(database)["news_items_persisted"] == 3
    assert database.looked_up == []  # nothing to check when stories were added

    caplog.set_level("INFO")
    again = read(database)

    assert (again["status"], again["news_items_persisted"], again["error"]) == ("success", 0, None)
    assert "Nothing new: the database already has every story in this read. The newest was published at 2026-12-24T00:02:00+00:00" in caplog.text
    assert "rejected" not in caplog.text


def test_nothing_new_leaves_the_scheduled_job_green_and_a_refusal_does_not(read, monkeypatch) -> None:
    database = _Database()
    read(database)
    monkeypatch.setattr(config, "load_settings", lambda: None)
    monkeypatch.setattr(intelligence_main, "SupabaseRepository", lambda _settings: _Repo(database))
    monkeypatch.setattr(intelligence_main, "skip_without_key", lambda *_: False)

    intelligence_main.main()  # must not raise

    database.refuses.add(("write", "news_items"))
    with pytest.raises(SystemExit, match="persisted 0"):
        intelligence_main.main()


def test_one_new_story_among_old_ones_is_counted(read) -> None:
    database = _Database()
    read(database, stories=3)
    assert read(database, stories=4)["news_items_persisted"] == 1


@pytest.mark.parametrize("table", ["news_items", "ticker_news_map"])
def test_a_refused_write_fails_even_when_every_story_is_already_there(read, table) -> None:
    database = _Database()
    read(database)
    database.refuses.add(("write", table))

    summary = read(database)

    assert summary["status"] == "failed"
    assert "persisted 0" in summary["error"] and table in summary["error"] and "57014" in summary["error"]


def test_stories_taken_and_not_kept_fail(read) -> None:
    """The write is accepted, nothing is added and the story is not there: a rule on the table could do this."""
    database = _Database()
    database.drops.add("news_items")

    summary = read(database)

    assert summary["status"] == "failed"
    assert "accepted the stories but does not have them" in summary["error"]


def test_not_being_able_to_check_fails(read) -> None:
    database = _Database()
    read(database)
    database.refuses.add(("read", "news_items"))

    summary = read(database)

    assert summary["status"] == "failed" and "could not check" in summary["error"]


def test_no_database_connection_fails(read) -> None:
    summary = read(None)
    assert summary["status"] == "failed" and "no database connection" in summary["error"]


def test_the_newest_story_of_each_write_is_looked_up(read) -> None:
    database = _Database()
    read(database, stories=450)

    assert read(database, stories=450)["status"] == "success"
    # 450 stories go in writes of 200, 200 and 50.
    assert [asked["headline"].rsplit(" ", 1)[1] for asked in database.looked_up] == ["199", "399", "449"]
