from datetime import date, datetime, timedelta, timezone

import pytest

from workers.stock_scanner.paper_idea_outcomes import STILL_OPEN, label_pretend_buys

NOW = datetime(2027, 1, 15, 22, 0, tzinfo=timezone.utc)
BOUGHT = "2026-12-01T15:00:00+00:00"


def series(count, base, step):
    """A close for each trading day after the buy, each `step` above the last. New York is shut on 25 December."""
    closes, day = [], date(2026, 12, 1)
    while len(closes) < count:
        day += timedelta(days=1)
        if day.weekday() < 5 and day != date(2026, 12, 25):
            closes.append((day.isoformat(), base + step * (len(closes) + 1)))
    return closes


class History:
    def __init__(self, closes, splits=None):
        self.closes, self.split_list = closes, splits or {}

    def splits(self, symbol):
        return self.split_list.get(symbol, [])

    def daily_closes(self, symbol, after):
        if symbol not in self.closes:
            raise ConnectionError(symbol)
        return self.closes[symbol]


def idea(**over):
    return {
        "paper_trade_id": "t1", "symbol": "ZZZQ", "bought_at": BOUGHT, "entry_price": "100", "index_symbol": "QQQ", "index_entry_price": "500",
        "return_5d": None, "return_20d": None, "return_60d": None, "index_return_5d": None, "index_return_20d": None, "index_return_60d": None,
        "paper_trades": {"entry_price": "100"}, **over,
    }


class Client:
    """Keeps every update. `rows` is what the query for open ideas answers with."""

    def __init__(self, rows, error=None):
        self.rows, self.error, self.updates, self.pending, self.window = rows, error, {}, None, None

    def table(self, name):
        assert name == "paper_trade_ideas"
        self.pending = None
        return self

    def select(self, *_):
        return self

    or_ = order = select

    def range(self, start, end):
        self.window = (start, end + 1)
        return self

    def update(self, values):
        self.pending = values
        return self

    def eq(self, column, value):
        assert column == "paper_trade_id"
        self.updates[value] = self.pending
        return self

    def execute(self):
        if self.error:
            raise self.error
        return type("Result", (), {"data": self.rows[slice(*self.window)]})()


BOTH = {"ZZZQ": series(21, 100, 1), "QQQ": series(21, 500, 5)}


def test_keeps_the_share_and_the_index_side_by_side_for_the_days_that_have_closed():
    client = Client([idea()])
    assert label_pretend_buys(client, History(BOTH), NOW) == 1
    assert client.updates["t1"] == {
        "return_5d": 5.0, "return_20d": 20.0, "index_return_5d": 5.0, "index_return_20d": 20.0, "results_updated_at": NOW.isoformat(),
    }


def test_a_result_already_kept_is_not_written_again():
    client = Client([idea(return_5d="9", index_return_5d="8")])
    label_pretend_buys(client, History(BOTH), NOW)
    assert {"return_5d", "index_return_5d"}.isdisjoint(client.updates["t1"])


def test_nothing_is_written_before_the_fifth_day():
    client = Client([idea()])
    assert label_pretend_buys(client, History({"ZZZQ": series(4, 100, 1), "QQQ": series(4, 500, 5)}), NOW) == 0
    assert client.updates == {}


def bought_on_sunday(price_day, **over):
    """Sunday 6 December 2026 in New York, at Friday the 4th's close."""
    return idea(bought_at="2026-12-06T18:00:00+00:00", paper_trades={"entry_price": "100", "price_day": price_day}, **over)


# Closes of 101 on Wednesday 2 December, 102 on Thursday, 103 on Friday the 4th, and so on.
@pytest.mark.parametrize(
    ("price_day", "fifth_close"),
    [
        ("2026-12-04", 108),  # Monday the 7th is the first day, so the fifth is Friday the 11th.
        ("2026-12-03", 107),  # A price from Thursday starts on Friday.
        (None, 108),  # Kept before the day was: counted from the Sunday, which is the same Monday.
        ("2026-12-09", 108),  # A price cannot be from after the buy.
        ("soon", 108),
    ],
)
def test_the_days_are_counted_from_the_day_the_price_is_from(price_day, fifth_close):
    client = Client([bought_on_sunday(price_day)])
    label_pretend_buys(client, History(BOTH), NOW)
    assert client.updates["t1"]["return_5d"] == fifth_close - 100
    assert client.updates["t1"]["index_return_5d"] == (fifth_close - 100)  # 5 on 500 a day is the same 1%.


def test_a_morning_buy_at_the_last_close_counts_that_day_as_the_first():
    # 9am on Monday the 7th in New York, before the open, at Friday's close.
    row = idea(bought_at="2026-12-07T14:00:00+00:00", paper_trades={"entry_price": "103", "price_day": "2026-12-04"}, entry_price="103")
    client = Client([row])
    label_pretend_buys(client, History(BOTH), NOW)
    assert client.updates["t1"]["return_5d"] == round((108 / 103 - 1) * 100, 4)


def test_a_split_between_the_price_and_the_buy_is_counted():
    closes = [(day, value / 10) for day, value in series(21, 100, 1)]
    row = idea(bought_at="2026-12-07T14:00:00+00:00", paper_trades={"entry_price": "100", "price_day": "2026-12-04"})
    client = Client([row])
    label_pretend_buys(client, History({**BOTH, "ZZZQ": closes}, {"ZZZQ": [("2026-12-07", 10.0)]}), NOW)
    assert client.updates["t1"]["return_5d"] == 8.0


def test_a_share_split_since_the_buy_does_not_read_as_a_loss():
    closes = [(day, value / 10) for day, value in series(5, 100, 1)]
    client = Client([idea()])
    label_pretend_buys(client, History({**BOTH, "ZZZQ": closes}, {"ZZZQ": [(closes[2][0], 10.0)]}), NOW)
    assert client.updates["t1"]["return_5d"] == 5.0


def test_the_shares_result_is_kept_without_the_index_and_the_index_is_filled_in_later_over_the_same_days():
    # The 8th is the fifth trading day after the buy, and the index has no price for it.
    lost = {**BOTH, "QQQ": [(day, close) for day, close in BOTH["QQQ"] if day != "2026-12-08"]}
    client = Client([idea()])
    label_pretend_buys(client, History(lost), NOW)
    first = client.updates["t1"]
    assert first["return_5d"] == 5.0 and "index_return_5d" not in first
    assert (first["return_20d"], first["index_return_20d"]) == (20.0, 20.0)

    # A later night has the index's 8th. The share's own price for it reads differently now, and is not written again.
    kept = {key: value for key, value in first.items() if "return" in key}
    changed = [(day, 999.0 if day == "2026-12-08" else close) for day, close in BOTH["ZZZQ"]]
    client = Client([idea(**kept)])
    label_pretend_buys(client, History({**BOTH, "ZZZQ": changed}), NOW)
    assert client.updates["t1"] == {"index_return_5d": 5.0, "results_updated_at": NOW.isoformat()}


def test_the_index_is_filled_in_on_a_night_the_share_cannot_be_read():
    client = Client([idea(return_5d="5", return_20d="20"), idea(paper_trade_id="t2", symbol="YYYQ")])
    label_pretend_buys(client, History({"YYYQ": BOTH["ZZZQ"], "QQQ": BOTH["QQQ"]}), NOW)
    assert client.updates["t1"] == {"index_return_5d": 5.0, "index_return_20d": 20.0, "results_updated_at": NOW.isoformat()}


def test_the_index_is_never_kept_before_the_share():
    lost = {**BOTH, "ZZZQ": [(day, close) for day, close in BOTH["ZZZQ"] if day != "2026-12-08"]}
    client = Client([idea()])
    label_pretend_buys(client, History(lost), NOW)
    assert client.updates["t1"] == {"return_20d": 20.0, "index_return_20d": 20.0, "results_updated_at": NOW.isoformat()}


def test_a_buy_is_asked_for_again_until_every_result_and_its_index_is_in():
    assert STILL_OPEN.split(",and(")[0] == "return_5d.is.null,return_20d.is.null,return_60d.is.null"
    for days in (5, 20, 60):
        assert f"and(index_entry_price.not.is.null,index_return_{days}d.is.null)" in STILL_OPEN


def test_a_day_lost_before_the_result_moves_neither_to_another_day():
    history = {**BOTH, "ZZZQ": [(day, close) for day, close in BOTH["ZZZQ"] if day != "2026-12-03"]}
    client = Client([idea()])
    label_pretend_buys(client, History(history), NOW)
    assert (client.updates["t1"]["return_5d"], client.updates["t1"]["index_return_5d"]) == (5.0, 5.0)


def test_no_index_result_is_made_up_when_its_price_was_never_read():
    client = Client([idea(index_entry_price=None)])
    label_pretend_buys(client, History(BOTH), NOW)
    assert not any(key.startswith("index_") for key in client.updates["t1"])


def test_the_price_paid_comes_from_the_trade_when_the_idea_has_none():
    client = Client([idea(entry_price=None)])
    label_pretend_buys(client, History(BOTH), NOW)
    assert client.updates["t1"]["return_5d"] == 5.0


def test_no_name_is_logged(caplog):
    client = Client([idea(), idea(paper_trade_id="t2", symbol="NOPE")])
    with caplog.at_level("INFO"):
        label_pretend_buys(client, History(BOTH), NOW)
    assert "NOPE" not in caplog.text and "ZZZQ" not in caplog.text and "history_unread=1" in caplog.text


def test_reading_no_history_at_all_is_a_failure():
    with pytest.raises(RuntimeError):
        label_pretend_buys(Client([idea()]), History({}), NOW)


def test_a_table_not_yet_created_is_skipped_and_other_errors_are_not():
    class Missing(Exception):
        code = "PGRST205"

    assert label_pretend_buys(Client([], error=Missing()), History({}), NOW) == 0
    with pytest.raises(ConnectionError):
        label_pretend_buys(Client([], error=ConnectionError()), History({}), NOW)
    assert label_pretend_buys(None) == 0
