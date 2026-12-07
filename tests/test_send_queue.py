"""The send queue: one claim per person, slot and date, missed slots left visible, off by default.

Every instant is absolute UTC and every zone explicit, so the results do not depend on the machine."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

import workers.stock_scanner.delivery_canary as dc
import workers.stock_scanner.send_queue as sq
from tests.test_delivery_canary import app as canary  # noqa: F401 - fixture
from tests.test_reader_guide import MORNING, app  # noqa: F401 - fixture
from workers.stock_scanner.notification_dispatch import DispatchResult

NOW = datetime(2026, 10, 6, 21, 35, tzinfo=timezone.utc)  # Wed 7 Oct 08:35 in Sydney
DAY = date(2026, 10, 7)
ENTRY = ("u1", "reader_guide", "morning", DAY)


class _Table:
    """Enough of PostgREST for the queue: filters apply to reads, updates and deletes alike."""

    def __init__(self, rows):
        self.rows, self.filters, self.action = rows, [], ("select", None)

    def select(self, *_a):
        return self

    def update(self, values):
        self.action = ("update", values)
        return self

    def delete(self):
        self.action = ("delete", None)
        return self

    def upsert(self, row, on_conflict, ignore_duplicates):
        self.action = ("upsert", (row, on_conflict.split(",")))
        return self

    def eq(self, column, value):
        self.filters.append(lambda r: r.get(column) == value)
        return self

    def lt(self, column, value):
        self.filters.append(lambda r: str(r.get(column)) < value)
        return self

    def limit(self, *_a):
        return self

    def execute(self):
        kind, value = self.action
        if kind == "upsert":
            row, key = value
            if not any(all(r[k] == row[k] for k in key) for r in self.rows):
                self.rows.append({"claimed_at": None, **row})
                return SimpleNamespace(data=[row])
            return SimpleNamespace(data=[])
        hit = [r for r in self.rows if all(f(r) for f in self.filters)]
        if kind == "update":
            for r in hit:
                r.update(value)
        if kind == "delete":
            for r in hit:
                self.rows.remove(r)
        return SimpleNamespace(data=[dict(r) for r in hit])


def _with_queue(client, rows):
    plain = client.table
    client.table = lambda name: _Table(rows) if name == "send_queue" else plain(name)


@pytest.fixture
def queued(monkeypatch):
    monkeypatch.setenv("ENABLE_SEND_QUEUE", "true")
    return []


def _queue(rows):
    return sq.SendQueue(SimpleNamespace(table=lambda name: _Table(rows)))


def test_off_by_default_and_without_its_table(monkeypatch):
    monkeypatch.delenv("ENABLE_SEND_QUEUE", raising=False)
    assert sq.open_queue(None) is None
    monkeypatch.setenv("ENABLE_SEND_QUEUE", "true")

    def broken(code):
        def table(_name):
            raise type("APIError", (RuntimeError,), {"code": code})("x")

        return SimpleNamespace(table=table)

    assert sq.open_queue(broken("PGRST205")) is None
    with pytest.raises(RuntimeError):
        sq.open_queue(broken("57014"))


def test_a_slot_is_claimed_once_until_its_holder_is_gone():
    rows: list[dict] = []
    queue = _queue(rows)
    queue.add(*ENTRY, NOW)
    queue.add(*ENTRY, NOW)
    assert len(rows) == 1
    assert queue.claim(*ENTRY, NOW) is True
    assert queue.claim(*ENTRY, NOW + timedelta(minutes=5)) is False
    assert queue.claim(*ENTRY, NOW + timedelta(minutes=31)) is True and rows[0]["attempts"] == 2
    queue.finish(*ENTRY, "sent", NOW)
    assert queue.claim(*ENTRY, NOW + timedelta(hours=2)) is False


def test_a_planned_slot_nobody_reached_is_marked_missed_and_a_changed_one_is_moved():
    rows: list[dict] = []
    queue = _queue(rows)
    queue.plan("u1", "reader_guide", {("morning", DAY): NOW, ("evening", DAY): NOW + timedelta(hours=10)}, NOW - timedelta(hours=1))
    queue.plan("u1", "reader_guide", {("morning", DAY): NOW}, NOW - timedelta(minutes=30))  # evening switched off
    assert [(r["slot"], r["status"]) for r in rows] == [("morning", "due")]
    assert queue.sweep("reader_guide", NOW + timedelta(hours=4), timedelta(hours=3)) == 1
    assert rows[0]["status"] == "missed"


def test_the_guide_goes_through_the_queue_and_a_second_runner_sends_nothing(app, queued):
    _with_queue(app.client, queued)
    assert app.run(MORNING) == 0
    mornings = {r["user_id"]: r["status"] for r in queued if r["slot"] == "morning" and r["slot_date"] == "2026-10-07"}
    assert mornings == {"u1": "sent", "u2": "sent", "watcher": "nothing"}
    app.db["notification_events"].clear()  # as if neither the history check nor the router could see it
    assert app.run(MORNING) == 0 and len(app.sent) == 2


def test_a_refused_send_is_tried_again_and_the_switch_off_leaves_no_rows(app, queued, monkeypatch):
    import workers.stock_scanner.reader_guide as rg

    _with_queue(app.client, queued)
    ok = rg.dispatch_notification
    monkeypatch.setattr(rg, "dispatch_notification", lambda *_a, **_k: DispatchResult(attempted=True, ok=False))
    assert app.run(MORNING) == 1
    assert [r["status"] for r in queued if r["user_id"] == "u1" and r["slot"] == "morning" and r["slot_date"] == "2026-10-07"] == ["due"]
    monkeypatch.setattr(rg, "dispatch_notification", ok)
    assert app.run(MORNING) == 0 and len(app.sent) == 2
    queued.clear()
    monkeypatch.setenv("ENABLE_SEND_QUEUE", "false")
    app.db["notification_events"].clear()
    assert app.run(MORNING) == 0 and len(app.sent) == 4 and queued == []


def test_the_canary_proves_the_queue_and_notices_a_missed_slot(canary, queued):
    repo = dc.SupabaseRepository(None)
    _with_queue(repo.client, queued)
    assert dc.run(NOW) == 0
    assert [(r["status"], r["attempts"]) for r in queued if r["slot"] == "morning" and r["slot_date"] == "2026-10-07"] == [("sent", 1)]
    assert dc.run(NOW + timedelta(days=1, hours=5)) == 1  # the evening and the next morning went by
