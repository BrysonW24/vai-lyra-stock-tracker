"""Names added by hand are scored for their owner, and appear nowhere anybody else can read."""
from __future__ import annotations

import logging
from dataclasses import replace
from unittest.mock import MagicMock

from tests.test_scanner_safety import FRIEND, SYMBOLS, _Provider, _finished, _repo, _run
from tests.test_signal_engine import settings as base_settings
from workers.stock_scanner.models import PortfolioPosition, Ticker, WatchlistItem
from workers.stock_scanner.supabase_repo import SupabaseRepository

HELD = "ZZPRIVATE"


def _on():
    return replace(base_settings(), added_names_scoring_enabled=True, enable_watchlist_alerts=True)


class _Chatty(_Provider):
    """A provider that names what it is asked for, as yfinance does."""

    def fetch_ohlcv(self, symbol, timeframe, lookback_days):
        logging.getLogger("yfinance").error("$%s: possibly delisted", symbol)
        print(f"checking {symbol}")
        return super().fetch_ohlcv(symbol, timeframe, lookback_days)


def _book(user_id=FRIEND):
    repo = _repo(user_ids=[user_id], positions=[PortfolioPosition(id="p1", symbol=HELD, quantity=2, average_buy_price=50.0, user_id=user_id)])
    repo.load_added_tickers.return_value = [Ticker(symbol=HELD, provider_symbol=HELD)]
    repo.save_portfolio_overlays = MagicMock(side_effect=len)
    repo.load_notification_channel.return_value = {"destination": "4242"}  # so a send would show
    return repo


def test_an_added_holding_is_scored_into_its_owners_overlay(monkeypatch) -> None:
    repo = _book()
    _run(monkeypatch, repo, settings=_on())

    [overlay] = repo.save_portfolio_overlays.call_args.args[0]
    assert (overlay.symbol, overlay.user_id) == (HELD, FRIEND)
    assert 0 <= overlay.signal_score <= 100
    assert overlay.explanation["readings"]["rsi_14"] is not None


def test_nothing_about_it_reaches_a_shared_table_the_run_record_or_the_log(monkeypatch, caplog, capsys) -> None:
    repo = _book()
    with caplog.at_level(logging.DEBUG):
        _run(monkeypatch, repo, provider=_Chatty(), settings=_on())

    for write in (repo.save_candles, repo.save_indicator, repo.save_signal, repo.save_signal_score):
        assert HELD not in str(write.call_args_list)
    assert HELD not in str(_finished(repo))
    assert _finished(repo)["tickers_scanned"] == len(SYMBOLS)
    shown = capsys.readouterr()
    assert HELD not in caplog.text + shown.out + shown.err
    assert "Added names: scored=1 not_scored=0" in caplog.text
    assert logging.root.manager.disable == 0


def test_an_added_name_that_cannot_be_read_costs_nothing_else(monkeypatch) -> None:
    repo = _book()
    _run(monkeypatch, repo, provider=_Provider(broken=[HELD]), settings=_on())

    assert _finished(repo)["status"] == "success"
    assert repo.save_portfolio_overlays.call_args.args[0] == []


def _alerted(repo) -> list[str]:
    return sorted(call.kwargs.get("alert_type") or call.args[2] for call in repo.save_alert.call_args_list)


def _watched():
    """Closes run 104 then 105, so a level between them was crossed on the last bar."""
    repo = _book()
    repo.load_portfolio_positions.return_value = []
    repo.load_watchlist_items.return_value = [
        WatchlistItem(id="w1", symbol=HELD, target_price=104.5, reference_price=50.0, movement_alert_pcts=(5,), rsi_min=99.0, user_id=FRIEND)
    ]
    repo.save_watchlist_overlays = MagicMock(side_effect=len)
    return repo


def test_off_by_default_nothing_is_looked_up_or_scored(monkeypatch) -> None:
    repo = _book()
    _run(monkeypatch, repo)

    assert base_settings().added_names_scoring_enabled is False
    repo.load_added_tickers.assert_not_called()
    repo.load_alert_baselines.assert_not_called()
    assert repo.save_portfolio_overlays.call_args.args[0] == []


def test_the_first_score_of_a_name_sends_nothing_and_remembers_what_was_true(monkeypatch) -> None:
    for repo, saved in ((_book(), "save_portfolio_overlays"), (_watched(), "save_watchlist_overlays")):
        sends = _run(monkeypatch, repo, settings=_on())

        [overlay] = getattr(repo, saved).call_args.args[0]
        assert overlay.explanation["already"]
        assert sends == [] and _alerted(repo) == []


def test_after_that_only_what_is_new_is_sent(monkeypatch) -> None:
    repo = _book()  # bought at 50, now 105: every upward threshold is true
    repo.load_alert_baselines.side_effect = lambda table, column, ids: {i: ["portfolio_price_move_up_5", "portfolio_price_move_up_10"] for i in ids}
    _run(monkeypatch, repo, settings=_on())

    # Past 15 and 20 since the baseline: one reading sends one alert, for the deepest step it passed.
    assert [kind for kind in _alerted(repo) if "price_move" in kind] == ["portfolio_price_move_up_20"]


def test_a_readers_level_is_checked_from_the_second_score_on(monkeypatch) -> None:
    first = _watched()
    _run(monkeypatch, first, settings=_on())
    [overlay] = first.save_watchlist_overlays.call_args.args[0]
    assert any(key.startswith("reader_level_above:") for key in overlay.explanation["already"])

    same_bar = _watched()
    same_bar.load_alert_baselines.side_effect = lambda *a: {"w1": overlay.explanation["already"]}
    _run(monkeypatch, same_bar, settings=_on())
    assert _alerted(same_bar) == []

    later_bar = _watched()
    later_bar.load_alert_baselines.side_effect = lambda *a: {"w1": []}
    _run(monkeypatch, later_bar, settings=_on())
    assert "reader_level_above" in _alerted(later_bar)


def test_if_the_baseline_cannot_be_read_nothing_is_sent_or_overwritten(monkeypatch) -> None:
    repo = _book()
    repo.load_alert_baselines.side_effect = RuntimeError("down")
    try:
        _run(monkeypatch, repo, settings=_on())
    except SystemExit:
        pass

    assert _alerted(repo) == []
    assert repo.save_portfolio_overlays.call_args.args[0] == []


def test_a_baseline_is_read_from_the_latest_recent_overlay() -> None:
    repo = SupabaseRepository(base_settings())
    repo.client = MagicMock()
    query = repo.client.table.return_value.select.return_value.eq.return_value.gte.return_value.order.return_value.limit.return_value
    query.execute.side_effect = [MagicMock(data=[{"explanation": {"already": []}}]), MagicMock(data=[]), MagicMock(data=[{"explanation": {}}])]

    assert repo.load_alert_baselines("portfolio_signal_overlay", "position_id", ["seen", "new", "never"]) == {"seen": []}

    query.execute.side_effect = [MagicMock(data=[]), MagicMock(data=[{"explanation": {}}])]
    assert repo.load_alert_baselines("portfolio_signal_overlay", "position_id", ["new", "older"], unrecorded=[]) == {"older": []}
