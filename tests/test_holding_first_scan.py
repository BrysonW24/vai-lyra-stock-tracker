"""What a holding in the shared scan is told after it is typed in or imported: only what happens from its
first scan on, and one reading for the whole holding however many days it was bought on."""
from __future__ import annotations

import pytest

from tests.test_scanner_safety import FRIEND, SYMBOLS, _finished, _repo, _run
from workers.stock_scanner.models import PortfolioPosition

NAME = SYMBOLS[0]
NOW = 105.0  # the last close the fake provider returns


def _lot(lot_id: str, paid: float, quantity: float = 1) -> PortfolioPosition:
    return PortfolioPosition(id=lot_id, symbol=NAME, quantity=quantity, average_buy_price=paid, user_id=FRIEND)


def _book(*lots: PortfolioPosition, held: dict[str, list[str]] | None = None):
    """`held` is what each lot's last overlay kept; a lot that is not in it has never been scanned."""
    repo = _repo(user_ids=[FRIEND], positions=lots)
    repo.load_notification_channel.return_value = {"destination": "4242"}
    if held is not None:
        repo.load_alert_baselines.side_effect = lambda table, column, ids, unrecorded=None: {i: held[i] for i in ids if i in held}
    return repo


def _told(repo) -> list[str]:
    kinds = [call.kwargs.get("alert_type") or call.args[2] for call in repo.save_alert.call_args_list]
    return sorted(kind for kind in kinds if kind.startswith("portfolio_"))


def _reasons(repo) -> list[str]:
    return [str(call) for call in repo.save_alert.call_args_list if "price_move" in str(call)]


def _saved(repo):
    return repo.save_portfolio_overlays.call_args.args[0]


def test_an_imported_holding_far_above_its_cost_is_not_told_every_step(monkeypatch) -> None:
    repo = _book(_lot("new", 50.0), held={})
    _run(monkeypatch, repo)

    assert _told(repo) == []
    assert "portfolio_price_move_up_20" in _saved(repo)[0].explanation["already"]


def test_what_it_crosses_afterwards_is_told_once_and_the_baseline_is_kept(monkeypatch) -> None:
    before = [f"portfolio_price_move_up_{step}" for step in (5, 10, 15)]
    repo = _book(_lot("new", 85.0), held={"new": before})  # now 23.5% up
    _run(monkeypatch, repo)

    assert [kind for kind in _told(repo) if "price_move" in kind] == ["portfolio_price_move_up_20"]
    assert set(before) <= set(_saved(repo)[0].explanation["already"])


def test_a_step_it_falls_back_under_can_be_told_again(monkeypatch) -> None:
    repo = _book(_lot("a", 104.0), held={"a": ["portfolio_price_move_up_5"]})  # now 1% up
    _run(monkeypatch, repo)
    assert _saved(repo)[0].explanation["already"] == []


def test_a_holding_scanned_before_baselines_were_kept_is_told_as_it_was(monkeypatch) -> None:
    repo = _book(_lot("old", 85.0))
    _run(monkeypatch, repo)
    assert "portfolio_price_move_up_20" in _told(repo)


def test_lots_are_one_holding_with_one_move(monkeypatch) -> None:
    """One lot is 110% up and the other 12.5% down: the holding is 2.4% up, and no step has been reached."""
    repo = _book(_lot("early", 50.0, 1), _lot("late", 120.0, 3))
    _run(monkeypatch, repo)
    assert not [kind for kind in _told(repo) if "price_move" in kind]

    repo = _book(_lot("early", 50.0, 10), _lot("late", 120.0, 5))  # 1,575 on 1,100 paid
    _run(monkeypatch, repo)
    assert "portfolio_price_move_up_20" in _told(repo)
    assert _reasons(repo) and all("43.2%" in reason for reason in _reasons(repo))


def test_a_lot_added_to_a_holding_is_not_news(monkeypatch) -> None:
    repo = _book(_lot("held", 104.0), _lot("added", 50.0), held={"held": []})
    _run(monkeypatch, repo)
    assert not [kind for kind in _told(repo) if "price_move" in kind]
    assert all("portfolio_price_move_up_20" in overlay.explanation["already"] for overlay in _saved(repo))


def test_with_no_baseline_to_read_nothing_is_sent_or_saved_and_the_run_is_not_a_success(monkeypatch) -> None:
    repo = _book(_lot("new", 50.0))
    repo.load_alert_baselines.side_effect = RuntimeError("down")
    with pytest.raises(SystemExit):
        _run(monkeypatch, repo)
    assert _told(repo) == []
    assert _saved(repo) == []
