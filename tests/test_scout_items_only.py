"""The daytime scout run stores what the feeds say and does nothing else; the nightly pass keeps the rest."""
from __future__ import annotations

from types import SimpleNamespace

import pytest

from workers.scout import main as scout
from workers.scout.providers import demo_items


class _Repo:
    client = object()


@pytest.fixture
def feeds(monkeypatch):
    """One live source; every step the items-only run must not take raises."""
    monkeypatch.setattr(scout, "load_sources", lambda: [])
    monkeypatch.setattr(scout, "active_sources", lambda registry: [SimpleNamespace(id="s")])
    monkeypatch.setattr(scout, "gated_sources", lambda registry: [])
    monkeypatch.setattr(scout, "fetch_source", lambda source: demo_items())
    monkeypatch.setattr(scout, "load_attach_exceptions", lambda repo: frozenset())

    def forbidden(*args, **kwargs):
        raise AssertionError("a nightly-only step ran")

    for name in ("stamp_outcomes", "load_stoplist", "_prune_old_items", "_load_recent_unmapped", "cluster_unmapped",
                 "_file_ideas", "_record_run"):
        monkeypatch.setattr(scout, name, forbidden)
    stored: list = []
    monkeypatch.setattr(scout, "_persist_items", lambda repo, items, attachments: stored.extend(items) or len(items))
    return stored


def test_it_stores_the_items_and_nothing_else(feeds):
    summary = scout.run_scout_worker(None, _Repo(), items_only=True)
    assert summary["status"] == "ok"
    assert summary["items_persisted"] == len(feeds) > 0
    assert summary["ideas_filed"] == 0


def test_no_live_items_is_a_failed_run_and_stores_nothing(feeds, monkeypatch):
    monkeypatch.setattr(scout, "fetch_source", lambda source: [])
    summary = scout.run_scout_worker(None, _Repo(), items_only=True)
    assert summary["status"] == "failed"
    assert feeds == []


def test_a_rejected_write_is_a_failed_run(feeds, monkeypatch):
    monkeypatch.setattr(scout, "_persist_items", lambda *args: 0)
    assert scout.run_scout_worker(None, _Repo(), items_only=True)["status"] == "failed"


def test_the_workflow_runs_every_day_before_each_read_and_asks_for_items_only():
    from pathlib import Path

    text = (Path(__file__).parents[1] / ".github/workflows/daily-news.yml").read_text()
    for cron in ("40 19 * * *", "40 23 * * *", "40 5 * * *"):
        assert cron in text
    assert "SCOUT_ITEMS_ONLY: 'true'" in text
