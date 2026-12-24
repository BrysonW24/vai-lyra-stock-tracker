"""A name's move on its latest exchange day, worked out from stored hourly closes."""
from __future__ import annotations

from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

import pytest

from workers.stock_scanner.day_move import day_move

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
