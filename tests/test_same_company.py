"""The nightly jobs that read daily prices themselves never use another company's. Every name here is made up."""

from __future__ import annotations

import sys
from datetime import datetime, timezone
from types import SimpleNamespace

import pandas as pd
import pytest

from workers.stock_scanner.call_outcomes import label_calls
from workers.stock_scanner.paper_idea_levels import label_levels
from workers.stock_scanner.paper_idea_outcomes import label_pretend_buys
from workers.stock_scanner.same_company import name_received, saved_names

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
