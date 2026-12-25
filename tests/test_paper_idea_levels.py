from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

from tests.test_paper_idea_outcomes import Client
from workers.stock_scanner.paper_idea_levels import YahooRanges, label_levels, levels_for

# Friday 18 December 2026, 6pm in New York: that day's bar is still left for the next run.
NOW = datetime(2026, 12, 18, 23, 0, tzinfo=timezone.utc)
# Monday 7 December to Friday 18 December.
DAYS = [f"2026-12-{day:02d}" for day in (7, 8, 9, 10, 11, 14, 15, 16, 17, 18)]


class Ranges:
    """Quiet days between 98 and 102, but for the ones a test names. None is a day with no bar for the share."""

    def __init__(self, days=None, splits=(), fund=None):
        bars = {**dict.fromkeys(DAYS, (98.0, 102.0)), **(days or {})}
        self.share = [(day, *bar) for day, bar in sorted(bars.items()) if bar]
        self.fund, self.split_list = [(day, 499.0, 501.0) for day in (DAYS if fund is None else fund)], list(splits)

    def splits(self, symbol):
        return self.split_list

    def daily_ranges(self, symbol, after):
        if symbol == "GONE":
            raise ConnectionError(symbol)
        return self.fund if symbol in {"QQQ", "STW.AX"} else self.share


def idea(sold=None, sold_at=None, price_day=None, **over):
    """Bought on Monday 7 December at 11am in New York, with a stop at 90 and a target at 110."""
    return {
        "paper_trade_id": "t1", "symbol": "ZZZQ", "bought_at": "2026-12-07T16:00:00+00:00", "stop_price": "90", "target_price": "110",
        "stop_reached_on": None, "target_reached_on": None, "levels_checked_to": None,
        "paper_trades": {"exit_time": sold, "exit_price": sold_at, "price_day": price_day}, **over,
    }


def check(row, now=NOW, **history):
    return levels_for(row, Ranges(**history), now)


def test_the_low_marks_the_stop_and_the_high_marks_the_target_on_the_first_day_each_was_reached():
    days = {"2026-12-09": (90.0, 101.0), "2026-12-10": (85.0, 101.0), "2026-12-15": (99.0, 110.0), "2026-12-16": (99.0, 120.0)}
    assert check(idea(), days=days) == {"stop_reached_on": "2026-12-09", "target_reached_on": "2026-12-15", "levels_checked_to": "2026-12-17"}


def test_nothing_reached_keeps_only_how_far_it_was_checked():
    assert check(idea()) == {"levels_checked_to": "2026-12-17"}


def test_the_day_of_the_buy_is_not_counted_but_is_when_the_buy_was_before_the_open():
    days = {"2026-12-07": (80.0, 120.0)}
    assert check(idea(), days=days) == {"levels_checked_to": "2026-12-17"}
    early = check(idea(bought_at="2026-12-07T14:00:00+00:00"), days=days)
    assert (early["stop_reached_on"], early["target_reached_on"]) == ("2026-12-07", "2026-12-07")


def test_a_day_that_could_not_be_read_ends_the_check_until_it_can():
    days = {"2026-12-10": None, "2026-12-11": (80.0, 101.0)}
    assert check(idea(), days=days) == {"levels_checked_to": "2026-12-09"}
    assert check(idea(levels_checked_to="2026-12-09"), days=days) == {}
    found = check(idea(levels_checked_to="2026-12-09"), days={**days, "2026-12-10": (98.0, 102.0)})
    assert found == {"stop_reached_on": "2026-12-11", "levels_checked_to": "2026-12-17"}


def test_no_days_for_the_fund_means_nothing_was_checked():
    with pytest.raises(ConnectionError):
        check(idea(), fund=[])


def test_a_day_with_no_close_is_not_read_whatever_its_low_and_high_say(monkeypatch):
    none = float("nan")
    bars = {"2026-12-08": (98.0, 102.0, 100.0), "2026-12-09": (80.0, 101.0, none), "2026-12-10": (none, 101.0, 99.0)}
    rows = [(datetime.fromisoformat(day), dict(zip(("Low", "High", "Close"), bar))) for day, bar in bars.items()]
    ticker = SimpleNamespace(history=lambda **_asked: SimpleNamespace(iterrows=lambda: iter(rows)))
    monkeypatch.setitem(__import__("sys").modules, "yfinance", SimpleNamespace(Ticker=lambda _symbol: ticker))
    assert YahooRanges().daily_ranges("ZZZQ", "2026-12-08") == [("2026-12-08", 98.0, 102.0), ("2026-12-10", 99.0, 99.0)]


def test_a_day_left_out_of_both_the_share_and_the_fund_is_waited_for_and_still_marks_the_stop():
    fund = [day for day in DAYS if day != "2026-12-16"]
    assert check(idea(), days={"2026-12-16": None}, fund=fund) == {"levels_checked_to": "2026-12-15"}
    back = check(idea(levels_checked_to="2026-12-15"), days={"2026-12-16": (80.0, 101.0)})
    assert back == {"stop_reached_on": "2026-12-16", "levels_checked_to": "2026-12-17"}


def test_a_day_neither_has_after_a_week_is_taken_as_a_holiday():
    fund = [day for day in DAYS if day != "2026-12-09"]
    late = {"days": {"2026-12-09": None}, "fund": fund}
    assert check(idea(), now=datetime(2026, 12, 16, 23, 0, tzinfo=timezone.utc), **late) == {"levels_checked_to": "2026-12-08"}
    assert check(idea(), now=datetime(2026, 12, 17, 23, 0, tzinfo=timezone.utc), **late)["levels_checked_to"] == "2026-12-16"


def test_a_listed_new_york_holiday_is_not_waited_for_and_the_same_day_is_in_sydney():
    # Christmas Day 2026 is a Friday: shut in both, and only New York's holidays are listed.
    days = {"2026-12-21": (98.0, 102.0), "2026-12-22": (98.0, 102.0), "2026-12-23": (98.0, 102.0), "2026-12-24": (98.0, 102.0), "2026-12-28": (89.0, 101.0)}
    now, fund = datetime(2026, 12, 29, 23, 0, tzinfo=timezone.utc), [*DAYS, *days]
    assert check(idea(), now=now, days=days, fund=fund) == {"stop_reached_on": "2026-12-28", "levels_checked_to": "2026-12-28"}
    assert check(idea(symbol="ZZZ.AX"), now=now, days=days, fund=fund) == {"levels_checked_to": "2026-12-24"}


def test_a_day_already_kept_is_not_written_again():
    row = idea(stop_reached_on="2026-12-08", levels_checked_to="2026-12-08")
    assert check(row, days={"2026-12-09": (80.0, 101.0)}) == {"levels_checked_to": "2026-12-17"}


def test_a_level_from_before_a_split_is_read_in_todays_shares():
    # Ten new shares for each old one on the 10th. The stop of 90 is 9 now, and the days are restated.
    days = {day: (9.8, 10.2) for day in DAYS} | {"2026-12-15": (8.9, 10.0)}
    found = check(idea(), days=days, splits=[("2026-12-10", 10.0)])
    assert found == {"stop_reached_on": "2026-12-15", "levels_checked_to": "2026-12-17"}


# Sold on Friday 11 December at 1pm in New York.
FRIDAY = "2026-12-11T18:00:00+00:00"


def test_nothing_after_the_sale_counts():
    assert check(idea(sold=FRIDAY, sold_at="100"), days={"2026-12-14": (80.0, 120.0)}) == {"levels_checked_to": "2026-12-11"}
    assert check(idea(sold=FRIDAY, sold_at="100", levels_checked_to="2026-12-11")) == {}


def test_a_price_touched_on_the_day_of_the_sale_counts_only_when_the_sale_shows_it():
    days = {"2026-12-11": (89.0, 101.0)}
    # Sold at 100: the fall to 89 could have come after it.
    assert check(idea(sold=FRIDAY, sold_at="100"), days=days) == {"levels_checked_to": "2026-12-10"}
    # Sold at 89.50, below the stop, so it had been reached.
    assert check(idea(sold=FRIDAY, sold_at="89.41"), days=days) == {"stop_reached_on": "2026-12-11", "levels_checked_to": "2026-12-11"}
    # The 0.1% slip alone took this one below the stop: it was made at 90.05.
    assert check(idea(sold=FRIDAY, sold_at="89.96"), days=days) == {"levels_checked_to": "2026-12-10"}
    # And the same for a target of 110.
    days = {"2026-12-11": (99.0, 112.0)}
    assert check(idea(sold=FRIDAY, sold_at="111.39"), days=days)["target_reached_on"] == "2026-12-11"
    assert "target_reached_on" not in check(idea(sold=FRIDAY, sold_at="105"), days=days)


def test_a_sale_after_the_close_or_at_a_weekend_counts_the_whole_last_day():
    days = {"2026-12-11": (89.0, 101.0), "2026-12-14": (80.0, 120.0)}
    for sold in ("2026-12-11T22:00:00+00:00", "2026-12-13T18:00:00+00:00", "2026-12-14T14:00:00+00:00"):
        assert check(idea(sold=sold, sold_at="100"), days=days) == {"stop_reached_on": "2026-12-11", "levels_checked_to": "2026-12-11"}


def test_bought_and_sold_in_one_session_is_clear_only_when_neither_price_was_touched_that_day():
    sold = "2026-12-07T19:00:00+00:00"
    assert check(idea(sold=sold, sold_at="100")) == {"levels_checked_to": "2026-12-07"}
    assert check(idea(sold=sold, sold_at="100"), days={"2026-12-07": (89.0, 101.0)}) == {}


def test_an_australian_share_uses_sydneys_day_and_its_own_fund():
    # 11am on Monday the 7th in Sydney is still Sunday in New York. Friday's session in Sydney is over at NOW.
    row = idea(symbol="ZZZ.AX", bought_at="2026-12-07T00:00:00+00:00")
    found = check(row, days={"2026-12-07": (80.0, 120.0), "2026-12-18": (89.0, 101.0)})
    assert found == {"stop_reached_on": "2026-12-18", "levels_checked_to": "2026-12-18"}


def test_only_what_is_new_is_written_and_no_name_is_logged(caplog):
    client = Client([idea(), idea(paper_trade_id="t2", symbol="GONE"), idea(paper_trade_id="t3", levels_checked_to="2026-12-17")])
    with caplog.at_level("INFO"):
        assert label_levels(client, Ranges(), NOW) == 1
    assert client.updates == {"t1": {"levels_checked_to": "2026-12-17"}}
    assert "GONE" not in caplog.text and "ZZZQ" not in caplog.text and "history_unread=1" in caplog.text


def test_a_trade_sold_long_ago_is_left_alone():
    client = Client([idea(sold="2026-10-01T18:00:00+00:00", sold_at="100", bought_at="2026-09-28T16:00:00+00:00")])
    assert label_levels(client, Ranges(), NOW) == 0


def test_reading_nothing_at_all_is_a_failure_and_a_missing_table_is_not():
    class Missing(Exception):
        code = "42P01"

    with pytest.raises(RuntimeError):
        label_levels(Client([idea(symbol="GONE")]), Ranges(), NOW)
    assert label_levels(Client([], error=Missing()), Ranges(), NOW) == 0
    with pytest.raises(ConnectionError):
        label_levels(Client([], error=ConnectionError()), Ranges(), NOW)
    assert label_levels(None) == 0
