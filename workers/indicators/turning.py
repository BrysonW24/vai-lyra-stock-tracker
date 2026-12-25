"""Two pictures of the US market at the last close, for the app's own charts.

1. Holding up (chart-options-4-5-6, option 4): how many of the names Lyra scans closed above their own 50-day
   average, over the last year: every session of the last month, and one a week before that. The list is mostly technology, so this is that list's mood and not the
   whole market's; the screen says so.
2. Themes against the index (option 5): how far ahead of the S&P 500 each theme is over about a month, and whether
   it gained or lost ground in the last week, now and at the end of each of the three weeks before.

A theme's move is the plain average of its US-listed companies' moves over the same sessions. Lyra has no theme
index, so this is not one: no company weighs more than another. A company counts only when it closed on both days,
and a theme with too few of them says how many it has and gives no figure. A price is never carried forward.

Both describe the days asked about. Neither is a signal to buy or sell. Pure: no network, no database, no clock.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

Series = list[tuple[str, float]]

THEMES_PATH = Path(__file__).resolve().parents[2] / "content" / "theme-companies.jsonl"
INDEX = "^GSPC"
AVERAGE = 50
YEAR = 252  # sessions drawn
COVERAGE = 0.7  # a day counts only when this share of the names has an average by then (as facts.share_above_200)
MONTH = 21  # sessions in about 30 days
WEEK = 5
WEEKS_BACK = 3
MIN_COMPANIES = 3
MIN_SHARE = 0.6


def theme_companies(path: Path = THEMES_PATH) -> dict[str, list[str]]:
    """Each theme's US-listed companies, from the app's own list. One listed abroad ("AI.PA") trades other days and
    in other money, so its move cannot be set beside the S&P 500's."""
    out: dict[str, list[str]] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.strip():
            row = json.loads(line)
            companies = out.setdefault(row["theme"], [])
            if "." not in row["symbol"] and row["symbol"] not in companies:
                companies.append(row["symbol"])
    return out


def holding_up(raw: dict[str, Series], names: list[str], session: str) -> dict[str, Any]:
    """`days` runs oldest first: [day, names above their average, names that had one]. A year of every session would
    be stored again each night, so only the last MONTH sessions are all kept, and every WEEK-th one before them."""
    counts: dict[str, list[int]] = {}
    for name in names:
        series = [(day, close) for day, close in raw.get(name) or [] if day <= session][-(YEAR + AVERAGE):]
        for i in range(AVERAGE - 1, len(series)):
            day, close = series[i]
            average = sum(value for _, value in series[i - AVERAGE + 1:i + 1]) / AVERAGE
            count = counts.setdefault(day, [0, 0])
            count[0] += close > average
            count[1] += 1
    days = [[day, *counts[day]] for day in sorted(counts) if counts[day][1] >= COVERAGE * len(names)]
    year = days[-YEAR:]
    kept = [day for i, day in enumerate(reversed(year)) if i < MONTH or i % WEEK == 0][::-1]
    return {"as_of": kept[-1][0] if kept else None, "names": len(names), "average": AVERAGE, "days": kept}


def themes_against_index(raw: dict[str, Series], themes: dict[str, list[str]], session: str) -> dict[str, Any]:
    """Each theme's points, oldest first: `ahead` is the percentage points it is ahead of the index over MONTH
    sessions, `week` the points it gained on it over the last WEEK. Counted on the index's own sessions."""
    index = {day: close for day, close in raw.get(INDEX) or [] if day <= session and close > 0}
    days = sorted(index)
    closes = {name: dict(raw.get(name) or []) for names in themes.values() for name in names}

    def gained(names: list[str], end: int, sessions: int) -> tuple[float | None, int]:
        """The companies' average move less the index's, and how many companies it rests on."""
        if end - sessions < 0:
            return None, 0
        first, last = days[end - sessions], days[end]
        moves = [closes[n][last] / closes[n][first] - 1 for n in names if closes[n].get(first, 0) > 0 and closes[n].get(last, 0) > 0]
        if len(moves) < max(MIN_COMPANIES, MIN_SHARE * len(names)):
            return None, len(moves)
        return round(100 * (sum(moves) / len(moves) - (index[last] / index[first] - 1)), 2), len(moves)

    out = []
    for theme, names in themes.items():
        points, counted = [], 0
        for back in range(WEEKS_BACK, -1, -1):
            end = len(days) - 1 - back * WEEK
            if end < 0:
                continue
            ahead, counted = gained(names, end, MONTH)
            week, _ = gained(names, end, WEEK)
            if ahead is not None and week is not None:
                points.append({"on": days[end], "ahead": ahead, "week": week})
        # A theme whose newest point is missing has no place on today's chart: its older ones would read as today's.
        current = bool(points) and points[-1]["on"] == days[-1]
        out.append({"theme": theme, "companies": len(names), "counted": counted, "points": points if current else []})
    return {"as_of": days[-1] if days else None, "index": INDEX, "month": MONTH, "week": WEEK, "themes": out}
