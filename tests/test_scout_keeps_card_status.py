"""A scout card the operator already decided keeps its status when the worker files it again.

The fake table applies an upsert the way Postgres does for `on conflict (dedupe_key) do update`:
a new row takes the column defaults (status 'open', migration 038), and an existing row has only
the columns the payload names overwritten. A payload that names status therefore resets the card,
which is what this file pins against.
"""

from __future__ import annotations

import pytest

from workers.scout import gapminer
from workers.scout import main as scout_main
from workers.scout.cluster import IdeaCandidate

COLUMN_DEFAULTS = {"status": "open"}


class _Result:
    def __init__(self, data):
        self.data = data


class _Table:
    def __init__(self, db, name):
        self._db, self._name = db, name
        self._op, self._payload, self._on_conflict, self._range = "select", None, None, None

    def select(self, *a, **k):
        return self

    def eq(self, *a):
        return self

    def gte(self, *a):
        return self

    def order(self, *a, **k):
        return self

    def limit(self, n):
        return self

    def range(self, start, end):
        self._range = (start, end)
        return self

    def upsert(self, record, on_conflict=None, **k):
        self._op, self._payload, self._on_conflict = "upsert", record, on_conflict
        return self

    def execute(self):
        if self._op == "select":
            rows = self._db.reads.get(self._name, [])
            start, end = self._range or (0, len(rows) - 1)
            return _Result(rows[start:end + 1])
        cards = self._db.cards
        key = self._payload[self._on_conflict]
        if key in cards:
            cards[key].update(self._payload)
        else:
            cards[key] = {**COLUMN_DEFAULTS, **self._payload}
        return _Result(None)


class _Db:
    def __init__(self, cards=None, reads=None):
        self.cards = {key: dict(row) for key, row in (cards or {}).items()}
        self.reads = reads or {}

    def table(self, name):
        return _Table(self, name)


class _Repo:
    def __init__(self, cards=None, reads=None):
        self.client = _Db(cards, reads)


def _candidate(key: str, confidence: int) -> IdeaCandidate:
    return IdeaCandidate(
        dedupe_key=key,
        title="Emerging signal: Test Entity",
        description="d",
        confidence=confidence,
        evidence=({"itemId": "i1", "title": "t1", "url": None, "sourceId": "s", "publishedAt": None},),
    )


def _decided(key: str, status: str) -> dict:
    return {key: {"dedupe_key": key, "status": status, "confidence": 40, "evidence": [], "stamped_at": "2026-12-01T00:00:00+00:00"}}


@pytest.mark.parametrize("status", ["planned", "in_progress", "shipped", "declined"])
def test_a_decided_news_card_keeps_its_status_and_refreshes_its_evidence(status):
    key = "scout-vertical-test-entity"
    repo = _Repo(_decided(key, status))
    assert scout_main._file_ideas(repo, [_candidate(key, 77)]) == 1
    card = repo.client.cards[key]
    assert card["status"] == status
    assert card["confidence"] == 77
    assert card["evidence"][0]["itemId"] == "i1"
    assert card["stamped_at"] == "2026-12-01T00:00:00+00:00"


def test_a_new_news_card_starts_open():
    repo = _Repo()
    assert scout_main._file_ideas(repo, [_candidate("scout-vertical-new-entity", 60)]) == 1
    assert repo.client.cards["scout-vertical-new-entity"]["status"] == "open"


def _turns(entity: str) -> list[dict]:
    return [{"user_id": f"u{i % 3}", "content": f"What do you think about {entity} lately?"} for i in range(4)]


@pytest.fixture
def unmapped(monkeypatch):
    monkeypatch.setattr(gapminer, "attach", lambda *a, **k: type("A", (), {"unmapped": True})())


@pytest.mark.parametrize("status", ["planned", "shipped", "declined"])
def test_a_decided_gap_card_keeps_its_status_and_refreshes_its_counts(unmapped, status):
    key = "scout-gap-orbital-solar-arrays"
    repo = _Repo(_decided(key, status), {"chat_turns": _turns("Orbital Solar Arrays")})
    assert gapminer.mine_content_gaps(repo) == 1
    card = repo.client.cards[key]
    assert card["status"] == status
    assert card["confidence"] != 40
    assert card["evidence"]
    assert card["stamped_at"] == "2026-12-01T00:00:00+00:00"


def test_a_new_gap_card_starts_open(unmapped):
    repo = _Repo(reads={"chat_turns": _turns("Orbital Solar Arrays")})
    assert gapminer.mine_content_gaps(repo) == 1
    assert repo.client.cards["scout-gap-orbital-solar-arrays"]["status"] == "open"
