"""The delivery canary: off by default, only a plain test account, and each stage read back.

Every instant is absolute UTC and every zone explicit, so the results do not depend on the machine."""

from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

import workers.stock_scanner.delivery_canary as dc
from tests.test_daily_read import _settings
from workers.stock_scanner.notification_dispatch import DispatchResult

MORNING = datetime(2026, 10, 6, 21, 35, tzinfo=timezone.utc)  # Wed 7 Oct 08:35 in Sydney
MIDDAY = datetime(2026, 10, 7, 2, 0, tzinfo=timezone.utc)


class _Query:
    def __init__(self, db, table):
        self.db, self.table, self.filters, self.row = db, table, {}, None

    def select(self, *_a, **_k):
        return self

    def eq(self, column, value):
        self.filters[column] = value
        return self

    def limit(self, *_a):
        return self

    def insert(self, row, **_k):
        self.row = row
        return self

    def execute(self):
        if self.row is not None:
            self.db.setdefault(self.table, []).append(self.row)
            return SimpleNamespace(data=[self.row])
        return SimpleNamespace(data=[r for r in self.db.get(self.table, []) if all(r.get(k, v) == v for k, v in self.filters.items())])


@pytest.fixture
def app(monkeypatch):
    db = {"profiles": [{"id": "canary", "display_name": "Lyra canary"}, {"id": "reader", "display_name": "Sam"}]}
    state = SimpleNamespace(db=db, calls=[], runs=[], channels=["telegram"], dedupe=True, prefs={})
    repo = SimpleNamespace(
        client=SimpleNamespace(table=lambda name: _Query(db, name)),
        load_user_alert_preferences=lambda user: state.prefs,
        create_run=lambda job, tf: "run-1",
        finish_run=lambda run_id, **kwargs: state.runs.append(kwargs),
    )

    def dispatch(settings, **kwargs):
        key = kwargs["payload"]["dedupe_key"]
        state.calls.append((kwargs["user_id"], key))
        if state.dedupe and any(e["dedupe_key"] == key for e in db.get("notification_events", [])):
            return DispatchResult(attempted=True, ok=True, deduped=True)
        event_id = f"e{len(state.calls)}"
        db.setdefault("notification_events", []).append({"id": event_id, "user_id": kwargs["user_id"], "dedupe_key": key})
        db.setdefault("notification_deliveries", []).extend({"event_id": event_id, "channel": c, "status": "sent"} for c in state.channels)
        return DispatchResult(attempted=True, ok=True, delivered=bool(state.channels))

    monkeypatch.setattr(dc, "SupabaseRepository", lambda settings: repo)
    monkeypatch.setattr(dc, "load_settings", lambda: _settings(notification_dispatch_url="https://app.test/d", notification_dispatch_secret="s", default_user_id="operator"))
    monkeypatch.setattr(dc, "dispatch_notification", dispatch)
    monkeypatch.setenv("ENABLE_DELIVERY_CANARY", "true")
    monkeypatch.setenv("CANARY_USER_ID", "canary")
    monkeypatch.delenv("LYRA_REHEARSAL", raising=False)
    return state


def test_off_by_default(app, monkeypatch):
    monkeypatch.delenv("ENABLE_DELIVERY_CANARY")
    assert dc.run(MORNING) == 0 and app.calls == []


def test_a_rehearsal_sends_nothing(app, monkeypatch):
    monkeypatch.setenv("LYRA_REHEARSAL", "1")
    assert dc.run(MORNING) == 0 and app.calls == []


def test_a_due_slot_is_sent_once_and_checked(app):
    assert dc.run(MORNING) == 0
    key = "delivery_canary:morning:canary:2026-10-07"
    assert app.calls == [("canary", key), ("canary", key)]  # the second is the claim test
    assert len(app.db["notification_events"]) == 1 and len(app.db["ai_runs"]) == 1
    assert dc.run(MORNING) == 0 and len(app.calls) == 2, "a later firing only reads the records back"
    assert app.runs[0]["status"] == "success"


def test_nothing_happens_between_slots(app):
    assert dc.run(MIDDAY) == 0 and app.calls == [] and app.runs == []


@pytest.mark.parametrize("user", ["reader", "operator", "", "nobody"])
def test_it_never_messages_an_account_that_is_not_the_canary(app, monkeypatch, user):
    monkeypatch.setenv("CANARY_USER_ID", user)
    assert dc.run(MORNING) == 1 and app.calls == []


def test_a_canary_named_account_with_holdings_is_refused(app):
    app.db["portfolio_positions"] = [{"user_id": "canary", "symbol": "NVDA"}]
    assert dc.run(MORNING) == 1 and app.calls == []


def test_each_broken_stage_fails_the_job(app):
    app.channels = []
    assert dc.run(MORNING) == 1  # nothing sent
    app.db.pop("notification_events")
    app.channels, app.dedupe = ["telegram"], False
    assert dc.run(MORNING) == 1  # claimed twice
    app.prefs = {"mute_all": True}
    assert dc.run(MORNING) == 1  # never due
    assert [r["status"] for r in app.runs] == ["failed"] * 3
