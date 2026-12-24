"""A name's move on its latest exchange day, worked out from stored hourly closes."""
from __future__ import annotations

from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

import pytest

from workers.stock_scanner.day_move import day_move, read_to_the_close, reading_figures

NEW_YORK = ZoneInfo("America/New_York")
SYDNEY = ZoneInfo("Australia/Sydney")


def at(month: int, day: int, hour: int, minute: int = 30) -> datetime:
    return datetime(2026, month, day, hour, minute, tzinfo=timezone.utc)


def test_the_move_is_the_last_close_of_the_day_against_the_last_close_of_the_day_before() -> None:
    closes = [(at(12, 11, 15), 99.0), (at(12, 11, 20), 100.0), (at(12, 14, 15), 101.0), (at(12, 14, 20), 103.4)]
    move, day = day_move(closes, NEW_YORK)
    assert move == pytest.approx(3.4)
    assert day == date(2026, 12, 14)  # a Monday: the Friday before is the day it is measured against


def test_a_sydney_session_that_crosses_utc_midnight_is_one_day() -> None:
    # 10:00 to 16:00 Sydney on 15 Dec is 23:00 UTC on the 14th to 05:00 UTC on the 15th.
    closes = [(at(12, 14, 4, 0), 50.0), (at(12, 14, 23, 0), 50.5), (at(12, 15, 2, 0), 50.8), (at(12, 15, 4, 0), 51.0)]
    move, day = day_move(closes, SYDNEY)
    assert move == pytest.approx(2.0)
    assert day == date(2026, 12, 15)


def test_a_us_close_is_dated_on_the_us_day_however_the_closes_are_ordered() -> None:
    closes = [(at(12, 14, 20), 103.4), (at(12, 11, 20), 100.0), (at(12, 14, 15), 101.0)]
    assert day_move(closes, NEW_YORK) == (pytest.approx(3.4), date(2026, 12, 14))


@pytest.mark.parametrize(
    "closes",
    [
        [],
        [(at(12, 14, 15), 101.0), (at(12, 14, 20), 103.4)],  # one day only
        [(at(12, 11, 20), None), (at(12, 14, 20), 103.4)],  # the day before has no close
        [(at(12, 11, 20), 0.0), (at(12, 14, 20), 103.4)],  # a zero close is not a price
    ],
)
def test_no_move_is_given_without_two_days_of_real_closes(closes) -> None:
    assert day_move(closes, NEW_YORK) is None


def test_a_time_stored_without_a_zone_is_read_as_utc() -> None:
    closes = [(datetime(2026, 12, 11, 20, 30), 100.0), (datetime(2026, 12, 14, 20, 30), 97.0)]
    assert day_move(closes, NEW_YORK) == (pytest.approx(-3.0), date(2026, 12, 14))


def test_two_days_move_is_never_given_as_one_when_a_session_is_missing() -> None:
    # Monday 21 and Wednesday 23 December are stored and Tuesday is not: Wednesday's own move is not known.
    monday, tuesday, wednesday = (at(12, 21, 20), 284.54), (at(12, 22, 20), 248.63), (at(12, 23, 20), 261.73)
    assert day_move([monday, wednesday], NEW_YORK) is None
    move, day = day_move([monday, tuesday, wednesday], NEW_YORK)
    assert (round(move, 1), day) == (5.3, date(2026, 12, 23))
    # A Tuesday stored with no price is as missing as one that is not there.
    assert day_move([monday, (at(12, 22, 20), None), wednesday], NEW_YORK) is None


def test_a_holiday_or_a_weekend_between_two_sessions_is_not_a_missing_one() -> None:
    # Thanksgiving is Thursday 26 November; the Friday after it closes at 1pm, so its last bar opens at 12:30pm.
    closes = [(at(11, 25, 20), 100.0), (at(11, 27, 17), 101.0), (at(11, 30, 20), 103.02)]
    assert day_move(closes[:2], NEW_YORK) == (pytest.approx(1.0), date(2026, 11, 27))
    assert day_move(closes, NEW_YORK) == (pytest.approx(2.0), date(2026, 11, 30))


@pytest.mark.parametrize("cut", [0, 1])
def test_a_day_whose_last_bar_is_not_stored_gives_no_move(cut) -> None:
    closes = [(at(12, 14, 20), 100.0), (at(12, 15, 20), 103.4)]
    closes[cut] = (closes[cut][0].replace(hour=19), closes[cut][1])  # the 2:30pm bar in New York
    assert day_move(closes, NEW_YORK) is None


def test_a_weekday_with_no_sydney_bars_leaves_the_figure_off() -> None:
    # Tuesday 15 December has no bars, and there is no Australian calendar here to say it was a holiday.
    closes = [(at(12, 14, 4, 0), 50.0), (at(12, 16, 4, 0), 51.0)]
    assert day_move(closes, SYDNEY) is None


def test_the_last_bar_of_a_session() -> None:
    assert read_to_the_close(at(12, 14, 20), NEW_YORK) and not read_to_the_close(at(12, 14, 19), NEW_YORK)
    assert read_to_the_close(at(12, 24, 17), NEW_YORK)  # Christmas Eve closes at 1pm
    assert read_to_the_close(at(7, 14, 19), NEW_YORK)  # 3:30pm in summer time
    assert read_to_the_close(at(12, 15, 4, 0), SYDNEY) and not read_to_the_close(at(12, 15, 3, 0), SYDNEY)


def test_an_alert_in_the_middle_of_a_day_says_the_move_so_far_and_that_the_day_is_open() -> None:
    friday, monday = (at(12, 11, 20), 100.0), (at(12, 14, 17), 103.4)
    assert reading_figures([friday, monday], NEW_YORK) == {"session_closed": False, "day_change_pct": 3.4}
    assert reading_figures([friday, (at(12, 14, 20), 98.0)], NEW_YORK) == {"session_closed": True, "day_change_pct": -2.0}
    # Friday is missing, or not stored to its close: there is no day's move to give.
    assert reading_figures([(at(12, 10, 20), 100.0), monday], NEW_YORK) == {"session_closed": False}
    assert reading_figures([(at(12, 11, 19), 100.0), monday], NEW_YORK) == {"session_closed": False}
    assert reading_figures([], NEW_YORK) == {}
