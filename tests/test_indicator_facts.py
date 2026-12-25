"""The indicator layer's facts, run on fixed series (workers/indicators/facts.py)."""

from __future__ import annotations

import math
import random
from datetime import date, timedelta

from workers.indicators import facts as f


def weekdays(count: int, start: date = date(2024, 1, 1)) -> list[str]:
    out, day = [], start
    while len(out) < count:
        if day.weekday() < 5:
            out.append(day.isoformat())
        day += timedelta(days=1)
    return out


def series(values: list[float], start: date = date(2024, 1, 1)) -> f.Series:
    return list(zip(weekdays(len(values), start), values))


def walk(seed: int, count: int, vol: float = 0.01) -> list[float]:
    rng, value, out = random.Random(seed), 100.0, []
    for _ in range(count):
        value *= 1 + rng.gauss(0, vol)
        out.append(value)
    return out


def test_trend_reads_each_frame_and_needs_enough_history():
    rising = series([100 + i for i in range(300)])
    falling = series([400 - i for i in range(300)])
    level = series([100.0] * 300)
    assert f.trends(rising) == {"d": "up", "w": "up", "m": "up"}
    assert f.trends(falling) == {"d": "down", "w": "down", "m": "down"}
    assert f.trends(level) == {"d": "flat", "w": "flat", "m": "flat"}
    assert f.trends(series([100 + i for i in range(20)])) == {"d": None, "w": None, "m": None}


def test_the_running_week_counts_before_it_ends():
    # Thirteen flat weeks, then a sharp rise on the Monday of the fourteenth: the weekly trend reads
    # that unfinished week at once rather than waiting for Friday.
    values = [100.0] * 65 + [100.0 + 5 * i for i in range(1, 6)]
    by_week = f.facts_by_session(series(values), "percent")
    monday = by_week[65]
    assert date.fromisoformat(monday["date"]).weekday() == 0
    assert by_week[64]["trend_w"] == "flat"
    assert monday["trend_w"] == "up"


def test_against_average_gives_side_gap_and_a_cross_today():
    crossing = series([100.0] * 50 + [101.0])
    assert f.against_average(crossing, 50, "percent") == {"side": "above", "gap": 0.98, "crossed_today": True}
    assert f.against_average(crossing, 50, "points") == {"side": "above", "gap": 0.98, "crossed_today": True}
    holding = series([100.0] * 50 + [101.0, 101.5])
    assert f.against_average(holding, 50, "percent")["crossed_today"] is False
    assert f.against_average(series([100.0] * 50), 50, "percent") is None


def test_from_high_and_new_extreme_use_closes_over_252_sessions():
    to_a_high = series([100 + i * 0.4 for i in range(260)])
    assert f.from_high(to_a_high, "percent") == 0.0
    assert f.new_extreme(to_a_high) == "high"

    off_the_high = series([100 + i * (100 / 258) for i in range(259)] + [180.0])
    assert f.from_high(off_the_high, "percent") == -10.0
    assert f.new_extreme(off_the_high) is None

    assert f.new_extreme(series([300 - i for i in range(260)])) == "low"
    assert f.new_extreme(series([100.0] * 260)) is None
    assert f.from_high(series([100.0] * 251), "percent") is None

    yields = series([4.0] * 200 + [3.5] * 60)
    assert f.from_high(yields, "points") == -0.5  # a yield's gap is in points


def test_change_20_is_percent_or_points_and_undefined_from_a_negative_base():
    assert f.change_20(series([100.0] * 20 + [110.0]), "percent") == 10.0
    assert f.change_20(series([2.0] * 20 + [2.25]), "points") == 0.25
    oil_below_zero = series([-5.0] + [20.0] * 20)  # WTI closed below zero in April 2020
    assert f.change_20(oil_below_zero, "percent") is None
    assert f.change_20(oil_below_zero, "points") == 25.0
    assert f.change_20(series([100.0] * 20), "percent") is None


def test_momentum_turns_after_a_fall_ends_and_after_a_rise_ends():
    fall = [100.0] * 60 + [100.0 - 2 * i for i in range(1, 11)] + [80.0] * 20
    rise = [100.0] * 60 + [100.0 + 2 * i for i in range(1, 11)] + [120.0] * 20
    fell = [row["turning"] for row in f.facts_by_session(series(fall), "percent")]
    rose = [row["turning"] for row in f.facts_by_session(series(rise), "percent")]
    assert "up" not in fell[:70] and "down" not in rose[:70]  # not while the move is still running
    first_up = fell.index("up")
    assert 70 <= first_up <= 73  # within a few sessions of the fall ending
    assert rose.index("down") == first_up  # the same rule, mirrored
    assert f.turning(series(fall[: first_up + 1])) == "up"


def test_events_name_only_what_changed():
    before = {"trend_d": "flat", "trend_w": "down", "trend_m": "down", "vs50": "below", "vs200": "below",
              "extreme": None, "turning": None}
    now = {"trend_d": "up", "trend_w": "flat", "trend_m": "down", "vs50": "above", "vs200": "below",
           "extreme": "high", "turning": "up"}
    assert f.events(before, now) == [
        ("daily_trend_up", "up"),  # turning flat (the weekly) is not an event
        ("crossed_above_50d", "up"),
        ("new_52w_high", "up"),
        ("momentum_turning_up", "up"),
    ]
    assert f.events({**now, "vs50": None}, {**now, "vs50": "below"}) == []  # no side yesterday, no cross
    assert f.events(now, now) == []


def test_a_record_is_quoted_only_when_it_stands_out_from_chance():
    # The design's own figures from 11 December 2026.
    assert f.verdict(32, 9, 0.47) == "worse_than_usual"  # US energy below its 200 day: 9 of 32, usual 47%
    assert f.verdict(52, 28, 0.44) == "no_better_than_usual"  # ASX materials below its 50 day
    assert f.verdict(75, 42, 0.47) == "no_better_than_usual"  # cotton, momentum turning down
    assert f.verdict(29, 29, 0.5) == "too_few_cases"  # 29 of 29 is still too few to quote
    assert f.verdict(100, 70, 0.5) == "better_than_usual"
    assert f.verdict(100, 60, 0.5) == "better_than_usual"  # exactly two standard errors counts
    assert f.verdict(100, 59, 0.5) == "no_better_than_usual"


def test_record_counts_cases_spaced_by_the_horizon_with_a_full_horizon_after():
    closes = [100.0] * 100
    for start, stop, value in ((11, 31, 110.0), (41, 61, 90.0), (71, 91, 120.0)):
        closes[start:stop] = [value] * (stop - start)
    above_at = {10, 15, 40, 70, 85}  # 15 is inside the horizon of 10; 85 has no 20 sessions after it
    side, rows = "below", []
    for i, close in enumerate(closes):
        if i in above_at:
            side = "above"
        elif i - 2 in above_at:
            side = "below"
        rows.append({"date": f"d{i}", "close": close, "vs50": side})

    result = f.record(rows, "crossed_above_50d", "up")
    ups = sum(closes[i + 20] > closes[i] for i in range(80))
    assert result == {"n": 3, "right": 2, "rate": 67, "usual": round(100 * ups / 80), "verdict": "too_few_cases"}


def test_divergence_flags_a_related_pair_moving_apart():
    base = walk(1, 300)
    rng = random.Random(7)
    pair = [value * (1 + rng.gauss(0, 0.001)) for value in base]
    apart_a = base[:280] + [base[279] * 1.01 ** i for i in range(1, 21)]
    apart_b = pair[:280] + [pair[279] * 0.99 ** i for i in range(1, 21)]
    together_b = pair[:280] + [pair[279] * 1.01 ** i for i in range(1, 21)]

    apart = f.divergence(series(apart_a), "percent", series(apart_b), "percent")
    assert apart["corr"] >= 0.3 and apart["z"] >= 1 and apart["pair_z"] <= -1
    assert apart["diverging"] is True
    together = f.divergence(series(apart_a), "percent", series(together_b), "percent")
    assert together["diverging"] is False
    assert f.divergence(series(base[:259]), "percent", series(pair[:259]), "percent") is None


def test_the_usual_link_does_not_hang_on_the_weekday_it_is_read():
    # The pair follows the chart, plus a jump on every fifth session that is undone four sessions later: five
    # session moves counted from one weekday match perfectly, and from the other four they hardly match.
    rng = random.Random(3)
    base, pair = [100.0], [100.0]
    for i in range(1, 301):
        shared, jump = rng.gauss(0, 0.01), rng.gauss(0, 0.08) if i % 5 == 0 else None
        undo = 1 / kept if i % 5 == 4 and i > 5 else 1.0
        if jump is not None:
            kept = 1 + max(-0.3, min(0.3, jump))
        base.append(base[-1] * (1 + shared))
        pair.append(pair[-1] * (1 + shared) * (kept if jump is not None else undo))
    read = [f.divergence(series(base[: 301 - k]), "percent", series(pair[: 301 - k]), "percent")["corr"] for k in range(5)]
    assert max(read) - min(read) <= 0.1


def test_a_futures_roll_day_is_held_not_announced():
    # A slow drift down that never crosses its averages, then session 260 jumps 8%: the next contract,
    # not the market.
    drift = lambda level, i: level - 0.02 * i + 0.05 * math.sin(i * 0.7)
    rolled = series([drift(100, i) for i in range(260)] + [drift(108, i) for i in range(260, 300)])
    as_index = f.facts_by_session(rolled, "percent")
    as_future = f.facts_by_session(rolled, "percent", futures=True)

    roll_day = dict(f.events(as_index[259], as_index[260]))
    assert {"crossed_above_50d", "new_52w_high"} <= set(roll_day)  # a real fake signal on an index reading
    assert as_future[260]["jump"] is True
    assert f.events(as_future[259], as_future[260]) == []
    assert not any(row["jump"] for row in as_future[:260])  # ordinary sessions are not held
    assert f.record(as_index, "crossed_above_50d", "up")["n"] == 1  # the roll is the only cross
    assert f.record(as_future, "crossed_above_50d", "up")["n"] == 0  # and a held day is not counted


def test_a_stale_series_is_named_not_counted():
    friday = "2026-12-11"
    up_to = lambda last: [(day, 100.0 + i) for i, day in enumerate(weekdays(400, date(2025, 10, 1))) if day <= last]
    assert f.staleness(up_to(friday), friday, allowed_weekdays=0, market_price=True) is None
    assert f.staleness(up_to("2026-12-10"), friday, allowed_weekdays=1, market_price=True) is None
    assert f.staleness(up_to("2026-12-09"), friday, allowed_weekdays=1, market_price=True) == "behind"
    assert f.staleness(up_to(friday), "2026-12-14", allowed_weekdays=0, market_price=True) == "behind"  # Monday
    assert f.staleness(up_to(friday), "2026-12-14", allowed_weekdays=1, market_price=True) is None
    repeated = up_to("2026-12-08") + [("2026-12-09", 5.0), ("2026-12-10", 5.0), ("2026-12-11", 5.0)]
    assert f.staleness(repeated, friday, allowed_weekdays=0, market_price=True) == "not_updating"  # thin future
    assert f.staleness(repeated, friday, allowed_weekdays=0, market_price=False) is None  # a held rate is normal
    assert f.staleness([], friday, allowed_weekdays=0, market_price=True) == "empty"


def test_breadth_over_a_list_of_names():
    members = {
        "A": series([100 + i for i in range(260)]),
        "B": series([400 - i for i in range(260)]),
        "C": series([50 + i * 0.5 for i in range(260)]),
    }
    share = f.share_above_200(members)
    assert share[-1] == (members["A"][-1][0], 100 * 2 / 3)
    assert share[0][0] == members["A"][199][0]  # no day before the names have 200 sessions
    assert f.count_above_200(members)[-1][1] == 2.0
    assert f.highs_minus_lows(members)[-1][1] == 1.0  # two new highs, one new low

    late = {**members, "D": series([100.0] * 60, date(2024, 10, 1)), "E": series([100.0] * 60, date(2024, 10, 1))}
    assert f.share_above_200(late) == []  # three of five with history is under the 70% needed


def test_curves_and_ratios_use_shared_dates_only():
    ten = [("2026-12-09", 4.2), ("2026-12-10", 4.25), ("2026-12-11", 4.3)]
    two = [("2026-12-10", 3.9), ("2026-12-11", 4.0)]
    assert f.difference(ten, two) == [("2026-12-10", 0.35000000000000009), ("2026-12-11", 0.2999999999999998)]
    assert f.ratio([("a", 2.0), ("b", 3.0)], [("a", 4.0), ("b", 0.0)]) == [("a", 0.5)]


def test_facts_speak_in_fixed_words_only():
    words = {"up", "down", "flat", "above", "below", "high", "low"}
    rows = f.facts_by_session(series(walk(3, 700, vol=0.02)), "percent", futures=True)
    said = {value for row in rows for key, value in row.items() if key != "date" and isinstance(value, str)}
    assert said <= words
    events = {name for before, now in zip(rows, rows[1:]) for name, _ in f.events(before, now)}
    allowed = {f"{frame}_trend_{way}" for frame in ("daily", "weekly", "monthly") for way in ("up", "down")}
    allowed |= {f"crossed_{side}_{n}d" for side in ("above", "below") for n in (50, 200)}
    allowed |= {"new_52w_high", "new_52w_low", "momentum_turning_up", "momentum_turning_down"}
    assert events and events <= allowed
