"""The two market pictures (workers/indicators/turning.py): what counts, what is left out, and where they are kept."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

import pytest

from workers.indicators import sources, turning
from workers.indicators.compile import compile_day
from workers.indicators.read_guard import NameBook, facts_from_summary
from workers.indicators.registry import load_registry, yahoo_symbols
from workers.world_sessions.sessions import load_contract

LAST = date(2026, 12, 11)
SESSION = LAST.isoformat()


def days(count: int) -> list[str]:
    out, day = [], LAST
    while len(out) < count:
        if day.weekday() < 5:
            out.append(day.isoformat())
        day -= timedelta(days=1)
    return out[::-1]


def steady(count: int, step: float, start: float = 100.0) -> list[tuple[str, float]]:
    """A price that moves by the same amount every session."""
    return [(day, start + step * i) for i, day in enumerate(days(count))]


# --- holding up ----------------------------------------------------------------------------------------

def test_a_rising_name_is_above_its_average_and_a_falling_one_is_not():
    raw = {"UP": steady(400, 0.1), "ALSO": steady(400, 0.2), "DOWN": steady(400, -0.1)}
    got = turning.holding_up(raw, ["UP", "ALSO", "DOWN"], SESSION)
    assert got["as_of"] == SESSION and got["names"] == 3
    assert all(day[1:] == [2, 3] for day in got["days"])


def test_the_last_month_is_every_session_and_the_rest_of_the_year_one_a_week():
    kept = [day[0] for day in turning.holding_up({"A": steady(400, 0.1)}, ["A"], SESSION)["days"]]
    year = days(turning.YEAR)
    assert kept[-21:] == year[-21:]
    assert kept[:-21] == [day for i, day in enumerate(reversed(year)) if i > 20 and i % 5 == 0][::-1]
    assert kept[0] <= year[4] and len(kept) < 70


def test_the_count_changes_on_the_day_a_name_crosses():
    turned = steady(100, 0.1)
    turned[-1] = (SESSION, 1.0)
    got = turning.holding_up({"A": turned, "B": steady(100, 0.1)}, ["A", "B"], SESSION)
    assert [day[1:] for day in got["days"][-2:]] == [[2, 2], [1, 2]]


def test_a_name_too_new_or_not_read_is_not_counted_and_a_day_with_too_few_is_left_out():
    raw = {name: steady(400, 0.1) for name in "ABCDEFGH"} | {"NEW": steady(20, 0.1)}
    got = turning.holding_up(raw, [*"ABCDEFGH", "NEW", "LOST"], SESSION)
    assert got["days"][-1] == [SESSION, 8, 8] and got["names"] == 10
    few = turning.holding_up(raw, ["A", "NEW", "LOST"], SESSION)
    assert few["days"] == [] and few["as_of"] is None


def test_a_price_after_the_session_is_never_used():
    raw = {"A": [*steady(100, 0.1), ("2026-12-14", 1.0)]}
    assert turning.holding_up(raw, ["A"], SESSION)["days"][-1] == [SESSION, 1, 1]


# --- themes against the index --------------------------------------------------------------------------

def flat_then(final: float) -> list[tuple[str, float]]:
    """100 every session, then `final` on the last one."""
    return [(day, 100.0) for day in days(60)][:-1] + [(SESSION, final)]


def one(got: dict, theme: str = "t") -> dict:
    return next(entry for entry in got["themes"] if entry["theme"] == theme)


def test_a_theme_is_its_companies_plain_average_less_the_index():
    raw = {"A": flat_then(110), "B": flat_then(104), "C": flat_then(100), turning.INDEX: flat_then(102)}
    got = one(turning.themes_against_index(raw, {"t": ["A", "B", "C"]}, SESSION))
    # (10 + 4 + 0) / 3 less 2.
    assert got["points"][-1] == {"on": SESSION, "ahead": pytest.approx(2.67), "week": pytest.approx(2.67)}
    assert [point["on"] for point in got["points"]] == [days(60)[i] for i in (-16, -11, -6, -1)]
    assert all(point["ahead"] == 0 == point["week"] for point in got["points"][:-1])


def test_the_month_and_the_week_are_measured_apart():
    series = dict(steady(60, 0.0))
    for day in days(10):  # it fell ten sessions ago and has come part of the way back this week
        series[day] = 80.0
    for day in days(3):
        series[day] = 90.0
    raw = {name: sorted(series.items()) for name in "ABC"} | {turning.INDEX: steady(60, 0.0)}
    latest = one(turning.themes_against_index(raw, {"t": [*"ABC"]}, SESSION))["points"][-1]
    assert latest["ahead"] == pytest.approx(-10) and latest["week"] == pytest.approx(12.5)


def test_a_theme_with_too_few_companies_gives_no_figure_and_says_how_many_it_has():
    raw = {"A": flat_then(110), "B": flat_then(110), turning.INDEX: flat_then(102)}
    got = one(turning.themes_against_index(raw, {"t": ["A", "B", "C", "D"]}, SESSION))
    assert got == {"theme": "t", "companies": 4, "counted": 2, "points": []}


def test_a_theme_whose_companies_have_no_close_today_is_not_drawn_from_older_days():
    raw = {name: flat_then(110)[:-1] for name in "ABC"} | {turning.INDEX: flat_then(102)}
    assert one(turning.themes_against_index(raw, {"t": [*"ABC"]}, SESSION))["points"] == []


def test_no_index_means_no_theme_is_drawn():
    got = turning.themes_against_index({name: flat_then(110) for name in "ABC"}, {"t": [*"ABC"]}, SESSION)
    assert got["as_of"] is None and one(got)["points"] == []


# --- the lists and the store ---------------------------------------------------------------------------

def test_every_theme_has_enough_us_companies_to_be_drawn_and_none_listed_abroad():
    themes = turning.theme_companies()
    assert len(themes) == 11
    assert all(len(companies) >= turning.MIN_COMPANIES for companies in themes.values())
    assert not [name for companies in themes.values() for name in companies if "." in name]


def test_the_days_summary_carries_both_and_the_daily_read_is_told_neither():
    registry = load_registry()
    raw = {symbol: steady(400, 0.1) for symbol in yahoo_symbols(registry)} | {name: steady(400, 0.3) for name in "ABC"}
    now = datetime(2026, 12, 11, 21, 10, tzinfo=timezone.utc)
    _, summary = compile_day(registry, raw, [*"ABC"], load_contract(), now, 5, {}, themes={"t": [*"ABC"]})
    assert summary["holding_up"]["days"][-1] == [SESSION, 3, 3]
    assert one(summary["themes_against_index"])["points"][-1]["on"] == SESSION
    without = {key: value for key, value in summary.items() if key not in ("holding_up", "themes_against_index")}
    book = NameBook(registry)
    assert facts_from_summary(summary, registry, book) == facts_from_summary(without, registry, book)


# --- how much is asked for -----------------------------------------------------------------------------

def test_a_company_read_only_for_its_theme_is_asked_for_three_months_and_no_name_twice(monkeypatch):
    asked: list[str] = []

    class Answer:
        def raise_for_status(self):
            return None

        def json(self):
            return {"chart": {"result": [{}]}}

    monkeypatch.setattr(sources.requests, "get", lambda url, headers, timeout: (asked.append(url), Answer())[1])
    registry = {"charts": [{"id": "I1", "source": "yahoo", "series": "^GSPC", "exchange": "US"}], "etfs": []}
    waits: list[float] = []
    sources.fetch_all(registry, ["AAPL"], load_contract(), datetime(2026, 12, 11, 21, 10, tzinfo=timezone.utc), 5,
                      recent=["RKLB", "AAPL"], pause=waits.append)
    spans = {url.partition("/chart/")[2].partition("?")[0]: url.rpartition("range=")[2] for url in asked}
    assert spans == {"%5EGSPC": "10y", "AAPL": "10y", "RKLB": "3mo"} and len(asked) == 3
    assert waits == [sources.PACE_SECONDS] * 3


def test_three_months_of_a_company_give_a_theme_the_same_points_as_ten_years():
    index = steady(600, 0.05)
    full = {name: steady(600, step) for name, step in (("A", 0.2), ("B", 0.1), ("C", -0.03))}
    short = {name: series[-60:] for name, series in full.items()}
    got = turning.themes_against_index({turning.INDEX: index, **short}, {"t": [*"ABC"]}, SESSION)
    assert len(one(got)["points"]) == 4
    assert got == turning.themes_against_index({turning.INDEX: index, **full}, {"t": [*"ABC"]}, SESSION)
