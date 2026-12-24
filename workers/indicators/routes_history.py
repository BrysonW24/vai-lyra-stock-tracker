"""The routes read once over decades: the same triggers, steps, ways and floor of 30 as the weekday job.

Run by hand, once: `python -m workers.indicators.routes_history <file to write>`. It keeps counts, never prices.
The weekday job does not read decades.

THE RULE, committed before any price older than the job's ten years was read (Lyra-comms, 25 December 2026)
1. How far back, one rule for every route: from the first day on which every chart in the route has a close
   (its trigger, every step, the slow step and the 18 month chart), to the newest close. Nothing older is
   used, even where one chart has more. The start is worked out here from the data and never chosen.
2. A chart's history starts after its last hole of more than 15 days, so no change is measured across one.
3. Sources: only the ones the weekday job reads, for the same charts. No replacement for a chart that is short.
4. A case belongs to "before_2016" or "since_2016" by the day it starts on the step. Both are reported beside
   the total, each with its own usual rate, so a pattern that has changed over time shows.
5. The verdict is on all cases together: 30 or more, Fisher's exact test, Holm over every step and view in
   every route, exactly as connections.judge does it. One more hurdle, because the years differ: "more" or
   "less" needs both parts on that side of their own usual rate. If they are not, the verdict is "changed".
   A part with no cases cannot disagree.
6. Whatever comes out is stored and shown, "too_few" included. There is no second run with other settings.
"""

from __future__ import annotations

import json
import sys
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote

from workers.indicators import connections as c
from workers.indicators import sources
from workers.indicators.compile import build_series
from workers.indicators.facts import Series
from workers.indicators.registry import load_registry
from workers.world_sessions.sessions import load_contract

HOLE_DAYS = 15
SPLIT = "2016-01-01"
FIRST_YEAR = 1950


def unbroken(series: Series) -> Series:
    """The series after its last hole of more than HOLE_DAYS days."""
    start = 0
    for i in range(1, len(series)):
        if (date.fromisoformat(series[i][0]) - date.fromisoformat(series[i - 1][0])).days > HOLE_DAYS:
            start = i
    return series[start:]


def charts_of(route: dict[str, Any]) -> list[str]:
    return sorted({route["chart"], route["after_18_months"], *(s["chart"] for s in route["steps"] + route["slow"])})


def part(target: Series, at: list[int], ahead: int, way: str, inside) -> dict[str, int]:
    """Times out of times, and the usual rate's own times out of times, for the starts whose day is `inside`."""
    def went(i: int) -> bool:
        moved = target[i + ahead][1] - target[i][1]
        return moved > 0 if way == "up" else moved < 0

    cases = [i for i in at if inside(target[i][0])]
    windows = [i for i in range(len(target) - ahead) if inside(target[i][0])]
    return {"right": sum(map(went, cases)), "n": len(cases), "usual_right": sum(map(went, windows)), "windows": len(windows)}


def side(one: dict[str, int]) -> int:
    """1 when the cases beat their usual rate, -1 when they fall short, 0 when level or empty."""
    if not one["n"] or not one["windows"]:
        return 0
    gap = one["right"] * one["windows"] - one["usual_right"] * one["n"]
    return (gap > 0) - (gap < 0)


def read_step(cause: Series, known: float, fired: list[int], target: Series, target_clock: float, ahead: int, way: str) -> dict[str, Any]:
    at = c.starts(cause, known, fired, target, target_clock, ahead)
    parts = {"before_2016": part(target, at, ahead, way, lambda day: day < SPLIT),
             "since_2016": part(target, at, ahead, way, lambda day: day >= SPLIT)}
    return {**c.count(target, at, ahead, way), "parts": parts}


def settle(counts: list[dict[str, Any]]) -> None:
    """connections.judge, then rule 5's last hurdle."""
    c.judge(counts)
    for one in counts:
        wanted = {"more": 1, "less": -1}.get(one["verdict"])
        if wanted and any(side(p) == -wanted for p in one["parts"].values()):
            one["verdict"] = "changed"


def read_routes(connections: dict[str, Any], registry: dict[str, Any], built: dict[str, Series], contract: dict[str, Any]) -> list[dict[str, Any]]:
    charts = {chart["id"]: chart for chart in registry["charts"]}
    counts: list[dict[str, Any]] = []
    out = []
    for route in connections["routes"]:
        whole = {cid: unbroken(built[cid]) for cid in charts_of(route)}
        since = max(series[0][0] for series in whole.values())
        kept = {cid: [row for row in series if row[0] >= since] for cid, series in whole.items()}
        cause, known = kept[route["chart"]], c.clock(charts[route["chart"]], contract)
        fired = c.triggers(cause, charts[route["chart"]]["unit"], route["move"])

        def counted(step: dict[str, Any], ahead: int, kept=kept, cause=cause, known=known, fired=fired) -> dict[str, Any]:
            cid = step["chart"]
            result = read_step(cause, known, fired, kept[cid], c.clock(charts[cid], contract), ahead, step["way"])
            counts.append(result)
            return result

        last = kept[route["after_18_months"]]
        cases = [cause[i][0] for i in c.separate(fired, c.TRIGGER)]
        out.append({
            "id": route["id"], "since": since, "through": cause[-1][0],
            "held_back_by": sorted(cid for cid, series in whole.items() if series[0][0] == since),
            "cases": len(cases), "cases_before_2016": sum(day < SPLIT for day in cases),
            "steps": [{**step, "ahead": {view: counted(step, n) for view, n in c.VIEWS.items()}} for step in route["steps"]],
            "slow": [{**step, "ahead": counted(step, step["sessions"])} for step in route["slow"]],
            "after_18_months": c.after_18_months(last, charts[route["after_18_months"]]["unit"], c.starts(
                cause, known, fired, last, c.clock(charts[route["after_18_months"]], contract), c.EIGHTEEN_MONTHS)),
        })
    settle(counts)
    return out


def main(path: str) -> None:
    now = datetime.now(timezone.utc)
    registry, contract = load_registry(), load_contract()
    connections = c.load_connections(registry)
    wanted = {cid for route in connections["routes"] for cid in charts_of(route)}
    charts = {chart["id"]: chart for chart in registry["charts"]}
    wanted |= {part_id for cid in wanted if charts[cid]["source"] == "derived" for part_id in charts[cid]["series"].split("-")}
    small = {**registry, "charts": [chart for chart in registry["charts"] if chart["id"] in wanted], "etfs": []}

    def whole_life(symbol: str) -> dict[str, Any]:
        """The job's own Yahoo request, with a start date in place of its ten years."""
        since = int(datetime(FIRST_YEAR, 1, 1, tzinfo=timezone.utc).timestamp())
        address = sources.YAHOO.replace("range=10y", f"period1={since}&period2={int(now.timestamp())}")
        result = (sources.get(address.format(quote(symbol))).json().get("chart") or {}).get("result") or []
        if not result:
            raise ValueError("no chart in the answer")
        return result[0]

    sources.HISTORY_YEARS = now.year - 1990  # the Treasury's first year; earlier years do not exist there
    raw, failed = sources.fetch_all(small, [], contract, now, 5, chart=whole_life)
    built = {cid: series for cid, series in build_series(small, raw, []).items() if series}
    missing = sorted(wanted - set(built))
    if missing:
        raise SystemExit(f"not read, so nothing is written: {missing} {failed}")
    routes = read_routes(connections, registry, built, contract)
    Path(path).write_text(json.dumps({"read_on": now.date().isoformat(), "rule": "workers/indicators/routes_history.py", "routes": routes}, indent=1) + "\n")


if __name__ == "__main__":
    main(sys.argv[1])
