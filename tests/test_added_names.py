"""Names added by hand are scored for their owner, and appear nowhere anybody else can read."""
from __future__ import annotations

import logging
from unittest.mock import MagicMock

from tests.test_scanner_safety import FRIEND, SYMBOLS, _Provider, _finished, _repo, _run
from workers.stock_scanner.models import PortfolioPosition, Ticker

HELD = "ZZPRIVATE"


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
    return repo


def test_an_added_holding_is_scored_into_its_owners_overlay(monkeypatch) -> None:
    repo = _book()
    _run(monkeypatch, repo)

    [overlay] = repo.save_portfolio_overlays.call_args.args[0]
    assert (overlay.symbol, overlay.user_id) == (HELD, FRIEND)
    assert 0 <= overlay.signal_score <= 100
    assert overlay.explanation["readings"]["rsi_14"] is not None


def test_nothing_about_it_reaches_a_shared_table_the_run_record_or_the_log(monkeypatch, caplog, capsys) -> None:
    repo = _book()
    with caplog.at_level(logging.DEBUG):
        _run(monkeypatch, repo, provider=_Chatty())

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
    _run(monkeypatch, repo, provider=_Provider(broken=[HELD]))

    assert _finished(repo)["status"] == "success"
    assert repo.save_portfolio_overlays.call_args.args[0] == []
