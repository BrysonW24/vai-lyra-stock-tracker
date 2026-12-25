"""The jobs that read prices, splits and dividends themselves never use another company's. Every name here is made up."""

from __future__ import annotations

import sys
from datetime import date, datetime, timezone
from types import SimpleNamespace

import pandas as pd
import pytest

from workers.dividends import main as dividends
from workers.stock_scanner.call_outcomes import label_calls
from workers.stock_scanner.models import PortfolioPosition, WatchlistItem
from workers.stock_scanner.paper_idea_levels import label_levels
from workers.stock_scanner.paper_idea_outcomes import label_pretend_buys
from workers.stock_scanner.same_company import AnotherCompany, name_received, saved_names
from workers.stock_scanner.splits import YahooSplits, adjust_positions_for_splits, adjust_watchlist_for_splits, unread_line

# conftest.py swaps this for one that finds no splits.
READ_SPLITS = YahooSplits.splits

NOW = datetime(2026, 12, 23, 23, 0, tzinfo=timezone.utc)
JOBS = [label_calls, label_pretend_buys, label_levels]
OPEN = {
    "id": "1", "paper_trade_id": "1", "symbol": "KSTL", "price": 100, "entry_price": 100, "stop_price": 90, "target_price": None,
    "called_at": "2026-12-07T15:00:00+00:00", "bought_at": "2026-12-07T15:00:00+00:00", "levels_checked_to": None,
    "return_5d": None, "return_20d": None, "return_60d": None, "paper_trades": {},
}


class Client:
    """Two open rows for one share, and the names Lyra has saved. `names` None is a read that fails."""

    def __init__(self, names):
        self.names, self.saved, self._table = names, [], ""

    def __getattr__(self, _name):
        return lambda *_args, **_kwargs: self

    def table(self, name):
        self._table = name
        return self

    def update(self, values):
        self.saved.append(values)
        return self

    def execute(self):
        if self._table != "stock_tickers":
            return SimpleNamespace(data=[OPEN, {**OPEN, "id": "2", "paper_trade_id": "2"}])
        if self.names is None:
            raise ConnectionError("down")
        return SimpleNamespace(data=[{"symbol": symbol, "company_name": name} for symbol, name in self.names.items()])


@pytest.fixture
def source(monkeypatch):
    """The price source: a flat 100 every weekday, for the company it is told to call the ticker."""
    state = SimpleNamespace(name="", asked=0)
    days = pd.bdate_range("2026-11-02", "2026-12-23", tz="America/New_York")
    frame = pd.DataFrame({"Low": 99.0, "High": 101.0, "Close": 100.0, "Stock Splits": 0.0}, index=days)

    def history(**_asked):
        state.asked += 1
        return frame

    def ticker(_symbol):
        return SimpleNamespace(history=history, _price_history=SimpleNamespace(_history_metadata={"longName": state.name}))

    monkeypatch.setitem(sys.modules, "yfinance", SimpleNamespace(Ticker=ticker))
    return state


@pytest.mark.parametrize("job", JOBS)
def test_another_companys_prices_are_never_kept_and_are_asked_for_once(source, job):
    source.name = "Harbor Mining Limited"
    client = Client({"KSTL": "Kestrel Launch"})
    assert job(client, now=NOW) == 0  # and no error: the source answered, so nothing is broken
    assert client.saved == [] and source.asked == 1


@pytest.mark.parametrize("job", JOBS)
@pytest.mark.parametrize(("names", "called"), [
    ({"KSTL": "Kestrel Launch"}, "Kestrel Launch Systems, Inc."),
    ({"KSTL": "KSTL"}, "Harbor Mining Limited"),  # saved with the ticker for a name
    ({}, "Harbor Mining Limited"),  # a ticker Lyra has no name for
    (None, "Harbor Mining Limited"),  # the saved names could not be read
    ({"KSTL": "Kestrel Launch"}, ""),  # the source sent no name
])
def test_a_good_price_is_never_lost_for_want_of_a_name(source, job, names, called):
    source.name = called
    client = Client(names)
    assert job(client, now=NOW) == 2
    assert len(client.saved) == 2


def test_the_names_are_keyed_by_ticker_and_an_empty_one_is_left_out():
    assert saved_names(Client({"kstl": "Kestrel Launch", "ZZZQ": None})) == {"KSTL": "Kestrel Launch"}
    assert saved_names(None) == {}


def test_a_listing_with_nothing_kept_has_no_name():
    assert name_received(SimpleNamespace()) == "" and name_received(SimpleNamespace(_price_history=None)) == ""


OURS = {"KSTL": "Kestrel Launch"}
# What the source calls the company that is still ours, or that nothing can be said against.
RIGHT = [(OURS, "Kestrel Launch Systems, Inc."), ({"KSTL": "KSTL"}, "Harbor Mining Limited"), ({}, "Harbor Mining Limited"), (OURS, "")]


@pytest.fixture
def splitting(monkeypatch):
    """The source again, with a 10-for-1 split on 1 December 2026 and a dividend on the 10th."""
    monkeypatch.setattr(YahooSplits, "splits", READ_SPLITS)
    state = SimpleNamespace(name="", asked=0)
    days = pd.bdate_range("2026-11-02", "2026-12-23", tz="America/New_York")
    frame = pd.DataFrame({"Close": 10.0, "Stock Splits": [10.0 if day.date() == date(2026, 12, 1) else 0.0 for day in days]}, index=days)

    def history(**_asked):
        state.asked += 1
        return frame

    def ticker(_symbol):
        kept = SimpleNamespace(_history_metadata={"longName": state.name})
        paid = pd.Series([0.5], index=pd.DatetimeIndex(["2026-12-10"], tz="America/New_York"))
        return SimpleNamespace(history=history, _price_history=kept, dividends=paid, fast_info={"currency": "USD"})

    monkeypatch.setitem(sys.modules, "yfinance", SimpleNamespace(Ticker=ticker))
    return state


def restated(names):
    """A level and a lot written before the split, after the job has counted them in today's shares."""
    history = YahooSplits(names)
    level = WatchlistItem(id="w1", symbol="KSTL", target_price=100.0, created_at="2026-11-10T00:00:00Z")
    lot = PortfolioPosition(id="p1", symbol="KSTL", quantity=3, average_buy_price=100.0, purchase_date="2026-11-10", stop_loss_price=80.0)
    return adjust_watchlist_for_splits([level], history, NOW)[0], adjust_positions_for_splits([lot], {"KSTL": 10.0}, history, NOW)[0]


def test_another_companys_split_restates_nothing_and_says_so(splitting):
    splitting.name = "Harbor Mining Limited"
    level, lot = restated(OURS)
    assert (level.target_price, level.target_unchecked, level.level_note) == (None, True, unread_line("KSTL", 100.0))
    assert (lot.quantity, lot.average_buy_price, lot.stop_loss_price, lot.splits_unread) == (3, 100.0, None, True)
    assert splitting.asked == 1  # asked about once in a run


@pytest.mark.parametrize(("names", "called"), RIGHT)
def test_a_real_split_is_never_refused_for_a_name(splitting, names, called):
    splitting.name = called
    level, lot = restated(names)
    assert (level.target_price, level.target_unchecked) == (10.0, False)
    assert (lot.quantity, lot.average_buy_price, lot.stop_loss_price, lot.splits_unread) == (30, 10.0, 8.0, False)


def test_a_close_beside_a_split_is_refused_the_same_way(splitting):
    splitting.name = "Harbor Mining Limited"
    with pytest.raises(AnotherCompany):
        YahooSplits(OURS).close_on("KSTL", "2026-11-10")


class Written:
    """The dividends table, and what was written to it."""

    def __init__(self):
        self.rows = []

    def table(self, name):
        assert name == "dividends"
        return self

    def upsert(self, rows, on_conflict):
        self.rows += rows
        return self

    def execute(self):
        return self


def recorded(names):
    client = Written()
    counts = dividends.record(client, ["KSTL"], fetch=lambda symbol: dividends.fetch_dividends(symbol, names.get(symbol, "")), now=NOW)
    return client.rows, counts


def test_another_companys_dividends_are_not_written_and_no_kept_row_is_touched(splitting, caplog):
    splitting.name = "Harbor Mining Limited"
    assert recorded(OURS) == ([], (0, [], 1))  # refused is not failed: the source answered
    assert "KSTL" not in caplog.text


@pytest.mark.parametrize(("names", "called"), RIGHT)
def test_a_real_dividend_is_never_lost_for_a_name(splitting, names, called):
    splitting.name = called
    rows, counts = recorded(names)
    assert [(row["ex_date"], row["amount"], row["currency"]) for row in rows] == [("2026-12-10", 0.5, "USD")]
    assert counts == (1, [], 0)
