from datetime import date, datetime, timedelta, timezone

import pytest

from workers.stock_scanner import call_outcomes
from workers.stock_scanner.call_outcomes import label_calls, outcome_for

NOW = datetime(2027, 1, 15, 22, 0, tzinfo=timezone.utc)


SHUT = {"2026-12-25", "2027-01-01"}


def trading_days(start: date, count: int) -> list[str]:
    days: list[str] = []
    day = start
    while len(days) < count:
        day += timedelta(days=1)
        if day.weekday() < 5 and day.isoformat() not in SHUT:
            days.append(day.isoformat())
    return days


class History:
    def __init__(self, closes, splits=(), fail=()):
        self.closes, self.split_list, self.fail = closes, list(splits), set(fail)

    def splits(self, symbol):
        return self.split_list

    def daily_closes(self, symbol, after):
        if symbol in self.fail:
            raise ConnectionError(symbol)
        return self.closes


def row(**over):
    return {"id": "1", "symbol": "AAA", "price": "100", "called_at": "2026-12-01T15:00:00Z", "return_5d": None, "return_20d": None, "return_60d": None, **over}


def series(count, start=date(2026, 12, 1)):
    return [(day, 100.0 + index + 1) for index, day in enumerate(trading_days(start, count))]


def test_fills_only_the_horizons_that_have_closed():
    update = outcome_for(row(), History(series(21)), NOW)
    assert update == {"close_5d": 105.0, "return_5d": 5.0, "close_20d": 120.0, "return_20d": 20.0}


def test_a_horizon_already_kept_is_not_rewritten():
    update = outcome_for(row(return_5d="9"), History(series(21)), NOW)
    assert "return_5d" not in update and update["return_20d"] == 20.0


def test_todays_unfinished_bar_does_not_count():
    closes = series(5)
    now = datetime.fromisoformat(f"{closes[-1][0]}T17:00:00+00:00")
    assert outcome_for(row(), History(closes), now) == {}


def without(closes, *days):
    return [(day, close) for day, close in closes if day not in days]


def test_a_day_lost_before_the_result_changes_nothing():
    # The fifth trading day after 1 December is the 8th, whatever came back for the 3rd.
    assert outcome_for(row(), History(without(series(9), "2026-12-03")), NOW) == {"close_5d": 105.0, "return_5d": 5.0}


def test_a_result_whose_own_day_was_lost_is_not_taken_from_the_next():
    lost = without(series(21), "2026-12-08")
    assert outcome_for(row(), History(lost), NOW) == {"close_20d": 120.0, "return_20d": 20.0}
    assert outcome_for(row(), History(series(21)), NOW)["return_5d"] == 5.0


@pytest.mark.parametrize(
    ("symbol", "called_at", "fifth"),
    [
        # New York is shut on the 25th, and its short day on the 24th counts.
        ("AAA", "2026-12-18T15:00:00Z", "2026-12-28"),
        # The ASX is shut on the 28th as well.
        ("AAA.AX", "2026-12-18T01:00:00Z", "2026-12-29"),
    ],
)
def test_the_days_are_the_exchanges_own(symbol, called_at, fifth):
    # A price on every day of the month, holidays and weekends too: the calendar decides, not the days that came back.
    closes = [(f"2026-12-{day:02d}", float(day)) for day in range(1, 32)]
    assert outcome_for(row(symbol=symbol, called_at=called_at), History(closes), NOW)["close_5d"] == float(fifth[-2:])


def test_past_the_end_of_the_calendar_no_day_is_guessed():
    closes = [(f"2028-01-{day:02d}", 100.0) for day in range(1, 32)]
    now = datetime(2028, 2, 20, 22, 0, tzinfo=timezone.utc)
    late = {"called_at": "2027-12-29T15:00:00Z"}
    assert outcome_for(row(symbol="AAA.AX", **late), History(closes), now) == {}
    assert "return_5d" in outcome_for(row(**late), History(closes), now)


def test_a_split_since_the_call_restates_the_price_seen():
    closes = [(day, value / 10) for day, value in series(5)]
    update = outcome_for(row(), History(closes, splits=[(closes[2][0], 10.0)]), NOW)
    assert update["return_5d"] == 5.0


def test_an_asx_call_is_dated_on_its_own_exchange():
    # 1 Dec 23:30 UTC is already 2 Dec in Sydney, so 2 Dec's close is the call day, not day one.
    seen = []

    class Recording(History):
        def daily_closes(self, symbol, after):
            seen.append(after)
            return []

    outcome_for(row(symbol="AAA.AX", called_at="2026-12-01T23:30:00Z"), Recording([]), NOW)
    assert seen == ["2026-12-02"]


class Query:
    def __init__(self, rows, error=None):
        self.rows, self.error, self.updates = rows, error, []
        self.pending = None

    def table(self, name):
        assert name == "call_records"
        self.pending = None
        return self

    def select(self, *_):
        return self

    def or_(self, still_open):
        self.still_open = still_open
        return self

    def order(self, *_):
        return self

    def range(self, start, end):
        self.window = (start, end + 1)
        return self

    def update(self, values):
        self.pending = values
        return self

    def eq(self, column, value):
        self.updates.append((value, self.pending))
        return self

    def execute(self):
        if self.error:
            raise self.error
        start, end = getattr(self, "window", (0, len(self.rows)))
        return type("Result", (), {"data": self.rows[start:end]})()


def test_one_unreadable_name_does_not_stop_the_rest_and_no_name_is_logged(caplog):
    client = Query([row(symbol="ZZZQ", id="bad"), row(id="good")])
    with caplog.at_level("INFO"):
        assert label_calls(client, History(series(5), fail={"ZZZQ"}), NOW) == 1
    assert [identifier for identifier, _ in client.updates] == ["good"]
    assert "ZZZQ" not in caplog.text and "history_unread=1" in caplog.text


def test_reading_no_history_at_all_is_a_failure():
    with pytest.raises(RuntimeError):
        label_calls(Query([row()]), History([], fail={"AAA"}), NOW)


def test_a_table_not_yet_created_is_skipped_and_other_errors_are_not():
    class Missing(Exception):
        code = "PGRST205"

    assert label_calls(Query([], error=Missing()), History([]), NOW) == 0
    with pytest.raises(ConnectionError):
        label_calls(Query([], error=ConnectionError()), History([]), NOW)
    assert label_calls(None) == 0
    assert call_outcomes.HORIZONS == (5, 20, 60)


def test_calls_past_the_first_thousand_are_still_measured():
    client = Query([row(id=str(index)) for index in range(1005)])
    assert label_calls(client, History(series(5)), NOW) == 1005
    assert client.still_open == "return_5d.is.null,return_20d.is.null,return_60d.is.null"


def test_history_is_asked_once_a_symbol(monkeypatch):
    import sys
    from types import SimpleNamespace

    asked = []
    empty = SimpleNamespace(empty=True)
    ticker = lambda symbol: SimpleNamespace(history=lambda **kwargs: asked.append(symbol) or empty)
    monkeypatch.setitem(sys.modules, "yfinance", SimpleNamespace(Ticker=ticker))
    history = call_outcomes.YahooHistory()
    history.daily_closes("AAA", "2026-12-01")
    history.daily_closes("AAA", "2026-12-02")
    assert asked == ["AAA"]
