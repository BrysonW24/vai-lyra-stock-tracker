"""The 20% move step (founder, 13 Dec 2026), run through the whole scanner: what a holding and a watched
name are told on the first scan after the steps change, when the earlier steps are already on the log."""
from __future__ import annotations

from dataclasses import replace
from unittest.mock import MagicMock

import pytest

from tests.test_scanner_safety import FRIEND, SYMBOLS, _repo, _run
from tests.test_signal_engine import settings as base_settings
from workers.stock_scanner.alert_engine import AlertDecision, covering_alert_types, normalise_thresholds, one_alert_per_reading
from workers.stock_scanner.models import PortfolioPosition, WatchlistItem
from workers.stock_scanner.supabase_repo import SupabaseRepository

NAME = SYMBOLS[0]
NOW = 105.0  # the last close the fake provider returns


def _told(repo) -> list[str]:
    return sorted(
        kind
        for call in repo.save_alert.call_args_list
        for kind in [call.kwargs.get("alert_type") or call.args[2]]
        if "price_move" in kind
    )


def _already_logged(repo, logged: list[str]) -> None:
    repo.recently_alerted.side_effect = lambda symbol, alert_type, hours, user_id=None: alert_type in logged


def _holding(move_pct: float):
    bought_at = NOW / (1 + move_pct / 100)
    return _repo(user_ids=[FRIEND], positions=[PortfolioPosition(id="p1", symbol=NAME, quantity=2, average_buy_price=bought_at, user_id=FRIEND)])


def _old_steps(direction: str) -> list[str]:
    return [f"portfolio_price_move_{direction}_{step}" for step in (5, 10, 15)]


@pytest.mark.parametrize("move_pct, direction, newly", [(-18, "down", []), (-22, "down", [20]), (18, "up", []), (22, "up", [20])])
def test_a_holding_already_past_15_is_told_at_most_the_new_step(monkeypatch, move_pct, direction, newly) -> None:
    repo = _holding(move_pct)
    repo.load_notification_channel.return_value = {"destination": "4242"}
    _already_logged(repo, _old_steps(direction))

    _run(monkeypatch, repo)

    assert _told(repo) == [f"portfolio_price_move_{direction}_{step}" for step in newly]


def test_once_the_new_step_is_logged_it_is_not_told_again(monkeypatch) -> None:
    repo = _holding(-22)
    repo.load_notification_channel.return_value = {"destination": "4242"}
    _already_logged(repo, [*_old_steps("down"), "portfolio_price_move_down_20"])

    _run(monkeypatch, repo)

    assert _told(repo) == []


@pytest.mark.parametrize(
    "move_pct, direction, told",
    [
        (-10.4, "down", ["portfolio_price_move_down_10"]),  # a gap past -5 and -10: one alert, the deepest
        (-22, "down", ["portfolio_price_move_down_20"]),  # past four steps at once: still one
        (10.4, "up", ["portfolio_price_move_up_10"]),
        (-5.3, "down", ["portfolio_price_move_down_5"]),  # one step passed is told as before
    ],
)
def test_one_reading_sends_one_alert_for_the_deepest_step_it_passed(monkeypatch, move_pct, direction, told) -> None:
    repo = _holding(move_pct)
    repo.load_notification_channel.return_value = {"destination": "4242"}
    _already_logged(repo, [])

    _run(monkeypatch, repo)

    assert _told(repo) == told


@pytest.mark.parametrize("move_pct, logged", [(-7, [10]), (-12, [20]), (-6, [15])])
def test_a_name_told_of_a_deeper_step_is_not_told_the_shallower_one_on_the_way_back(monkeypatch, move_pct, logged) -> None:
    repo = _holding(move_pct)
    repo.load_notification_channel.return_value = {"destination": "4242"}
    _already_logged(repo, [f"portfolio_price_move_down_{step}" for step in logged])

    _run(monkeypatch, repo)

    assert _told(repo) == []


def test_a_fall_already_told_does_not_hide_a_rise(monkeypatch) -> None:
    repo = _holding(6)
    repo.load_notification_channel.return_value = {"destination": "4242"}
    _already_logged(repo, ["portfolio_price_move_down_10", "portfolio_price_move_down_20"])

    _run(monkeypatch, repo)

    assert _told(repo) == ["portfolio_price_move_up_5"]


def test_the_rule_keeps_every_other_alert_and_each_readers_own() -> None:
    def decision(alert_type: str, user_id: str = "u1", symbol: str = "NVDA") -> AlertDecision:
        return AlertDecision(True, symbol, alert_type, "multi_channel", "reason", 24, {}, user_id=user_id)

    risk = decision("portfolio_risk")
    level = decision("reader_level_below")
    five, ten = decision("portfolio_price_move_down_5"), decision("portfolio_price_move_down_10")
    watched = decision("watchlist_price_move_down_5")  # a watched name is its own reading, not the holding's
    friend = decision("portfolio_price_move_down_5", user_id="u2")
    other = decision("portfolio_price_move_down_5", symbol="AMD")
    assert one_alert_per_reading([risk, five, level, ten, watched, friend, other]) == [risk, level, ten, watched, friend, other]

    # A watched name is covered by its own list of steps; a holding by the eight.
    own = replace(decision("watchlist_price_move_down_5"), payload={"movement_alert_pcts": [-10, -5, 5, 10]})
    assert covering_alert_types(own) == ["watchlist_price_move_down_5", "watchlist_price_move_down_10"]
    assert covering_alert_types(ten) == [f"portfolio_price_move_down_{step}" for step in (10, 15, 20)]
    assert covering_alert_types(risk) == ["portfolio_risk"]


@pytest.mark.parametrize("steps, newly", [((-20, -15, -10, -5, 5, 10, 15, 20), ["watchlist_price_move_down_20"]), ((-10, -5), [])])
def test_a_watched_name_follows_its_own_list(monkeypatch, steps, newly) -> None:
    repo = _repo(user_ids=[FRIEND])
    repo.load_notification_channel.return_value = {"destination": "4242"}
    repo.load_watchlist_items.return_value = [
        WatchlistItem(id="w1", symbol=NAME, target_price=None, reference_price=NOW / 0.78, movement_alert_pcts=steps, rsi_min=99.0, user_id=FRIEND)
    ]
    repo.save_watchlist_overlays = MagicMock(side_effect=len)
    _already_logged(repo, [f"watchlist_price_move_down_{step}" for step in (5, 10, 15)])

    _run(monkeypatch, repo, settings=replace(base_settings(), enable_watchlist_alerts=True))

    assert _told(repo) == newly


def test_nobody_having_chosen_means_the_eight_steps() -> None:
    eight = [-20, -15, -10, -5, 5, 10, 15, 20]
    assert normalise_thresholds(None) == eight
    assert list(WatchlistItem(id="w", symbol=NAME, target_price=None).movement_alert_pcts) == eight


def _widened_name(monkeypatch, price_then: float, price_now: float) -> list[str]:
    """A name the app saved with -10/-5/5/10, after migration 113: what one scan tells its owner.
    Prices are against an add-time price of 100; price_then decides what the migration recorded as past."""
    past = [step for step in (-20, -15, 15, 20) if (step > 0 and price_then - 100 >= step) or (step < 0 and price_then - 100 <= step)]
    loader = SupabaseRepository(base_settings())
    loader.client = MagicMock()
    query = loader.client.table.return_value.select.return_value.eq.return_value
    query.execute.return_value = MagicMock(data=[{
        "id": "w1", "symbol": NAME, "user_id": FRIEND, "rsi_min": 99, "reference_price": NOW * 100 / price_now,
        "movement_alert_pcts": [-20, -15, -10, -5, 5, 10, 15, 20], "move_steps_already_past": past,
    }])
    repo = _repo(user_ids=[FRIEND])
    repo.load_notification_channel.return_value = {"destination": "4242"}
    repo.load_watchlist_items.return_value = loader.load_watchlist_items()
    repo.save_watchlist_overlays = MagicMock(side_effect=len)
    _already_logged(repo, [f"watchlist_price_move_{d}_{step}" for d, step in (("down", 5), ("down", 10), ("up", 5), ("up", 10))])
    _run(monkeypatch, repo, settings=replace(base_settings(), enable_watchlist_alerts=True))
    return _told(repo)


@pytest.mark.parametrize(
    "price_then, price_now, told",
    [
        (82, 82, []),  # at -18% when widened: 15% was crossed before, so nothing
        (78, 78, []),  # at -22%: 15% and 20% were both crossed before
        (118, 118, []),
        (122, 122, []),
        (82, 79, ["watchlist_price_move_down_20"]),  # falls on to -21% afterwards
        (118, 121, ["watchlist_price_move_up_20"]),
        (88, 84, ["watchlist_price_move_down_15"]),  # was -12%, so 15% is a new crossing
    ],
)
def test_a_name_saved_with_the_four_old_steps_hears_only_what_it_crosses_afterwards(monkeypatch, price_then, price_now, told) -> None:
    assert _widened_name(monkeypatch, price_then, price_now) == told
