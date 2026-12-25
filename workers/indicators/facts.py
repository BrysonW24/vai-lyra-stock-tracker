"""Deterministic facts about one chart's daily closes: the indicator layer's functions.

Pure: no network, no database, no clock. A series is a list of (ISO date, value) pairs, oldest first.
Every function returns facts or None. None of them returns prose, a weight, a "bullish" label or a
market score: nothing here has earned those.

Change and gaps are percent, except for charts whose unit is points (yields, curves, spreads, rates,
breadth), where they are the difference in points. A percent change from a base at or below zero is
undefined and comes back as None (WTI closed below zero in April 2020).
"""

from __future__ import annotations

import math
import statistics
from collections import deque
from datetime import date
from typing import Any, Iterable

Series = list[tuple[str, float]]
Facts = dict[str, Any]

# Trend: close above the n-period average, and the average above its value k periods ago (down: both
# reversed; anything else is flat). Periods are sessions, ISO weeks or calendar months; the running
# week or month counts, so a weekly or monthly fact can change before the period ends.
FRAMES: dict[str, tuple[int, int]] = {"d": (20, 5), "w": (10, 3), "m": (10, 2)}
FRAME_NAMES = {"d": "daily", "w": "weekly", "m": "monthly"}
AVERAGES = (50, 200)
YEAR = 252  # sessions in the 52-week window for highs and lows
CHANGE_SESSIONS = 20
MACD_WARMUP = 35  # sessions before the 12/26/9 histogram is read
HORIZON = 20  # a record looks at the next 20 sessions
MIN_CASES = 30  # a record is quoted only with at least this many past cases...
MIN_STANDARD_ERRORS = 2.0  # ...and a gap from the usual rate of at least two standard errors
JUMP_STANDARD_DEVIATIONS = 4.0  # a futures session moving this far is held as a possible contract roll
JUMP_LOOKBACK = 60
CORRELATION_SESSIONS = 255  # a year of 5-session moves for divergence
NOT_UPDATING_REPEATS = 3  # a market price that closes identically this many sessions running is stale


def change(new: float, old: float, unit: str) -> float | None:
    """Points apart, or percent from `old` (None when `old` is at or below zero)."""
    if unit == "points":
        return new - old
    if old <= 0:
        return None
    return (new / old - 1) * 100


def resample(series: Series, frame: str) -> list[float]:
    """Closes per session ("d"), ISO week ("w") or calendar month ("m"); a period's close is its latest."""
    if frame == "d":
        return [value for _, value in series]
    periods: dict[Any, float] = {}
    for day, value in series:
        key = date.fromisoformat(day).isocalendar()[:2] if frame == "w" else day[:7]
        periods[key] = value
    return list(periods.values())


def trend(closes: list[float], n: int, k: int) -> str | None:
    """"up", "down", "flat", or None with too little history."""
    if len(closes) < n + k:
        return None
    now = sum(closes[-n:]) / n
    then = sum(closes[-n - k:-k]) / n
    if closes[-1] > now > then:
        return "up"
    if closes[-1] < now < then:
        return "down"
    return "flat"


def trends(series: Series) -> dict[str, str | None]:
    """The trend in each frame, for the latest session."""
    return {frame: trend(resample(series, frame), n, k) for frame, (n, k) in FRAMES.items()}


def _ema(values: list[float], span: int) -> list[float]:
    alpha = 2 / (span + 1)
    out, level = [], values[0]
    for value in values:
        level = alpha * value + (1 - alpha) * level
        out.append(level)
    return out


def _rolling(values: list[float], window: int, pick_max: bool) -> list[float | None]:
    """Highest (or lowest) of the last `window` values at each index; None until the window is full."""
    out: list[float | None] = []
    kept: deque[int] = deque()
    for i, value in enumerate(values):
        while kept and (values[kept[-1]] <= value if pick_max else values[kept[-1]] >= value):
            kept.pop()
        kept.append(i)
        if kept[0] <= i - window:
            kept.popleft()
        out.append(values[kept[0]] if i >= window - 1 else None)
    return out


def facts_by_session(series: Series, unit: str, *, futures: bool = False) -> list[Facts]:
    """The facts for every session of the history, computed once (today's row and every record use them).

    Each session's facts: close, trend_d/w/m, vs50/vs200 ("above"/"below") with gap50/gap200, from_high
    (gap below the highest close of 252 sessions), extreme ("high"/"low" when the close is the 252-session
    highest or lowest), turning ("up"/"down": the MACD 12/26/9 histogram below zero and rising two sessions
    running, or above zero and falling), chg20, and jump (a futures session that moved at least four
    standard deviations of its last 60 one-session moves: held as a possible contract roll).
    """
    closes = [value for _, value in series]
    if not closes:
        return []
    macd = [fast - slow for fast, slow in zip(_ema(closes, 12), _ema(closes, 26))]
    histogram = [line - signal for line, signal in zip(macd, _ema(macd, 9))]
    highs, lows = _rolling(closes, YEAR, True), _rolling(closes, YEAR, False)
    prefix = [0.0]
    for value in closes:
        prefix.append(prefix[-1] + value)

    def average(i: int, window: int) -> float | None:
        return (prefix[i + 1] - prefix[i + 1 - window]) / window if i + 1 >= window else None

    weeks: list[float] = []
    months: list[float] = []
    last_week = last_month = None
    out: list[Facts] = []
    for i, (day, value) in enumerate(series):
        week, month = date.fromisoformat(day).isocalendar()[:2], day[:7]
        if week != last_week:
            weeks.append(value)
            last_week = week
        else:
            weeks[-1] = value
        if month != last_month:
            months.append(value)
            last_month = month
        else:
            months[-1] = value
        facts: Facts = {"date": day, "close": value}
        facts["trend_d"] = trend(closes[max(0, i - 24):i + 1], *FRAMES["d"])
        facts["trend_w"] = trend(weeks[-13:], *FRAMES["w"])
        facts["trend_m"] = trend(months[-12:], *FRAMES["m"])
        for window in AVERAGES:
            mean = average(i, window)
            facts[f"vs{window}"] = None if mean is None else ("above" if value > mean else "below")
            gap = None if mean is None else change(value, mean, unit)
            facts[f"gap{window}"] = None if gap is None else round(gap, 2)
        high, low = highs[i], lows[i]
        if high is None or low is None:
            facts["from_high"], facts["extreme"] = None, None
        else:
            gap = change(value, high, unit)
            facts["from_high"] = None if gap is None else round(gap, 2)
            facts["extreme"] = ("high" if value >= high else "low" if value <= low else None) if high > low else None
        facts["turning"] = None
        if i >= MACD_WARMUP:
            now, before, earlier = histogram[i], histogram[i - 1], histogram[i - 2]
            if now < 0 and now > before > earlier:
                facts["turning"] = "up"
            elif now > 0 and now < before < earlier:
                facts["turning"] = "down"
        moved = None if i < CHANGE_SESSIONS else change(value, closes[i - CHANGE_SESSIONS], unit)
        facts["chg20"] = None if moved is None else round(moved, 2)
        facts["jump"] = futures and _is_jump(closes, i)
        out.append(facts)
    return out


def _is_jump(closes: list[float], i: int) -> bool:
    if i <= JUMP_LOOKBACK:
        return False
    moves = [closes[j] - closes[j - 1] for j in range(i - JUMP_LOOKBACK, i)]
    spread = statistics.pstdev(moves)
    return spread > 0 and abs(closes[i] - closes[i - 1]) >= JUMP_STANDARD_DEVIATIONS * spread


def against_average(series: Series, window: int, unit: str) -> dict[str, Any] | None:
    """Side of the `window`-session simple average, the gap to it, and whether today crossed it."""
    if len(series) < window + 1:
        return None
    closes = [value for _, value in series]
    today, yesterday = sum(closes[-window:]) / window, sum(closes[-window - 1:-1]) / window
    side = "above" if closes[-1] > today else "below"
    before = "above" if closes[-2] > yesterday else "below"
    gap = change(closes[-1], today, unit)
    return {"side": side, "gap": None if gap is None else round(gap, 2), "crossed_today": side != before}


def from_high(series: Series, unit: str) -> float | None:
    """Gap below the highest close of the last 252 sessions (closes only, not intraday highs)."""
    if len(series) < YEAR:
        return None
    closes = [value for _, value in series[-YEAR:]]
    gap = change(closes[-1], max(closes), unit)
    return None if gap is None else round(gap, 2)


def new_extreme(series: Series) -> str | None:
    """"high" or "low" when today's close is the highest or lowest of 252 sessions."""
    if len(series) < YEAR:
        return None
    closes = [value for _, value in series[-YEAR:]]
    high, low = max(closes), min(closes)
    if high == low:
        return None
    return "high" if closes[-1] >= high else "low" if closes[-1] <= low else None


def turning(series: Series) -> str | None:
    """"up" or "down" when momentum has begun to turn, read as the scanner reads it (MACD 12/26/9)."""
    facts = facts_by_session(series, "percent")
    return facts[-1]["turning"] if facts else None


def change_20(series: Series, unit: str) -> float | None:
    """The 20-session change."""
    if len(series) <= CHANGE_SESSIONS:
        return None
    moved = change(series[-1][1], series[-1 - CHANGE_SESSIONS][1], unit)
    return None if moved is None else round(moved, 2)


def events(before: Facts, now: Facts) -> list[tuple[str, str]]:
    """What changed between two sessions' facts, as (event, direction) pairs.

    A trend turned up or down in a frame (turning flat is not an event), an average was crossed, a new
    52-week high or low, momentum began turning. A session held as a possible futures roll has none.
    """
    if now.get("jump"):
        return []
    found: list[tuple[str, str]] = []
    for frame, name in FRAME_NAMES.items():
        was, is_ = before.get(f"trend_{frame}"), now.get(f"trend_{frame}")
        if was and is_ and was != is_ and is_ != "flat":
            found.append((f"{name}_trend_{is_}", is_))
    for window in AVERAGES:
        was, is_ = before.get(f"vs{window}"), now.get(f"vs{window}")
        if was and is_ and was != is_:
            found.append((f"crossed_{is_}_{window}d", "up" if is_ == "above" else "down"))
    if now.get("extreme") and before.get("extreme") != now["extreme"]:
        found.append((f"new_52w_{now['extreme']}", "up" if now["extreme"] == "high" else "down"))
    if now.get("turning") and before.get("turning") != now["turning"]:
        found.append((f"momentum_turning_{now['turning']}", now["turning"]))
    return found


def verdict(cases: int, right: int, usual: float) -> str:
    """Whether a record may be quoted: "better_than_usual", "worse_than_usual", "no_better_than_usual"
    (the answer most days) or "too_few_cases". `usual` is a fraction from 0 to 1.

    Quoted only with 30 or more cases and a gap from the usual rate of two standard errors or more, in
    either direction. About 50 tests run a day, so one or two pass by luck: never a headline on its own.
    """
    if cases < MIN_CASES:
        return "too_few_cases"
    error = math.sqrt(usual * (1 - usual) / cases)
    gap = right / cases - usual
    if error == 0 or abs(gap) + 1e-12 < MIN_STANDARD_ERRORS * error:  # exactly two counts as two
        return "no_better_than_usual"
    return "better_than_usual" if gap > 0 else "worse_than_usual"


def record(facts: list[Facts], event: str, direction: str, horizon: int = HORIZON) -> dict[str, Any]:
    """How often this event on this chart was followed by `horizon` sessions moving its way.

    Cases are past sessions where the event fired, not within `horizon` sessions of the last case, with a
    full horizon after them. The usual rate is how often any `horizon` sessions of the chart moved that way.
    """
    def went_its_way(i: int) -> bool:
        moved = facts[i + horizon]["close"] - facts[i]["close"]
        return moved > 0 if direction == "up" else moved < 0

    cases = right = 0
    last = -horizon
    for i in range(1, len(facts) - horizon):
        if i - last >= horizon and any(name == event for name, _ in events(facts[i - 1], facts[i])):
            last = i
            cases += 1
            right += went_its_way(i)
    windows = len(facts) - horizon
    usual = sum(went_its_way(i) for i in range(windows)) / windows if windows > 0 else 0.0
    return {
        "n": cases,
        "right": right,
        "rate": round(100 * right / cases) if cases else None,
        "usual": round(100 * usual),
        "verdict": verdict(cases, right, usual),
    }


def divergence(a: Series, a_unit: str, b: Series, b_unit: str, *, days: int = 273) -> dict[str, Any] | None:
    """Whether two usually-related charts moved against their usual relationship.

    Correlation of 5-session moves over the last year (one-day moves across time zones understate it:
    copper against the Australian dollar is 0.02 on 1-day moves and 0.57 on 5-session moves), averaged over
    all five sessions a run of 5-session moves can start from: read from one alone, the answer hangs on the
    weekday, and over a year the same 86 pairs crossed the 0.3 line 1,755 times instead of 78. Diverging
    when the correlation is 0.3 or more either way, both 20-session moves are at least one standard
    deviation, and they went against that relationship.
    """
    a_by, b_by = dict(a), dict(b)
    shared = sorted(set(a_by) & set(b_by))[-days:]
    if len(shared) < 260:
        return None

    def moves(by: dict[str, float], unit: str, indexes: Iterable[int], step: int) -> list[float] | None:
        out = []
        for i in indexes:
            moved = change(by[shared[i]], by[shared[i - step]], unit)
            if moved is None:
                return None
            out.append(moved)
        return out

    last = len(shared) - 1
    # Back from the latest session, and from each of the four before it: one move per 5 sessions.
    years_of_fives = [range(last - start, last - start - CORRELATION_SESSIONS, -5) for start in range(5)]
    every_twenty = range(20, len(shared))
    fives = [(moves(a_by, a_unit, year, 5), moves(b_by, b_unit, year, 5)) for year in years_of_fives]
    a20, b20 = moves(a_by, a_unit, every_twenty, 20), moves(b_by, b_unit, every_twenty, 20)
    if not (all(a5 and b5 for a5, b5 in fives) and a20 and b20):
        return None
    try:
        correlation = statistics.fmean(statistics.correlation(a5, b5) for a5, b5 in fives)
        a_z = a20[-1] / statistics.pstdev(a20)
        b_z = b20[-1] / statistics.pstdev(b20)
    except (statistics.StatisticsError, ZeroDivisionError):
        return None
    diverging = abs(correlation) >= 0.3 and abs(a_z) >= 1 and abs(b_z) >= 1 and a_z * b_z * correlation < 0
    return {"corr": round(correlation, 2), "z": round(a_z, 1), "pair_z": round(b_z, 1), "diverging": diverging}


def staleness(series: Series, expected: str, *, allowed_weekdays: int, market_price: bool) -> str | None:
    """Why a chart is not current on the `expected` session date, or None when it is.

    "behind": its latest bar is more than `allowed_weekdays` weekdays before `expected` (a late cron or a
    feed that stopped). "not_updating": a market price closed at exactly the same value for the last three
    sessions (a rate held for months is normal, so only market prices are checked). "empty": no data.
    """
    if not series:
        return "empty"
    last = date.fromisoformat(series[-1][0])
    target = date.fromisoformat(expected)
    lag = sum(1 for offset in range(1, (target - last).days + 1)
              if date.fromordinal(last.toordinal() + offset).weekday() < 5)
    if lag > allowed_weekdays:
        return "behind"
    tail = [value for _, value in series[-NOT_UPDATING_REPEATS:]]
    if market_price and len(tail) == NOT_UPDATING_REPEATS and len(set(tail)) == 1:
        return "not_updating"
    return None


def difference(a: Series, b: Series) -> Series:
    """`a` minus `b` on shared dates (a curve or a spread)."""
    b_by = dict(b)
    return [(day, value - b_by[day]) for day, value in a if day in b_by]


def ratio(a: Series, b: Series) -> Series:
    """`a` over `b` on shared dates; a date where `b` is zero is left out."""
    b_by = dict(b)
    return [(day, value / b_by[day]) for day, value in a if b_by.get(day)]


def _per_day(members: dict[str, Series], score) -> dict[str, list[Any]]:
    by_day: dict[str, list[Any]] = {}
    for series in members.values():
        closes = [value for _, value in series]
        for i, (day, value) in enumerate(series):
            scored = score(closes, i, value)
            if scored is not None:
                by_day.setdefault(day, []).append(scored)
    return by_day


def _covered(by_day: dict[str, list[Any]], names: int, coverage: float) -> Iterable[tuple[str, list[Any]]]:
    for day in sorted(by_day):
        if len(by_day[day]) >= names * coverage:
            yield day, by_day[day]


def share_above_200(members: dict[str, Series], coverage: float = 0.7) -> Series:
    """Per day, the percent of names closing above their own 200-session average. A day counts only when
    at least 70% of the names have 200 sessions of history by then."""
    def above(closes: list[float], i: int, value: float) -> bool | None:
        return value > sum(closes[i - 199:i + 1]) / 200 if i >= 199 else None

    return [(day, 100 * sum(flags) / len(flags)) for day, flags in _covered(_per_day(members, above), len(members), coverage)]


def count_above_200(members: dict[str, Series], coverage: float = 0.7) -> Series:
    """Per day, how many of the names close above their own 200-session average (VI08: of 11 ASX sectors)."""
    def above(closes: list[float], i: int, value: float) -> bool | None:
        return value > sum(closes[i - 199:i + 1]) / 200 if i >= 199 else None

    return [(day, float(sum(flags))) for day, flags in _covered(_per_day(members, above), len(members), coverage)]


def highs_minus_lows(members: dict[str, Series], coverage: float = 0.7) -> Series:
    """Per day, names at a 252-session closing high minus names at a 252-session closing low."""
    def mark(closes: list[float], i: int, value: float) -> int | None:
        if i < YEAR - 1:
            return None
        window = closes[i - YEAR + 1:i + 1]
        return 1 if value >= max(window) else -1 if value <= min(window) else 0

    return [(day, float(sum(marks))) for day, marks in _covered(_per_day(members, mark), len(members), coverage)]
