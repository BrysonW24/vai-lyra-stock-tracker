"""Market mood (workers/indicators/mood.py): the sum, what a missing part does, and where the reading is kept."""

from __future__ import annotations

import math
import random
from datetime import date, datetime, timedelta, timezone

import pytest

from workers.indicators import mood
from workers.indicators.compile import compile_day
from workers.indicators.read_guard import NameBook, facts_from_summary
from workers.indicators.registry import load_registry, yahoo_symbols
from workers.world_sessions.sessions import load_contract

LAST = date(2026, 12, 11)
SESSION = LAST.isoformat()
FRIDAY_RUN = datetime(2026, 12, 11, 21, 10, tzinfo=timezone.utc)


def sessions_to(last: date, count: int) -> list[str]:
    out, day = [], last
    while len(out) < count:
        if day.weekday() < 5:
            out.append(day.isoformat())
        day -= timedelta(days=1)
    return out[::-1]


def prices(count: int = 1000, last: date = LAST) -> dict[str, list[tuple[str, float]]]:
    """Made-up closes for every symbol the mood reads, the same ones each time."""
    raw = {}
    for seed, symbol in enumerate(mood.SYMBOLS):
        rng, value, series = random.Random(seed), 100.0, []
        for day in sessions_to(last, count):
            value *= 1 + rng.gauss(0.0003, 0.01)
            series.append((day, value))
        raw[symbol] = series
    return raw


def part(reading: dict, key: str) -> dict:
    return next(one for one in reading["parts"] if one["part"] == key)


# --- the sum -------------------------------------------------------------------------------------------

# The close of Thursday 24 December 2026: each part's measure, and how many of its 756 sessions before that day
# were below it and level with it, worked out from that evening's closes. Counts, so no price list is kept here.
CHRISTMAS_EVE = {
    "trend": (-1.6060792, 92, 0, 12.2),
    "calm": (-20.9603652, 72, 0, 9.5),
    "spread": (45.4545455, 142, 43, 21.6),
    "shares_or_bonds": (4.7278023, 637, 0, 84.3),
    "appetite": (1.2486845, 640, 0, 84.7),
}


def test_christmas_eve_reads_42():
    scores = []
    for value, below, level, shown in CHRISTMAS_EVE.values():
        history = [value - 1] * below + [value] * level + [value + 1] * (756 - below - level)
        scores.append(mood.score(value, history))
        assert round(scores[-1], 1) == shown
    assert set(CHRISTMAS_EVE) == {key for key, *_ in mood.PARTS}
    assert mood.average(scores) == 42


def test_a_score_is_the_share_of_its_history_that_was_lower_and_a_tie_counts_half():
    history = [float(n) for n in range(600)]
    assert mood.score(-1.0, history) == 0
    assert mood.score(600.0, history) == 100
    assert mood.score(299.5, history) == 50
    assert mood.score(150.0, history) == pytest.approx(100 * 150.5 / 600)
    assert mood.score(5.0, [5.0] * 600) == 50


def test_a_score_needs_two_years_to_compare_with():
    assert mood.score(1.0, [0.0] * 503) is None
    assert mood.score(1.0, [0.0] * 504) == 100


def test_every_part_weighs_the_same_and_a_half_rounds_up():
    assert mood.average([100, 0, 0, 0, 0]) == mood.average([0, 0, 0, 0, 100]) == 20
    assert mood.average([42, 43, 42, 43]) == 43
    assert mood.average([41, 42, 41, 42]) == 42
    assert mood.average([0, 0, 0, 0]) == 0


def test_the_five_measures_by_hand():
    level = [100.0] * 124
    closes = {symbol: [*level, 100.0] for symbol in mood.SYMBOLS}
    assert mood.trend({**closes, "SPY": [*level, 125.0]}, 124) == pytest.approx((125 / 100.2 - 1) * 100)
    assert mood.trend(closes, 123) is None  # 124 closes cannot make a 125 day average

    calm = [100 * math.exp(0.01 * (n % 2)) for n in range(21)]  # twenty moves of one percent, up and down in turn
    assert mood.calm({"SPY": calm}, 20) == pytest.approx(-math.sqrt(20 / 19) * math.sqrt(252))
    assert mood.calm({"SPY": calm}, 19) is None

    above = {symbol: [*level, 101.0 if place < 3 else 99.0] for place, symbol in enumerate(mood.SECTORS)}
    assert mood.spread(above, 124) == pytest.approx(100 * 3 / 11)

    moved = {"SPY": [100.0] * 20 + [104.0], "IEF": [100.0] * 20 + [101.0], "HYG": [100.0] * 20 + [99.0]}
    assert mood.shares_or_bonds(moved, 20) == pytest.approx(3)
    assert mood.appetite(moved, 20) == pytest.approx(-2)


def test_a_calmer_market_scores_higher():
    rough, still = random.Random(1), random.Random(1)
    moves = [rough.gauss(0, 0.02) for _ in range(900)]
    quiet_end = [*moves[:-25], *[still.gauss(0, 0.001) for _ in range(25)]]

    def score_of(changes):
        raw, value, series = prices(900), 100.0, []
        for day, change in zip(sessions_to(LAST, 900), changes):
            value *= 1 + change
            series.append((day, value))
        return part(mood.market_mood({**raw, "SPY": series}, SESSION), "calm")["score"]

    assert score_of(quiet_end) == 100 and score_of(moves) < 100


def test_a_past_day_never_uses_a_later_price():
    raw = prices()
    past = sessions_to(LAST, 40)[0]
    known_then = {symbol: [bar for bar in series if bar[0] <= past] for symbol, series in raw.items()}
    assert mood.market_mood(raw, past) == mood.market_mood(known_then, past)
    assert mood.market_mood(raw, past)["reading"] is not None


# --- the parts always come with the reading ----------------------------------------------------------------

def test_every_part_is_carried_with_its_measure_its_source_and_its_date():
    reading = mood.market_mood(prices(), SESSION)
    assert (reading["as_of"], reading["parts_used"], reading["parts_total"]) == (SESSION, 5, 5)
    assert [one["part"] for one in reading["parts"]] == ["trend", "calm", "spread", "shares_or_bonds", "appetite"]
    for one in reading["parts"]:
        assert (one["source"], one["as_of"], one["why"]) == ("Yahoo Finance", SESSION, None)
        assert 0 <= one["score"] <= 100 and one["measure"] is not None and one["from"]
    assert abs(sum(one["score"] for one in reading["parts"]) / 5 - reading["reading"]) <= 0.55


def test_one_part_missing_is_the_average_of_the_other_four():
    whole = mood.market_mood(prices(), SESSION)
    raw = prices()
    del raw["HYG"]
    reading = mood.market_mood(raw, SESSION)
    assert (reading["parts_used"], reading["parts_total"]) == (4, 5)
    gone = part(reading, "appetite")
    assert (gone["score"], gone["measure"], gone["why"], gone["source"]) == (None, None, "not_read", "Yahoo Finance")
    others = [one for one in whole["parts"] if one["part"] != "appetite"]
    assert [one for one in reading["parts"] if one["part"] != "appetite"] == others  # the rest do not move
    assert abs(sum(one["score"] for one in others) / 4 - reading["reading"]) <= 0.55


def test_under_four_parts_there_is_no_reading_and_the_parts_are_still_there():
    raw = prices()
    del raw["IEF"]  # shares or bonds, and appetite, both need it
    reading = mood.market_mood(raw, SESSION)
    assert reading["reading"] is None and reading["parts_used"] == 3
    assert [one["why"] for one in reading["parts"]] == [None, None, None, "not_read", "not_read"]
    assert part(reading, "trend")["score"] is not None

    nothing = mood.market_mood({}, SESSION)
    assert nothing["reading"] is None and [one["why"] for one in nothing["parts"]] == ["not_read"] * 5


def test_an_older_score_is_never_carried_forward():
    raw = prices()
    raw["HYG"] = raw["HYG"][:-1]
    reading = mood.market_mood(raw, SESSION)
    late = part(reading, "appetite")
    assert (late["score"], late["why"], late["as_of"]) == (None, "behind", "2026-12-10")
    assert reading["parts_used"] == 4


def test_a_fault_in_the_share_fund_is_reported_on_the_parts_that_use_it_only():
    raw = prices()
    raw["SPY"] = raw["SPY"][:-1]
    reading = mood.market_mood(raw, SESSION)
    assert reading["reading"] is None
    assert [one["why"] for one in reading["parts"]] == ["behind", "behind", None, "behind", None]


def test_a_part_with_too_little_history_is_left_out():
    raw = prices()
    raw["HYG"] = raw["HYG"][-400:]
    reading = mood.market_mood(raw, SESSION)
    assert (part(reading, "appetite")["why"], reading["parts_used"]) == ("too_short", 4)


def test_the_spread_stands_on_nine_sectors_and_not_on_eight():
    raw = prices()
    for symbol in mood.SECTORS[:2]:
        del raw[symbol]
    nine = part(mood.market_mood(raw, SESSION), "spread")
    assert nine["score"] is not None and nine["from"] == list(mood.SECTORS[2:])
    del raw[mood.SECTORS[2]]
    assert part(mood.market_mood(raw, SESSION), "spread")["why"] == "not_read"


def test_a_close_at_or_below_zero_is_no_close():
    raw = prices()
    raw["HYG"] = [*raw["HYG"][:-1], (SESSION, 0.0)]
    assert part(mood.market_mood(raw, SESSION), "appetite")["why"] == "behind"


# --- where it is kept --------------------------------------------------------------------------------------

def test_the_job_already_reads_every_price_the_mood_needs():
    assert set(mood.SYMBOLS) <= set(yahoo_symbols(load_registry()))


def test_the_days_summary_carries_the_mood_and_the_daily_read_is_not_told_it():
    registry, contract = load_registry(), load_contract()
    _, summary = compile_day(registry, prices(), [], contract, FRIDAY_RUN, 5, {})
    assert summary["mood"] == mood.market_mood(prices(), SESSION)
    assert summary["mood"]["reading"] is not None

    without = {key: value for key, value in summary.items() if key != "mood"}
    book = NameBook(registry)
    assert facts_from_summary(summary, registry, book) == facts_from_summary(without, registry, book)


def test_after_a_market_holiday_the_mood_is_for_the_last_session_that_traded():
    """Christmas Day 2026 is a Friday: the run that evening finds no US chart with a bar for it."""
    eve = date(2026, 12, 24)
    evening = datetime(2026, 12, 25, 21, 10, tzinfo=timezone.utc)
    _, summary = compile_day(load_registry(), prices(last=eve), [], load_contract(), evening, 5, {})
    assert summary["as_of"] == "2026-12-25"
    assert (summary["mood"]["as_of"], summary["mood"]["parts_used"]) == ("2026-12-24", 5)
