"""The seeded central-bank dates run out, and when they do nothing fails: the briefs and the rate
alert simply stop. This is the alarm. When it goes red, add the next year's dates from the issuing
institution's published schedule (the pages are named in macro_calendar.py)."""
from __future__ import annotations

from datetime import date

import pytest

from workers.stock_scanner.macro_calendar import FOMC_DECISION_DATES
from workers.stock_scanner.rba_schedule import RBA_DECISION_DATES

MIN_RUNWAY_DAYS = 60

CALENDARS = {"FOMC": FOMC_DECISION_DATES, "RBA": RBA_DECISION_DATES}


@pytest.mark.parametrize("name", CALENDARS)
def test_the_calendar_has_at_least_sixty_days_left(name: str) -> None:
    last = date.fromisoformat(CALENDARS[name][-1])
    left = (last - date.today()).days
    assert left >= MIN_RUNWAY_DAYS, f"{name} dates end {last} ({left} days away): add the next published schedule"


@pytest.mark.parametrize("name", CALENDARS)
def test_the_dates_are_real_weekdays_in_order(name: str) -> None:
    days = [date.fromisoformat(value) for value in CALENDARS[name]]
    assert days == sorted(set(days))
    assert all(day.weekday() < 5 for day in days)


def test_the_2027_strategy_meeting_is_not_a_rate_decision() -> None:
    assert "2027-10-27" not in FOMC_DECISION_DATES
