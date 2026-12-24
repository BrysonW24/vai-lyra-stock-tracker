"""Yahoo answers a lost connection with an empty history. That is unread, never a share with no splits."""

import sys
from datetime import datetime, timezone
from types import SimpleNamespace

import pandas as pd
import pytest

from workers.stock_scanner.call_outcomes import YahooHistory, label_calls
from workers.stock_scanner.models import WatchlistItem
from workers.stock_scanner.splits import YahooSplits, adjust_watchlist_for_splits, unread_line

# conftest.py swaps the reader for one that finds no splits. These tests are about the real one.
READ_SPLITS = YahooSplits.splits
NOW = datetime(2026, 12, 21, 23, tzinfo=timezone.utc)
LOST = pd.DataFrame()


def days(split=0.0):
    """Nine trading days from 1 December 2026 at 10 a share, with one split on the 3rd."""
    when = pd.bdate_range("2026-12-01", periods=9, tz="America/New_York")
    return pd.DataFrame({"Close": [10.0] * 9, "Stock Splits": [0.0, 0.0, split] + [0.0] * 6}, index=when)


@pytest.fixture
def yahoo(monkeypatch):
    """Answers the whole history (`period`, where splits are read) and the closes since a day apart."""
    answers = SimpleNamespace(whole=days(), since=days(), asked=0)

    def history(**kwargs):
        if "period" in kwargs:
            answers.asked += 1
            return answers.whole
        frame = answers.since
        return frame if frame.empty else frame[frame.index >= pd.Timestamp(kwargs["start"], tz=frame.index.tz)]

    monkeypatch.setattr(YahooSplits, "splits", READ_SPLITS)
    monkeypatch.setitem(sys.modules, "yfinance", SimpleNamespace(Ticker=lambda symbol: SimpleNamespace(history=history)))
    return answers


def test_an_empty_history_is_an_error_and_is_asked_for_again(yahoo):
    history = YahooSplits()
    yahoo.whole = LOST
    with pytest.raises(ConnectionError):
        history.splits("AAA")
    yahoo.whole = days(split=10.0)
    assert history.splits("AAA") == [("2026-12-03", 10.0)]
    assert history.splits("AAA") == [("2026-12-03", 10.0)]
    assert yahoo.asked == 2  # the good answer is kept for the run, the lost one is not


def test_a_share_that_never_split_still_reads_as_no_splits(yahoo):
    assert YahooSplits().splits("AAA") == []


def test_a_price_level_is_left_unchecked_when_the_history_is_lost(yahoo):
    yahoo.whole = LOST
    item = WatchlistItem(id="w1", symbol="AAA", target_price=100.0, created_at="2026-12-01T00:00:00Z")
    (checked,) = adjust_watchlist_for_splits([item], YahooSplits(), NOW)
    assert (checked.target_price, checked.target_unchecked, checked.level_note) == (None, True, unread_line("AAA", 100.0))


class Calls:
    """One recorded call at 100 a share, before a 10-for-1 split."""

    def __init__(self):
        self.saved = []

    def __getattr__(self, name):
        return lambda *args, **kwargs: self

    def update(self, values):
        self.saved.append(values)
        return self

    def execute(self):
        return SimpleNamespace(data=[{"id": "1", "symbol": "AAA", "price": "100", "called_at": "2026-12-01T15:00:00Z", "return_5d": None, "return_20d": None, "return_60d": None}])


def test_no_result_is_kept_for_a_call_until_its_splits_can_be_read(yahoo):
    calls = Calls()
    yahoo.whole = LOST
    with pytest.raises(RuntimeError):  # the only call there was, so the job says nothing could be read
        label_calls(calls, YahooHistory(), NOW)
    assert calls.saved == []

    yahoo.whole = days(split=10.0)
    assert label_calls(calls, YahooHistory(), NOW) == 1
    assert calls.saved[0]["return_5d"] == 0.0  # 100 before the split is 10 after it, not a 90% fall


def test_a_call_from_before_a_reverse_split_is_not_kept_as_a_gain(yahoo):
    calls = Calls()
    yahoo.whole = LOST
    with pytest.raises(RuntimeError):
        label_calls(calls, YahooHistory(), NOW)
    assert calls.saved == []

    yahoo.whole = days(split=0.1)
    yahoo.since = yahoo.whole.assign(Close=1000.0)
    assert label_calls(calls, YahooHistory(), NOW) == 1
    assert calls.saved[0]["return_5d"] == 0.0  # 100 before a 1-for-10 is 1,000 after it, not a gain of 900%
