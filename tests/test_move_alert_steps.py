"""The 20% move step (founder, 13 Dec 2026), run through the whole scanner: what a holding and a watched
name are told on the first scan after the steps change, when the earlier steps are already on the log."""
from __future__ import annotations

from dataclasses import replace
from unittest.mock import MagicMock

import pytest

from tests.test_scanner_safety import FRIEND, SYMBOLS, _repo, _run
from tests.test_signal_engine import settings as base_settings
from workers.stock_scanner.alert_engine import normalise_thresholds
from workers.stock_scanner.models import PortfolioPosition, WatchlistItem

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
