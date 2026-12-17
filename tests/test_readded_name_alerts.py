"""A name removed and added again has a new add-time price, so its move steps are told afresh
(Lyra-check-a on #990). A name that was not re-added still hears each step once. The router's rule is
modelled as it is: one event per account and dedupe key, for ever (src/lib/notifications/dispatch.ts)."""
from __future__ import annotations

from dataclasses import replace
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock

from tests.test_scanner_safety import FRIEND, SYMBOLS, _repo, _run
from tests.test_signal_engine import settings as base_settings
from workers.stock_scanner.models import WatchlistItem
from workers.stock_scanner.notification_dispatch import DispatchResult
from workers.stock_scanner.supabase_repo import SupabaseRepository

NAME = SYMBOLS[0]
NOW = 105.0  # the last close the fake provider returns
KEY = f"watchlist_price_move:{NAME}:up:10"


def _days_ago(days: float) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()


class _Query:
    """Enough of the database client for the two reads that decide whether a step was told."""

    def __init__(self, rows):
        self.rows = list(rows)

    def select(self, *_):
        return self

    def limit(self, _):
        return self

    def eq(self, column, value):
        self.rows = [r for r in self.rows if r.get(column) == value]
        return self

    def in_(self, column, values):
        self.rows = [r for r in self.rows if r.get(column) in values]
        return self

    def gte(self, column, value):
        self.rows = [r for r in self.rows if datetime.fromisoformat(r[column]) >= datetime.fromisoformat(value)]
        return self

    def lt(self, column, value):
        self.rows = [r for r in self.rows if datetime.fromisoformat(r[column]) < datetime.fromisoformat(value)]
        return self

    def execute(self):
        return SimpleNamespace(data=self.rows)


class _Account:
    """What one account has been told: the router's events and the scanner's alert log."""

    def __init__(self):
        self.tables = {"notification_events": [], "stock_alerts": []}
        self.delivered: list[str] = []

    def told_earlier(self, days_ago: float) -> None:
        self.tables["notification_events"].append({"id": "e", "user_id": FRIEND, "dedupe_key": KEY, "created_at": _days_ago(days_ago)})
        self.tables["stock_alerts"].append(
            {"id": "a", "user_id": FRIEND, "symbol": NAME, "alert_type": "watchlist_price_move_up_10", "sent_status": "sent", "created_at": _days_ago(days_ago)}
        )

    def scan(self, monkeypatch, added_days_ago: float) -> list[str]:
        """One scan of a name added that long ago and now 12% above its add-time price; the step-10 keys delivered."""
        database = SupabaseRepository(base_settings())
        database.client = SimpleNamespace(table=lambda name: _Query(self.tables[name]))
        repo = _repo(user_ids=[FRIEND])
        repo.load_watchlist_items.return_value = [
            WatchlistItem(id="w1", symbol=NAME, target_price=None, reference_price=NOW / 1.12, movement_alert_pcts=(10,), rsi_min=99.0, user_id=FRIEND, created_at=_days_ago(added_days_ago))
        ]
        repo.save_watchlist_overlays = MagicMock(side_effect=len)
        repo.recently_alerted.side_effect = database.recently_alerted
        repo.told_before.side_effect = database.told_before
        repo.save_alert.side_effect = lambda **row: self.tables["stock_alerts"].append({**row, "id": "new", "created_at": _days_ago(0)})
        before = len(self.delivered)

        def dispatch(_settings, *, user_id, payload, **_):
            events = self.tables["notification_events"]
            if any(e["user_id"] == user_id and e["dedupe_key"] == payload["dedupe_key"] for e in events):
                return DispatchResult(attempted=True, ok=True, deduped=True)
            events.append({"id": "e", "user_id": user_id, "dedupe_key": payload["dedupe_key"], "created_at": _days_ago(0)})
            self.delivered.append(payload["dedupe_key"])
            return DispatchResult(attempted=True, ok=True, delivered=True)

        _run(monkeypatch, repo, settings=replace(base_settings(), enable_watchlist_alerts=True, notification_dispatch_url='https://app.test/dispatch', notification_dispatch_secret='s'), dispatch=dispatch)
        return self.delivered[before:]


def test_a_name_added_again_hears_the_step_again_and_only_once(monkeypatch) -> None:
    account = _Account()
    account.told_earlier(days_ago=5)  # in its earlier life on the list

    [key] = account.scan(monkeypatch, added_days_ago=1)

    assert key != KEY and key.startswith(f"{KEY}:")
    assert account.scan(monkeypatch, added_days_ago=1) == []


def test_each_time_it_is_added_again_starts_fresh(monkeypatch) -> None:
    account = _Account()
    account.told_earlier(days_ago=60)
    first = account.scan(monkeypatch, added_days_ago=45)
    account.tables["stock_alerts"].clear()

    second = account.scan(monkeypatch, added_days_ago=0.5)

    assert len(first) == len(second) == 1 and first != second


def test_a_name_that_was_not_added_again_is_never_told_twice(monkeypatch) -> None:
    for added, told in ((10, 5), (90, 45)):  # inside the 30 day cooldown, and long past it
        account = _Account()
        account.told_earlier(days_ago=told)

        assert account.scan(monkeypatch, added_days_ago=added) == []


def test_a_name_never_told_keeps_the_key_it_always_had(monkeypatch) -> None:
    account = _Account()

    assert account.scan(monkeypatch, added_days_ago=1) == [KEY]
