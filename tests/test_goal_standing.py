"""Goal standing: figures from the reader's own rows, no total when any holding cannot be valued.

Every instant is absolute UTC, so the results do not depend on the machine."""

from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

from workers.stock_scanner.goal_standing import add_goal_standing, standing

NOW = datetime(2026, 10, 9, 22, 0, tzinfo=timezone.utc)
BODY = "Portfolio this week: +1.0% across 1 measured position.\nResearch, not advice."


class _Query:
    def __init__(self, db, table):
        self.db, self.table, self.filters, self.row = db, table, {}, None

    def select(self, *_a, **_k):
        return self

    def eq(self, column, value):
        self.filters[column] = value
        return self

    def order(self, *_a, **_k):
        return self

    limit = order

    def insert(self, row, **_k):
        self.row = row
        return self

    def execute(self):
        if self.row is not None:
            self.db.setdefault(self.table, []).append(self.row)
            return SimpleNamespace(data=[self.row])
        if self.table in self.db.get("broken", ()):
            raise RuntimeError("column does not exist")
        rows = [r for r in self.db.get(self.table, []) if all(r.get(k, v) == v for k, v in self.filters.items())]
        return SimpleNamespace(data=rows)


def _repo(rate=0.65, **overrides):
    db = {
        "operator_profiles": [{"user_id": "u1", "goal_target_amount": 50000, "cash_available": 5000}],
        "profiles": [{"id": "u1", "base_currency": "AUD"}],
        "portfolio_positions": [{"user_id": "u1", "symbol": "NVDA", "quantity": 100, "currency": "USD", "is_active": True}],
        "stock_candles": [{"symbol": "NVDA", "timeframe": "1h", "close": 130.0, "candle_time": "2026-10-09T19:00:00+00:00"}],
        **overrides,
    }
    return SimpleNamespace(
        client=SimpleNamespace(table=lambda name: _Query(db, name)),
        load_snapshot_value_at_or_after=lambda key, start: rate,
        load_latest_snapshot_value=lambda key: rate,
        db=db,
    )


@pytest.fixture(autouse=True)
def switch(monkeypatch):
    monkeypatch.setenv("ENABLE_GOAL_STANDING", "true")


def test_standing_is_holdings_in_the_readers_currency_plus_cash():
    assert standing(_repo(), "1h", "u1", NOW) == (
        "Your goal: A$50,000. Now A$25,000 (holdings A$20,000 at the latest stored prices, cash you entered A$5,000): "
        "50% of the goal, A$25,000 to go."
    )


def test_a_goal_is_never_rounded_up_to_reached():
    repo = _repo(operator_profiles=[{"user_id": "u1", "goal_target_amount": 25001, "cash_available": 5000}])
    assert "99% of the goal, A$1 to go." in standing(repo, "1h", "u1", NOW)


@pytest.mark.parametrize(
    "override",
    [{"stock_candles": []}, {"stock_candles": [{"symbol": "NVDA", "timeframe": "1h", "close": 130.0, "candle_time": "2026-09-01T19:00:00+00:00"}]}],
)
def test_no_total_when_a_holding_cannot_be_priced(override):
    line = standing(_repo(**override), "1h", "u1", NOW)
    assert line == "Your goal: A$50,000. Lyra could not price every holding this time, so no total is compared with it."


@pytest.mark.parametrize("symbol", ["VOD.L", "SHOP.TO"])
def test_a_suffixed_name_outside_the_us_and_asx_is_never_valued_in_dollars(symbol):
    repo = _repo(
        portfolio_positions=[{"user_id": "u1", "symbol": symbol, "quantity": 100, "currency": "USD", "is_active": True}],
        stock_candles=[{"symbol": symbol, "timeframe": "1h", "close": 130.0, "candle_time": "2026-10-09T19:00:00+00:00"}],
    )
    assert standing(repo, "1h", "u1", NOW) == "Your goal: A$50,000. Lyra could not price every holding this time, so no total is compared with it."


def test_an_asx_name_is_still_valued_in_australian_dollars():
    repo = _repo(
        portfolio_positions=[{"user_id": "u1", "symbol": "BHP.AX", "quantity": 100, "currency": "USD", "is_active": True}],
        stock_candles=[{"symbol": "BHP.AX", "timeframe": "1h", "close": 40.0, "candle_time": "2026-10-09T19:00:00+00:00"}],
    )
    assert "holdings A$4,000" in standing(repo, "1h", "u1", NOW)


def test_no_total_without_an_exchange_rate():
    assert "no total is compared" in standing(_repo(rate=None), "1h", "u1", NOW)


def test_the_line_lands_before_the_closing_line_and_is_recorded():
    repo = _repo()
    body = add_goal_standing(repo, "1h", "u1", BODY, NOW).split("\n")
    assert body[1].startswith("Your goal: ") and body[-1] == "Research, not advice."
    assert [(r["agent_name"], r["user_id"]) for r in repo.db["ai_runs"]] == [("goal_standing", "u1")]


@pytest.mark.parametrize("override", [{"operator_profiles": []}, {"broken": ("operator_profiles",)}])
def test_no_goal_or_an_unreadable_one_leaves_the_message_alone(override):
    assert add_goal_standing(_repo(**override), "1h", "u1", BODY, NOW) == BODY


def test_off_by_default(monkeypatch):
    monkeypatch.delenv("ENABLE_GOAL_STANDING")
    assert add_goal_standing(_repo(), "1h", "u1", BODY, NOW) == BODY


@pytest.mark.parametrize("profiles", [[{"id": "u1", "base_currency": None}], [{"id": "u1", "base_currency": ""}], []])
def test_no_saved_currency_is_never_read_as_us_dollars(profiles):
    line = standing(_repo(profiles=profiles), "1h", "u1", NOW)
    assert line == "Your goal: 50,000 (your currency is not set, so no total is compared with it)."
    assert "US$" not in line and "A$" not in line
