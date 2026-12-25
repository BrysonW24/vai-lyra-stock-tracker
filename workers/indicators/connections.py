"""How the charts connect, and what tended to follow: the sums behind the connections map.

Plain sums, no model, no network, no clock. The links and routes are fixed in lyra-harness/connections.json,
the routes written down before any result was looked at. The fetched ten years come in; one row per link and per route
goes out. No price is stored.

Links ("How they connect")
- Measured on changes, never on levels: two rising prices look linked when they are not.
- By rank (Spearman), so one wild session (oil closed below zero in April 2020) cannot make or break a link.
- Averaged over every possible starting session, so the answer does not depend on the day it is read.
- Drawn only when all of these hold: the years before the past one read at least 0.3, with a margin clear of
  zero; the past year reads at least 0.3 the same way; and it is steady: the same sign in at least four in
  every five full calendar years. The two readings share no session, so one year is never counted twice. (A
  month has only 12 separate stretches in a year, so it is asked of the whole history at once.) A pair that
  reaches 0.3 without the rest is "not_steady". One that never does is "no_link".
- Every margin allows for every pair and view looked at (Bonferroni: 0.05 shared between links x 3), so the
  chance of even one false line across the whole map is at most about one in twenty.
- The margin counts separate stretches only, never overlapping ones. Under 30, or under three full
  calendar years, is "too_few".
- Closes are matched by when they really happened (`clock`), not by the date printed on them.

Routes ("If this, then what")
- A case is the first session a trigger is met. The next needs a gap of 20 sessions or the look ahead,
  whichever is longer, and its look ahead may not overlap the last one: overlapping days count once.
- Every step is counted from the trigger, never from the step before, and starts at the step's first close after
  the trigger was known. Two closes on the same clock do not count as after: a US yield is priced, and gold
  settles, before the shares close on the same day, so such a step starts at the next close.
- The usual rate is how often any stretch of that length went that way.
- "More than usual" needs 30 cases and Fisher's exact test, corrected with Holm for EVERY step in every route
  and view, counted before any drops out. With about 76 looked at together, luck alone would otherwise put
  three or four on the screen.
- 18 months ahead holds about six separate stretches in ten years, so its cases are listed, never averaged.
"""

from __future__ import annotations

import json
import math
import statistics
from bisect import bisect_right
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from workers.indicators.facts import MIN_CASES, Series, change

ROOT = Path(__file__).resolve().parents[2]
CONNECTIONS = ROOT / "lyra-harness" / "connections.json"

VIEWS = {"day": 1, "week": 5, "month": 20}  # sessions
EIGHTEEN_MONTHS = 378
YEAR = 252
LINK = 0.3  # the line facts.divergence draws for a usual link
APART = 20  # sessions a pair is compared over for "apart now"
TRIGGER = 20  # sessions a trigger's move is measured over
CHANCE = 0.05  # the chance of even one false "more than usual" across every step tested
LATE_DAYS = 5  # a link whose newest shared close is older than this says nothing about "now"
MIN_READINGS = 4
STEADY = 0.8  # the share of full calendar years that must point the way the whole history does...
STEADY_YEARS = 3  # ...and the fewest full years that can show it
FULL_YEAR = 200  # shared sessions that make a calendar year a full one

Row = tuple[str, float, float]


class ConnectionsError(ValueError):
    pass


def problems(connections: dict[str, Any], units: dict[str, str]) -> list[str]:
    """Every way the list fails to hold together; empty when it is sound. `units`: every chart id's unit."""
    found: list[str] = []
    seen: set[tuple[str, ...]] = set()
    for pair in connections.get("links", []):
        key = tuple(sorted(pair))
        if len(set(pair)) != 2 or any(cid not in units for cid in pair):
            found.append(f"link {pair}: not two different charts")
        if key in seen:
            found.append(f"link {pair}: listed twice")
        seen.add(key)
    ids = [route.get("id") for route in connections.get("routes", [])]
    found += [f"route {i}: id used twice" for i in sorted({i for i in ids if ids.count(i) > 1})]
    for route in connections.get("routes", []):
        steps = route["steps"] + route["slow"]
        for cid in [route["chart"], route["after_18_months"], *(s["chart"] for s in steps)]:
            if cid not in units:
                found.append(f"route {route['id']}: {cid} is not a chart")
        if not route["move"]:
            found.append(f"route {route['id']}: a trigger needs a move")
        if any(s["way"] not in ("up", "down") for s in steps):
            found.append(f"route {route['id']}: a step's way is up or down")
        if any(s["chart"] == route["chart"] for s in steps):
            found.append(f"route {route['id']}: a step cannot be the trigger itself")
    return found


def load_connections(registry: dict[str, Any], path: Path = CONNECTIONS) -> dict[str, Any]:
    connections = json.loads(path.read_text())
    found = problems(connections, {c["id"]: c["unit"] for c in registry["charts"]})
    if found:
        raise ConnectionsError("; ".join(found))
    return connections


def clock(chart: dict[str, Any], contract: dict[str, Any]) -> float:
    """When a chart's close dated D really happened, in hours after midnight UTC on D (northern winter).

    A market closes when its market closes. Yahoo's currency pairs ("=X") are the odd one: their close dated
    D lines up with the end of the day BEFORE D. (Measured on six months of stored closes, 25 December 2026:
    copper against AUD/USD is -0.01 by day on matching dates and 0.49 with the currency's next session.)
    """
    if chart["source"] == "yahoo" and chart["series"].endswith("=X"):
        return -1.0
    if chart.get("kind") == "crypto":
        return 24.0
    market = contract["markets"].get(chart.get("exchange") or "US")
    if not market:
        raise ConnectionsError(f"{chart['id']} ({chart['name']}) trades on {chart['exchange']}, which the market contract does not list")
    hour, minute = map(int, market["close"].split(":"))
    local = datetime(2026, 1, 15, hour, minute, tzinfo=ZoneInfo(market["timezone"]))
    return (local.astimezone(timezone.utc) - datetime(2026, 1, 15, tzinfo=timezone.utc)) / timedelta(hours=1)


def align(a: Series, a_clock: float, b: Series, b_clock: float) -> list[Row]:
    """Rows of (date, a, b) on a's dates, with b's close nearest in time: its own, or its next or previous session."""
    ahead = min((-1, 0, 1), key=lambda k: abs(b_clock + 24 * k - a_clock))
    dates = [day for day, _ in b]
    out: list[Row] = []
    for day, value in a:
        at = bisect_right(dates, day) - 1  # b's newest session dated on or before `day`
        if ahead == 0:
            if at < 0 or dates[at] != day:
                continue
        elif ahead > 0:
            at += 1
        elif at >= 0 and dates[at] == day:
            at -= 1
        if 0 <= at < len(b) and _days(dates[at], day) <= LATE_DAYS:
            out.append((day, value, b[at][1]))
    return out


def _days(a: str, b: str) -> int:
    return abs((datetime.fromisoformat(a) - datetime.fromisoformat(b)).days)


def _ranks(values: list[float]) -> list[float]:
    order = sorted(range(len(values)), key=values.__getitem__)
    ranks = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        for k in range(i, j + 1):
            ranks[order[k]] = (i + j) / 2
        i = j + 1
    return ranks


def margin(tests: int) -> float:
    """How many standard errors a margin spans, so all `tests` together are wrong at most CHANCE of the time."""
    return statistics.NormalDist().inv_cdf(1 - CHANCE / (2 * tests))


def strength(rows: list[Row], a_unit: str, b_unit: str, step: int, errors: float) -> dict[str, Any] | None:
    """How closely two charts' changes over `step` sessions rank together, from -1 to 1, with its margin of
    `errors` standard errors."""
    readings = []
    for start in range(step):
        pairs = []
        for i in range(len(rows) - 1 - start, step - 1, -step):
            one = change(rows[i][1], rows[i - step][1], a_unit)
            two = change(rows[i][2], rows[i - step][2], b_unit)
            if one is not None and two is not None:
                pairs.append((one, two))
        if len(pairs) < MIN_READINGS:
            continue
        x, y = _ranks([p[0] for p in pairs]), _ranks([p[1] for p in pairs])
        if statistics.pstdev(x) and statistics.pstdev(y):
            readings.append(statistics.correlation(x, y))
    if not readings:
        return None
    value, separate = statistics.fmean(readings), (len(rows) - 1) // step
    middle = math.atanh(max(-0.999999, min(0.999999, value)))
    half = errors * math.sqrt(1.06 / (separate - 3)) if separate > 3 else math.inf  # 1.06: ranks, not raw changes
    return {"strength": round(value, 2), "low": round(math.tanh(middle - half), 2),
            "high": round(math.tanh(middle + half), 2), "stretches": separate}


def by_year(rows: list[Row], a_unit: str, b_unit: str, step: int) -> dict[str, float]:
    """The strength inside each full calendar year on its own."""
    years: dict[str, list[Row]] = {}
    for row in rows:
        years.setdefault(row[0][:4], []).append(row)
    read = {year: strength(inside, a_unit, b_unit, step, 0) for year, inside in years.items() if len(inside) >= FULL_YEAR}
    return {year: reading["strength"] for year, reading in read.items() if reading}


def steady(years: dict[str, float], sign: float) -> bool:
    return sum(v * sign > 0 for v in years.values()) >= STEADY * len(years)


def link_verdict(evidence: dict[str, Any] | None, year: dict[str, Any] | None, years: dict[str, float]) -> str:
    """"linked", "not_steady", "no_link" or "too_few". `evidence`: the years before `year`, or the whole history
    where a year is too short to ask (`year` is None)."""
    if evidence is None or min(evidence["stretches"], (year or evidence)["stretches"]) < MIN_CASES or len(years) < STEADY_YEARS:
        return "too_few"
    value = evidence["strength"]
    clear = abs(value) >= LINK and not evidence["low"] <= 0 <= evidence["high"]
    if clear and steady(years, value) and (year is None or (year["strength"] * value > 0 and abs(year["strength"]) >= LINK)):
        return "linked"
    return "not_steady" if abs(value) >= LINK or (year is not None and abs(year["strength"]) >= LINK) else "no_link"


def apart(rows: list[Row], a_unit: str, b_unit: str, sign: float) -> dict[str, Any]:
    """The engine's own rule (facts.divergence): over the last 20 sessions both moved at least one standard
    deviation of their usual 20 session moves this past year, and they went against their usual link."""
    recent = rows[-(YEAR + APART):]
    a = [change(recent[i][1], recent[i - APART][1], a_unit) for i in range(APART, len(recent))]
    b = [change(recent[i][2], recent[i - APART][2], b_unit) for i in range(APART, len(recent))]
    if len(a) < YEAR or None in a or None in b:
        return {"now": False, "a": None, "b": None}
    moved = [values[-1] / spread if (spread := statistics.pstdev(values)) else 0.0 for values in (a, b)]
    now = min(map(abs, moved)) >= 1 and moved[0] * moved[1] * sign < 0
    return {"now": now, "a": round(a[-1], 2), "b": round(b[-1], 2)}


def link(a: Series, a_unit: str, a_clock: float, b: Series, b_unit: str, b_clock: float, today: str,
         errors: float) -> dict[str, Any]:
    """One pair's facts for every view."""
    rows = align(a, a_clock, b, b_clock)
    if not rows:
        return {"through": None, "since": None, "views": {}, "apart": None}
    views: dict[str, Any] = {}
    for view, step in VIEWS.items():
        whole = strength(rows, a_unit, b_unit, step, errors)
        year = earlier = None
        if view != "month":  # the session between them ends one reading and starts the other, so no change is in both
            year = strength(rows[-(YEAR + 1):], a_unit, b_unit, step, errors)
            earlier = strength(rows[:-YEAR], a_unit, b_unit, step, errors)
        years = by_year(rows, a_unit, b_unit, step)
        views[view] = {"history": whole, "earlier": earlier, "year": year, "years": years,
                       "verdict": link_verdict(whole if view == "month" else earlier, year, years)}
    views["18_months"] = {"stretches": (len(rows) - 1) // EIGHTEEN_MONTHS, "verdict": "too_few"}
    current = _days(rows[-1][0], today) <= LATE_DAYS
    linked = views["week"]["verdict"] == "linked"
    return {"since": rows[0][0], "year_since": rows[-(YEAR + 1):][0][0], "through": rows[-1][0], "views": views,
            "apart": apart(rows, a_unit, b_unit, views["week"]["history"]["strength"]) if current and linked else None}


def triggers(series: Series, unit: str, move: float) -> list[int]:
    """The sessions a trigger is first met: its 20 session change reaches `move` and had not the session before."""
    def met(i: int) -> bool:
        moved = change(series[i][1], series[i - TRIGGER][1], unit)
        return moved is not None and (moved >= move if move > 0 else moved <= move)

    return [i for i in range(TRIGGER + 1, len(series)) if met(i) and not met(i - 1)]


def separate(fired: list[int], gap: int) -> list[int]:
    kept: list[int] = []
    for i in fired:
        if not kept or i - kept[-1] >= gap:
            kept.append(i)
    return kept


def starts(trigger: Series, trigger_clock: float, fired: list[int], target: Series, target_clock: float, ahead: int) -> list[int]:
    """Where each case starts on the target: its first close after the trigger was known. A case whose
    look ahead overlaps the last one, or is not finished yet, is left out."""
    dates = [day for day, _ in target]
    kept: list[int] = []
    for i in separate(fired, max(TRIGGER, ahead)):
        day = trigger[i][0]
        at = bisect_right(dates, day)
        if at and dates[at - 1] == day and target_clock > trigger_clock:
            at -= 1
        if at + ahead < len(target) and _days(dates[at], day) <= LATE_DAYS and (not kept or at - kept[-1] >= ahead):
            kept.append(at)
    return kept


def fisher(right: int, cases: int, usual_right: int, usual_cases: int) -> float:
    """The two sided chance of a split at least this uneven if cases and usual stretches were the same thing."""
    total, good = cases + usual_cases, right + usual_right
    ways = math.comb(total, cases)
    chance = [math.comb(good, k) * math.comb(total - good, cases - k) / ways
              for k in range(max(0, cases - (total - good)), min(cases, good) + 1)]
    seen = math.comb(good, right) * math.comb(total - good, cases - right) / ways
    return min(1.0, sum(c for c in chance if c <= seen * (1 + 1e-9)))


def count(target: Series, at: list[int], ahead: int, way: str) -> dict[str, Any]:
    """Times out of times, the usual rate, and the chance of so uneven a split by luck."""
    def went(i: int) -> bool:
        moved = target[i + ahead][1] - target[i][1]
        return moved > 0 if way == "up" else moved < 0

    windows = max(0, len(target) - ahead)
    usual = sum(went(i) for i in range(windows)) / windows if windows else 0.0
    right, cases, stretches = sum(went(i) for i in at), len(at), windows // ahead
    p = fisher(right, cases, round(usual * stretches), stretches) if cases >= MIN_CASES else None
    return {"right": right, "n": cases, "usual": round(100 * usual), "sessions": ahead, "p": p}


def judge(counts: list[dict[str, Any]]) -> None:
    """Holm's correction over every step counted, those with too few cases included. Writes each verdict."""
    tested = sorted((c for c in counts if c["p"] is not None), key=lambda c: c["p"])
    passing = True
    for place, c in enumerate(tested):
        passing = passing and c["p"] <= CHANCE / (len(counts) - place)
        c["verdict"] = "no_better" if not passing else "more" if 100 * c["right"] / c["n"] > c["usual"] else "less"
    for c in counts:
        if c["p"] is None:
            c["verdict"] = "too_few"
        else:
            c["p"] = float(f"{c['p']:.2g}")


def after_18_months(target: Series, unit: str, at: list[int]) -> list[dict[str, Any]]:
    """Each past case: where it ended, and the furthest it went each way."""
    out = []
    for i in at:
        moves = [m for j in range(i, i + EIGHTEEN_MONTHS + 1) if (m := change(target[j][1], target[i][1], unit)) is not None]
        out.append({"from": target[i][0], "end": round(moves[-1], 1), "high": round(max(moves), 1), "low": round(min(moves), 1)})
    return out


def used(connections: dict[str, Any]) -> list[str]:
    """Every chart a link or a route reads, once each."""
    ids = [cid for pair in connections["links"] for cid in pair]
    for route in connections["routes"]:
        ids += [route["chart"], route["after_18_months"], *(step["chart"] for step in route["steps"] + route["slow"])]
    return list(dict.fromkeys(ids))


def compile_connections(connections: dict[str, Any], registry: dict[str, Any], built: dict[str, Series | None],
                        contract: dict[str, Any], today: str) -> list[dict[str, Any]]:
    """One row per link and per route. `built`: compile.build_series's answer. A pair or step whose chart was
    not read this run is said to be missing, never dropped in silence."""
    charts = {c["id"]: c for c in registry["charts"]}
    # Only the charts in use: many others trade where the market contract lists no hours, and none of them is measured here.
    clocks = {cid: clock(charts[cid], contract) for cid in used(connections)}
    rows: list[dict[str, Any]] = []
    errors = margin(len(connections["links"]) * len(VIEWS))
    for a, b in connections["links"]:
        one, two = built.get(a), built.get(b)
        facts = {"missing": [cid for cid, series in ((a, one), (b, two)) if not series]} if not one or not two else \
            link(one, charts[a]["unit"], clocks[a], two, charts[b]["unit"], clocks[b], today, errors)
        rows.append({"kind": "link", "id": f"{a}-{b}", "as_of": today, "facts": {"a": a, "b": b, **facts}})

    counts: list[dict[str, Any]] = []
    for route in connections["routes"]:
        cause = built.get(route["chart"])
        fired = triggers(cause, charts[route["chart"]]["unit"], route["move"]) if cause else []

        def counted(step: dict[str, Any], ahead: int, cause: Series | None = cause, fired: list[int] = fired,
                    known: float = clocks[route["chart"]]) -> dict[str, Any]:
            target = built.get(step["chart"])
            if not cause or not target:
                result = {"right": 0, "n": 0, "usual": None, "sessions": ahead, "p": None, "missing": True}
            else:
                at = starts(cause, known, fired, target, clocks[step["chart"]], ahead)
                result = count(target, at, ahead, step["way"])
            counts.append(result)
            return result

        long = built.get(route["after_18_months"])
        cases = separate(fired, TRIGGER)
        rows.append({"kind": "route", "id": route["id"], "as_of": today, "facts": {
            "name": route["name"], "chart": route["chart"], "move": route["move"], "sessions": TRIGGER,
            "cases": len(cases), "since": cause[0][0] if cause else None, "last": cause[cases[-1]][0] if cause and cases else None,
            "steps": [{**step, "ahead": {view: counted(step, ahead) for view, ahead in VIEWS.items()}} for step in route["steps"]],
            "slow": [{**step, "ahead": counted(step, step["sessions"])} for step in route["slow"]],
            "after_18_months": {"chart": route["after_18_months"], "cases": after_18_months(
                long, charts[route["after_18_months"]]["unit"],
                starts(cause, clocks[route["chart"]], fired, long, clocks[route["after_18_months"]], EIGHTEEN_MONTHS),
            ) if cause and long else [], **({} if cause and long else {"missing": True})},
        }})
    judge(counts)
    return rows
