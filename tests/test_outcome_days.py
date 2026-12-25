"""A setup's result is read at its own hour on the Nth day its exchange trades, never by counting hourly prices."""

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest

from tests.test_signal_engine import settings
from tests.trading_bars import bar_times
from workers.stock_scanner.models import Candle
from workers.stock_scanner.outcome_baseline import MIN_NAMES, CloseSeries, Yardsticks
from workers.stock_scanner.outcome_days import HORIZON_DAYS, price_time_on_day
from workers.stock_scanner.outcome_job import label_outcomes

NEW_YORK = ZoneInfo("America/New_York")
SYDNEY = ZoneInfo("Australia/Sydney")
# The two days since June that closed early, each with four hourly prices and not seven.
EARLY = {"2026-11-27": 4, "2026-12-24": 4}


def ny(day: str, clock: str) -> datetime:
    """A New York wall-clock time, as the UTC instant the candles are stored at."""
    return datetime.fromisoformat(f"{day}T{clock}").replace(tzinfo=NEW_YORK).astimezone(timezone.utc)


def december() -> list[datetime]:
    """Every hourly bar from Thursday 17 December 2026 to the year's end: 24 December closes early, the 25th is shut."""
    return bar_times(ny("2026-12-17", "09:30"), 400, bars_on=EARLY)[:60]


def november() -> list[datetime]:
    """From Friday 20 November 2026: Thanksgiving on the 26th is shut and the 27th closes early."""
    return bar_times(ny("2026-11-20", "09:30"), 400, bars_on=EARLY)[:46]


def test_the_sample_days_are_the_real_ones() -> None:
    days = sorted({at.astimezone(NEW_YORK).date().isoformat() for at in december()})
    assert days == ["2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-28", "2026-12-29", "2026-12-30"]
    assert [at.astimezone(NEW_YORK).strftime("%H:%M") for at in december() if at.astimezone(NEW_YORK).day == 24] == ["09:30", "10:30", "11:30", "12:30"]
    assert "2026-11-26" not in {at.astimezone(NEW_YORK).date().isoformat() for at in november()}


@pytest.mark.parametrize(
    ("flagged", "days", "read_from", "the_old_count_read"),
    [
        # Flagged late on the 23rd: a day on is the 24th, which closed at 1pm, so its last price. Seven prices on is the 28th.
        (ny("2026-12-23", "15:30"), 1, ny("2026-12-24", "12:30"), ny("2026-12-28", "11:30")),
        (ny("2026-12-23", "13:30"), 1, ny("2026-12-24", "12:30"), ny("2026-12-28", "09:30")),
        # Flagged before 1pm: the 24th has that hour, and the old count agreed.
        (ny("2026-12-23", "12:30"), 1, ny("2026-12-24", "12:30"), ny("2026-12-24", "12:30")),
        # Five days from the 17th is the 24th itself.
        (ny("2026-12-17", "15:30"), 5, ny("2026-12-24", "12:30"), ny("2026-12-28", "11:30")),
        # Five days across the early close: the right day either way, but the old count was three hours late.
        (ny("2026-12-22", "09:30"), 5, ny("2026-12-30", "09:30"), ny("2026-12-30", "12:30")),
    ],
)
def test_christmas_eve_2026_cannot_push_a_result_a_day_late(flagged, days, read_from, the_old_count_read) -> None:
    times = december()
    assert price_time_on_day(times, "NVDA", flagged, days) == read_from
    assert times[times.index(flagged) + 7 * days] == the_old_count_read


@pytest.mark.parametrize(
    ("flagged", "days", "read_from", "the_old_count_read"),
    [
        # A day on from Wednesday the 25th is Friday the 27th: Thanksgiving is not a trading day.
        (ny("2026-11-25", "14:30"), 1, ny("2026-11-27", "12:30"), ny("2026-11-30", "10:30")),
        (ny("2026-11-25", "10:30"), 1, ny("2026-11-27", "10:30"), ny("2026-11-27", "10:30")),
        (ny("2026-11-20", "09:30"), 5, ny("2026-11-30", "09:30"), ny("2026-11-30", "12:30")),
        (ny("2026-11-20", "15:30"), 5, ny("2026-11-30", "15:30"), ny("2026-12-01", "11:30")),
    ],
)
def test_the_friday_after_thanksgiving_2026_cannot_either(flagged, days, read_from, the_old_count_read) -> None:
    times = november()
    assert price_time_on_day(times, "NVDA", flagged, days) == read_from
    assert times[times.index(flagged) + 7 * days] == the_old_count_read


def test_nothing_is_read_until_that_hour_has_a_price_at_or_after_it() -> None:
    flagged = ny("2026-12-23", "15:30")
    times = december()
    # At 1pm on the 24th the day could still be trading: its 12:30 price is not yet taken for its close.
    assert price_time_on_day([at for at in times if at <= ny("2026-12-24", "12:30")], "NVDA", flagged, 1) is None
    # The first price of the 28th shows the 24th ended at 12:30.
    assert price_time_on_day([at for at in times if at <= ny("2026-12-28", "09:30")], "NVDA", flagged, 1) == ny("2026-12-24", "12:30")
    assert price_time_on_day([], "NVDA", flagged, 1) is None


def test_a_day_with_no_price_gives_no_result_never_another_days() -> None:
    without_the_24th = [at for at in december() if at.astimezone(NEW_YORK).day != 24]
    assert price_time_on_day(without_the_24th, "NVDA", ny("2026-12-23", "15:30"), 1) is None


def test_a_lost_hour_is_read_from_the_same_day() -> None:
    times = december()
    lost = [at for at in times if at != ny("2026-12-22", "11:30")]
    assert price_time_on_day(lost, "NVDA", ny("2026-12-21", "11:30"), 1) == ny("2026-12-22", "10:30")
    # The day's first hour is lost: its next price, not the day before's close.
    lost_first = [at for at in times if at != ny("2026-12-22", "09:30")]
    assert price_time_on_day(lost_first, "NVDA", ny("2026-12-21", "09:30"), 1) == ny("2026-12-22", "10:30")


def test_the_hour_is_the_exchanges_own_when_the_clocks_change() -> None:
    # New York's clocks went back on Sunday 1 November 2026: 3:30pm is 19:30 UTC on the Friday and 20:30 on the Monday.
    times = bar_times(ny("2026-10-30", "09:30"), 21)
    flagged = datetime(2026, 10, 30, 19, 30, tzinfo=timezone.utc)
    assert price_time_on_day(times, "NVDA", flagged, 1) == datetime(2026, 11, 2, 20, 30, tzinfo=timezone.utc)


def test_an_australian_share_goes_by_the_asx_calendar_and_sydneys_clock() -> None:
    # Friday 3 July 2026 is a holiday in New York and an ordinary day in Sydney.
    opened = datetime.fromisoformat("2026-07-02T10:00").replace(tzinfo=SYDNEY).astimezone(timezone.utc)
    times = bar_times(opened, 21, symbol="CBA.AX")
    assert price_time_on_day(times, "CBA.AX", opened, 1) == datetime.fromisoformat("2026-07-03T10:00").replace(tzinfo=SYDNEY)
    assert price_time_on_day(times, "CBA.AX", opened, 2) == datetime.fromisoformat("2026-07-06T10:00").replace(tzinfo=SYDNEY)


def test_a_day_outside_the_calendar_is_not_guessed() -> None:
    before = datetime(2025, 12, 30, 15, 0, tzinfo=timezone.utc)
    assert price_time_on_day([before + timedelta(hours=n) for n in range(200)], "NVDA", before, 1) is None


class Repo:
    def __init__(self, signals: list[dict], candles: list[Candle]) -> None:
        self.signals, self.candles = signals, candles

    def load_signals_for_outcomes(self, since, statuses, timeframe):
        return self.signals

    def load_candles_from(self, symbol, timeframe, start):
        return [c for c in self.candles if c.candle_time >= start]


def candles(times: list[datetime]) -> list[Candle]:
    """One a bar, each a dollar above the last from 100, so a result names the bar it was read from."""
    return [
        Candle(symbol="NVDA", timeframe="1h", candle_time=at, open=100.0 + n, high=100.0 + n, low=100.0 + n, close=100.0 + n,
               adjusted_close=100.0 + n, volume=1.0, source="test")
        for n, at in enumerate(times)
    ]


def signal(at: datetime) -> dict:
    return {"symbol": "NVDA", "candle_time": at.isoformat(), "signal_type": "t", "signal_status": "strong_setup", "signal_score": 80}


def test_the_nightly_job_saves_the_close_of_the_early_day_not_the_next_days_price() -> None:
    times = december()
    flagged = ny("2026-12-23", "15:30")
    entry, close_of_the_24th = 100.0 + times.index(flagged), 100.0 + times.index(ny("2026-12-24", "12:30"))
    outcomes, _ = label_outcomes(Repo([signal(flagged)], candles(times)), settings(), now=ny("2026-12-31", "09:00"))
    assert outcomes[0].return_1d == pytest.approx((close_of_the_24th - entry) / entry * 100)
    assert outcomes[0].return_5d is None  # five days on is 31 December, which has no price yet
    assert outcomes[0].sample_horizon_bars == {"rule": "trading_days", **HORIZON_DAYS}


def test_a_five_day_result_across_the_early_close_is_followed_up_from_the_right_hour() -> None:
    times = december()
    flagged = ny("2026-12-22", "09:30")
    entry, same_hour = 100.0 + times.index(flagged), 100.0 + times.index(ny("2026-12-30", "09:30"))
    outcomes, followups = label_outcomes(Repo([signal(flagged)], candles(times)), settings(), now=ny("2026-12-31", "09:00"))
    assert outcomes[0].return_5d == pytest.approx((same_hour - entry) / entry * 100)
    assert len(followups) == 1


def test_the_yardsticks_are_measured_to_the_same_hour_as_the_result() -> None:
    times = december()
    flagged = ny("2026-12-23", "15:30")
    at_start, at_close = times.index(flagged), times.index(ny("2026-12-24", "12:30"))
    # Every scanned name rose 4% by the close of the 24th and 30% by the 28th; the index 2% and 50%.
    def moved(by_close: float, later: float) -> CloseSeries:
        return CloseSeries.build((at, 100.0 if n <= at_start else 100.0 + by_close if n <= at_close else 100.0 + later) for n, at in enumerate(times))

    names = {f"N{n}": moved(4.0, 30.0) for n in range(MIN_NAMES)}
    fields = Yardsticks(names, moved(2.0, 50.0), HORIZON_DAYS).fields("N0", flagged)
    assert fields["scan_return_1d"] == pytest.approx(4.0)
    assert fields["index_return_1d"] == pytest.approx(2.0)
    # A name that is no longer scanned is still measured over its own hours, when its closes are handed in.
    assert Yardsticks(names, None, HORIZON_DAYS).fields("GONE", flagged)["scan_return_1d"] is None
    assert Yardsticks(names, None, HORIZON_DAYS).fields("GONE", flagged, moved(9.0, 9.0))["scan_return_1d"] == pytest.approx(4.0)
