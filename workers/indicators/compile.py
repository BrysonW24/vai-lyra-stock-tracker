"""One run's compile: every chart's facts as a row, and one summary of them for the day. Pure: the fetched
series, the last stored session per chart and the clock come in; rows and the summary go out.

A chart is current when its newest bar is no more than its source's usual lag behind the session that
should have closed by now (one weekday for a market, which also covers a single holiday; two for the RBA's
tables), and a market price is not repeating itself. A chart's changes are reported once, by the first
run that sees its new bar, and only while it is current. Under 90 current charts there is no read.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from workers.indicators import facts as f
from workers.world_sessions.sessions import closed_at

Series = list[tuple[str, float]]

MIN_SESSIONS = 60
ALLOWED_LAG = {"rba": 2}  # weekdays; every other source 1
CURRENT_FOR_A_READ = 90
QUOTED = ("better_than_usual", "worse_than_usual")
QUOTABLE_LIMIT = 5
BIGGEST_MOVES = 3
WEEK = 5  # sessions in "this week"
BREADTH = {"US above200": f.share_above_200, "US hilo": f.highs_minus_lows, "ASX sectors above200": f.count_above_200}
FUND_GROUPS = {"US": "us", "AU": "asx"}
# Classes whose charts point opposite ways (a rising yield is a falling bond price; a rising VIX is more
# risk, a rising share of names above their average is less), so a count by direction would mislead:
# each chart's own facts are listed by name instead, beside the counts.
NAMED_CLASSES = ("bonds_rates", "volatility_internals")
# A partner whose one-year correlation with a chart is weaker than this either way has no usual link to it
# and says nothing about its change (the same line facts.divergence draws).
LINK = 0.3


def expected_session(exchange: str | None, contract: dict[str, Any], now: datetime, settle_minutes: int) -> date:
    """The newest weekday session that should be finished by `now`: a market's own close plus the margin,
    or, for a market that trades round the clock, the end of its day."""
    market = contract["markets"].get(exchange) if exchange else None
    zone = ZoneInfo(market["timezone"] if market else "UTC")
    day = now.astimezone(zone).date()
    while day.weekday() >= 5 or now < closed_at(day, market, zone, settle_minutes):
        day -= timedelta(days=1)
    return day


def build_series(registry: dict[str, Any], raw: dict[str, Series], members: list[str]) -> dict[str, Series | None]:
    """Each chart's series: fetched ones first, then curves and spreads, then breadth over its members."""
    built: dict[str, Series | None] = {}
    later = []
    for chart in registry["charts"]:
        source, series = chart["source"], chart["series"]
        if source == "yahoo":
            built[chart["id"]] = raw.get(series)
        elif source == "ratio":
            top, bottom = series.split("/")
            built[chart["id"]] = f.ratio(raw[top], raw[bottom]) if top in raw and bottom in raw else None
        elif source in ("treasury", "treasury_real", "rba"):
            built[chart["id"]] = raw.get(f"{source}:{series}")
        else:
            later.append(chart)
    for chart in (c for c in later if c["source"] == "derived"):
        first, second = chart["series"].split("-")
        built[chart["id"]] = f.difference(built[first], built[second]) if built.get(first) and built.get(second) else None
    for chart in (c for c in later if c["source"] == "breadth"):
        if chart["members"] == "us_scan_list":
            group = {symbol: raw[symbol] for symbol in members if raw.get(symbol)}
            enough = bool(members) and len(group) >= 0.7 * len(members)
        else:
            group = {cid: built[cid] for cid in chart["members"] if built.get(cid)}
            enough = len(group) >= 0.7 * len(chart["members"])
        built[chart["id"]] = BREADTH[chart["series"]](group) if enough else None
    for etf in registry.get("etfs", []):
        built[etf["id"]] = built.get(etf["same_as"]) if etf.get("same_as") else raw.get(etf["series"])
    return built


def chart_state(entry: dict[str, Any], series: Series | None, pair: tuple[Series | None, str] | None,
                expected: date, last_stored: str | None) -> dict[str, Any]:
    """Everything the run knows about one chart today: its row, whether it is current, and whether the
    row is new (a bar the store has not seen)."""
    if not series or len(series) < MIN_SESSIONS:
        return {"why": "too_short" if series else "not_read", "row": None, "new": False, "week": []}
    facts = f.facts_by_session(series, entry["unit"], futures=entry.get("kind") == "future")
    latest = facts[-1]
    source = entry.get("source", "yahoo")
    why = f.staleness(series, expected.isoformat(), allowed_weekdays=ALLOWED_LAG.get(source, 1),
                      market_price=source in ("yahoo", "ratio"))
    new = last_stored is None or latest["date"] > last_stored
    changed = []
    if new and why is None and len(facts) > 1:
        for event, direction in f.events(facts[-2], latest):
            changed.append({"event": event, "dir": direction, "on": latest["date"],
                            "record": f.record(facts, event, direction)})
    divergence = None
    if pair is not None and pair[0]:
        divergence = f.divergence(series, entry["unit"], pair[0], pair[1])
        if divergence is not None:
            divergence = {"with": entry["pair"], **divergence}
    row = {
        "chart_id": entry["id"],
        "as_of": latest["date"],
        "close": round(latest["close"], 4),
        "unit": entry["unit"],
        **{key: latest[key] for key in ("trend_d", "trend_w", "trend_m", "vs50", "vs200", "gap50", "gap200",
                                        "from_high", "extreme", "turning", "chg20")},
        "divergence": divergence,
        "changed_today": changed,
        "stale": why,
        "held_as_roll": bool(latest["jump"]),
    }
    week = [name for before, now in zip(facts[-WEEK - 1:-1], facts[-WEEK:]) for name, _ in f.events(before, now)]
    return {"why": why, "row": row, "new": new, "week": week}


def _group(entries: list[dict[str, Any]], states: dict[str, dict[str, Any]], names: dict[str, str],
           named: bool = False) -> dict[str, Any]:
    current = [e for e in entries if states[e["id"]]["why"] is None]
    rows = [states[e["id"]]["row"] for e in current]
    by_id = {row["chart_id"]: row for row in rows}
    name = lambda row: names[row["chart_id"]]  # noqa: E731
    moves = sorted((r for r, e in zip(rows, current) if r["chg20"] is not None and e["unit"] == "percent"),
                   key=lambda r: -abs(r["chg20"]))
    turned = {way: sorted({names[e["id"]] for e in current if f"weekly_trend_{way}" in states[e["id"]]["week"]})
              for way in ("up", "down")}
    group = {
        "charts": len(entries),
        "current": len(current),
        "weekly_trend": {way: sum(r["trend_w"] == way for r in rows) for way in ("up", "flat", "down")},
        "above_200d": sum(r["vs200"] == "above" for r in rows),
        "below_200d": sum(r["vs200"] == "below" for r in rows),
        "new_52w_high": [name(r) for r in rows if r["extreme"] == "high"],
        "new_52w_low": [name(r) for r in rows if r["extreme"] == "low"],
        "weekly_trend_turned_up_this_week": turned["up"],
        "weekly_trend_turned_down_this_week": turned["down"],
        "biggest_20_session_moves": [[name(r), r["chg20"]] for r in moves[:BIGGEST_MOVES]],
        "diverging": [f"{name(r)} against {names[r['divergence']['with']]}" for r in by_id.values()
                      if r["divergence"] and r["divergence"]["diverging"]],
    }
    if named:
        group["by_chart"] = {name(r): {"weekly_trend": r["trend_w"], "vs_200d": r["vs200"], "extreme": r["extreme"]}
                             for r in rows}
    return group


def partners(charts: list[dict[str, Any]]) -> dict[str, list[str]]:
    """Each chart's usual partners: its own pair, and every chart that names it as theirs."""
    out: dict[str, list[str]] = {c["id"]: [] for c in charts}
    for chart in charts:
        if chart.get("pair"):
            out[chart["id"]].append(chart["pair"])
            out[chart["pair"]].append(chart["id"])
    return {cid: sorted(set(ids)) for cid, ids in out.items()}


def _link(a: str, b: str, states: dict[str, dict[str, Any]]) -> tuple[float | None, bool]:
    """The one-year correlation of a and b, and whether they are moving apart, from whichever row carries it."""
    for one, other in ((a, b), (b, a)):
        row = states[one]["row"]
        if row and row["divergence"] and row["divergence"]["with"] == other:
            return row["divergence"]["corr"], row["divergence"]["diverging"]
    return None, False


def confirmation(chart_id: str, direction: str, links: dict[str, list[str]], states: dict[str, dict[str, Any]],
                 names: dict[str, str]) -> dict[str, list[str]]:
    """Which current partners agree with a change, and which do not. A partner agrees when its weekly trend
    points the way their correlation says it should: the same way when they usually move together, the
    other way when they usually move apart (a falling yield agrees with long Treasuries rising). A partner
    that is flat, points the other way, or is moving against their usual link does not agree. A partner
    with no usual link, or that is not current, is left out."""
    agree: list[str] = []
    disagree: list[str] = []
    for partner in links.get(chart_id, []):
        state = states[partner]
        if state["why"] is not None or state["row"] is None:
            continue
        corr, diverging = _link(chart_id, partner, states)
        if corr is None or abs(corr) < LINK:
            continue
        wanted = direction if corr > 0 else {"up": "down", "down": "up"}[direction]
        (agree if state["row"]["trend_w"] == wanted and not diverging else disagree).append(names[partner])
    return {"confirmed_by": agree, "not_confirmed_by": disagree}


def compile_day(registry: dict[str, Any], raw: dict[str, Series], members: list[str],
                contract: dict[str, Any], now: datetime, settle_minutes: int,
                last_stored: dict[str, str]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """The rows to store (new bars only: a chart whose bar the store already holds keeps its row) and the
    day's summary, which is what the read is handed."""
    built = build_series(registry, raw, members)
    charts = registry["charts"]
    units = {c["id"]: c["unit"] for c in charts}
    names = {c["id"]: c["name"] for c in charts}
    names.update({e["id"]: e["name"] for e in registry.get("etfs", [])})
    states: dict[str, dict[str, Any]] = {}
    for chart in charts:
        pair = (built.get(chart["pair"]), units[chart["pair"]]) if chart.get("pair") else None
        expected = expected_session(chart.get("exchange"), contract, now, settle_minutes)
        states[chart["id"]] = chart_state(chart, built[chart["id"]], pair, expected, last_stored.get(chart["id"]))
    funds = registry.get("etfs", [])
    for etf in funds:
        if etf.get("same_as"):
            states[etf["id"]] = {**states[etf["same_as"]], "new": False}  # the chart's row stands for it
            continue
        expected = expected_session(etf["exchange"], contract, now, settle_minutes)
        states[etf["id"]] = chart_state(etf, built[etf["id"]], None, expected, last_stored.get(etf["id"]))

    links = partners(charts)
    for chart in charts:
        row = states[chart["id"]]["row"]
        for change in row["changed_today"] if row else []:
            change.update(confirmation(chart["id"], change["dir"], links, states, names))

    rows = [s["row"] for cid, s in states.items() if s["new"] and s["row"] is not None]
    changes = [(names[cid], change) for cid, s in states.items() if s["row"] and cid in units
               for change in s["row"]["changed_today"]]
    quotable = [
        {"chart": chart_name, "event": change["event"], **{k: change["record"][k] for k in ("n", "right", "rate", "usual", "verdict")},
         "confirmed_by": change["confirmed_by"], "not_confirmed_by": change["not_confirmed_by"]}
        for chart_name, change in changes if change["record"]["verdict"] in QUOTED
    ]
    quotable.sort(key=lambda q: -abs(q["rate"] - q["usual"]))
    current = sum(states[c["id"]]["why"] is None for c in charts)
    summary = {
        "as_of": expected_session("US", contract, now, settle_minutes).isoformat(),
        "charts": len(charts),
        "current": current,
        "enough_for_a_read": current >= CURRENT_FOR_A_READ,
        "not_current": [{"chart": names[c["id"]], "why": states[c["id"]]["why"]} for c in charts
                        if states[c["id"]]["why"] is not None],
        "classes": {cls: _group([c for c in charts if c["class"] == cls], states, names, cls in NAMED_CLASSES)
                    for cls in registry["classes"]},
        # The breadth charts' own levels: percent of the US list above its 200 day, new highs minus new
        # lows on the US list, and how many of the 11 ASX sectors are above their 200 day.
        "breadth": {names[c["id"]]: round(states[c["id"]]["row"]["close"], 1) for c in charts
                    if c["source"] == "breadth" and states[c["id"]]["why"] is None},
        "funds": {label: _group([e for e in funds if e["exchange"] == exchange], states, names)
                  for exchange, label in FUND_GROUPS.items()},
        "quotable_today": quotable[:QUOTABLE_LIMIT],
        "changes_today": len(changes),
        "charts_changed_today": len({chart_name for chart_name, _ in changes}),
        "held_as_roll": [names[c["id"]] for c in charts if states[c["id"]]["row"] and states[c["id"]]["row"]["held_as_roll"]],
    }
    return rows, summary
