"""One run's compile: every chart's facts as a row, and one summary of them for the day. Pure: the fetched
series, the last stored session per chart and the clock come in; rows and the summary go out.

A chart is current when its newest bar is no more than its source's usual lag behind the session that
should have closed by now (one weekday for a market; two for an official source that
publishes a day late, so one holiday between is allowed for; three for the Office of Financial Research,
which publishes two working days late; a chart worked out from others, the slowest of them), and a market price is not
repeating itself. A market that did not trade is not a stale feed: when no chart on an exchange has a bar for the
session that should have closed, that exchange's session steps back a weekday at a time, up to three, so a
two-day close (Boxing Day then Christmas, Easter) leaves its charts current. An exchange still empty after three
steps is named "exchange_closed_or_feed_stopped" in the summary (its charts' rows say "behind"), so a feed that has really stopped is reported within three weekdays. A chart's changes are reported once, by the first
run that sees its new bar, and only while it is current. Under nine charts in ten current there is no read.
One publisher that could not be read at all (sources_down) is counted apart: its charts are set aside and nine in
ten of the rest must still be current. Only one publisher a day, never Yahoo, and the read names it.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from workers.indicators import facts as f
from workers.indicators.mood import market_mood
from workers.indicators.read_guard import needed_for_a_read
from workers.indicators.registry import all_markets
from workers.indicators.sources import PUBLISHERS
from workers.indicators.turning import holding_up, themes_against_index
from workers.world_sessions.sessions import closed_at

Series = list[tuple[str, float]]

MIN_SESSIONS = 60
ALLOWED_LAG = {"rba": 2, "ecb_yc": 2, "mof": 2, "boc": 2, "norges": 2, "ofr": 3}  # weekdays; every other source 1
PUBLISHED = set(PUBLISHERS)  # sources whose series are keyed "<source>:<series>"
MAX_STEPS_BACK = 3  # weekdays an exchange's expected session may step back when none of its charts traded
CLOSED_OR_STOPPED = "exchange_closed_or_feed_stopped"
SETTLE_NAMES = 10  # charts named in the settle check's output
QUOTED = ("better_than_usual", "worse_than_usual")
QUOTABLE_LIMIT = 5
BIGGEST_MOVES = 3
WEEK = 5  # sessions in "this week"
BREADTH = {"US above200": f.share_above_200, "World markets above200": f.share_above_200,
           "US hilo": f.highs_minus_lows, "ASX sectors above200": f.count_above_200}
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


def previous_weekday(day: date) -> date:
    day -= timedelta(days=1)
    while day.weekday() >= 5:
        day -= timedelta(days=1)
    return day


def exchange_sessions(entries: list[dict[str, Any]], built: dict[str, Series | None], contract: dict[str, Any],
                      now: datetime, settle_minutes: int) -> tuple[dict[str | None, date], dict[str | None, dict[str, str]]]:
    """The session each exchange's charts are held to, and the exchanges that did not trade it.

    Normally the newest weekday session that should have closed. When no chart on the exchange has a bar for it
    the exchange was closed (or its feed stopped), so the session steps back a weekday at a time, up to
    MAX_STEPS_BACK, to the newest one any chart has. A chart that lacks a session its exchange did trade
    stays behind. Past the cap the session stays where it was and the exchange is named "capped"."""
    newest: dict[str | None, str] = {}
    for entry in entries:
        series = built.get(entry["id"])
        if series:
            exchange = entry.get("exchange")
            newest[exchange] = max(newest.get(exchange, ""), series[-1][0])
    sessions: dict[str | None, date] = {}
    closed: dict[str | None, dict[str, str]] = {}
    for exchange in {entry.get("exchange") for entry in entries}:
        base = day = expected_session(exchange, contract, now, settle_minutes)
        sessions[exchange] = base
        last = newest.get(exchange)
        if last is None or last >= base.isoformat():
            continue  # nothing read on this exchange, or its newest bar is the expected session
        for _ in range(MAX_STEPS_BACK):
            day = previous_weekday(day)
            if last >= day.isoformat():
                sessions[exchange] = day
                closed[exchange] = {"status": "closed", "last_session": last, "expected": base.isoformat()}
                break
        else:
            closed[exchange] = {"status": "capped", "last_session": last, "expected": base.isoformat()}
    return sessions, closed


def settle_check(entries: list[dict[str, Any]], built: dict[str, Series | None], names: dict[str, str],
                 stored_closes: dict[str, tuple[str, float]]) -> dict[str, Any]:
    """Re-read each chart's newest stored session in today's fetch and count the charts whose close now
    differs from the stored row. A row is written once, so this is how a close that moved after it was
    stored (a late revision, a provider correction) is seen at all. A chart with no stored row or no
    comparable bar is not checked."""
    checked, differs = 0, []
    for entry in entries:
        if entry.get("same_as") or entry["id"] not in stored_closes or not built.get(entry["id"]):
            continue
        as_of, stored = stored_closes[entry["id"]]
        fresh = dict(built[entry["id"]]).get(as_of)
        if fresh is None or stored is None:
            continue
        checked += 1
        if round(fresh, 4) != round(float(stored), 4):
            differs.append(names[entry["id"]])
    return {"checked": checked, "differs": len(differs), "charts": sorted(differs)[:SETTLE_NAMES]}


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
        elif source in PUBLISHED:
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


def allowed_lag(chart: dict[str, Any], by_id: dict[str, dict[str, Any]]) -> int:
    """How many weekdays behind a chart may be: its source's own, or for one chart less another, the slower of the two."""
    if chart.get("source") == "derived":
        return max(allowed_lag(by_id[part], by_id) for part in chart["series"].split("-"))
    return ALLOWED_LAG.get(chart.get("source", "yahoo"), 1)


def chart_state(entry: dict[str, Any], series: Series | None, pair: tuple[Series | None, str] | None,
                expected: date, last_stored: str | None, lag: int = 1) -> dict[str, Any]:
    """Everything the run knows about one chart today: its row, whether it is current, and whether the
    row is new (a bar the store has not seen)."""
    if not series or len(series) < MIN_SESSIONS:
        return {"why": "too_short" if series else "not_read", "row": None, "new": False, "week": []}
    facts = f.facts_by_session(series, entry["unit"], futures=entry.get("kind") == "future")
    latest = facts[-1]
    source = entry.get("source", "yahoo")
    why = f.staleness(series, expected.isoformat(), allowed_weekdays=lag,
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


def reads_from(chart: dict[str, Any], by_id: dict[str, dict[str, Any]]) -> set[str]:
    """The publishers a chart's own numbers come from: both parts of a chart worked out from two others."""
    if chart["source"] == "derived":
        return set().union(*(reads_from(by_id[part], by_id) for part in chart["series"].split("-")))
    return {PUBLISHERS[chart["source"]]} if chart["source"] in PUBLISHED else set()


def sources_down(charts: list[dict[str, Any]], raw: dict[str, Series], states: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    """The publishers nothing came back from, most charts first, with how many charts each one costs. The first
    is set aside from the count a read needs; any other still counts against it. A publisher that answered with
    old figures, or with some of its series, is not down: its charts are simply not current. Yahoo is never here."""
    by_id = {c["id"]: c for c in charts}
    came: dict[str, bool] = {}
    for chart in charts:
        if chart["source"] in PUBLISHED:
            publisher = PUBLISHERS[chart["source"]]
            came[publisher] = came.get(publisher, False) or bool(raw.get(f"{chart['source']}:{chart['series']}"))
    cost = {publisher: sum(states[c["id"]]["why"] == "not_read" and publisher in reads_from(c, by_id) for c in charts)
            for publisher, answered in came.items() if not answered}
    ranked = sorted(cost.items(), key=lambda item: (-item[1], item[0]))
    return [{"source": publisher, "charts": n, "set_aside": place == 0} for place, (publisher, n) in enumerate(ranked)]


def compile_day(registry: dict[str, Any], raw: dict[str, Series], members: list[str],
                contract: dict[str, Any], now: datetime, settle_minutes: int,
                last_stored: dict[str, str],
                stored_closes: dict[str, tuple[str, float]] | None = None,
                themes: dict[str, list[str]] | None = None) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """The rows to store (new bars only: a chart whose bar the store already holds keeps its row) and the
    day's summary, which is what the read is handed. The summary's "settle" key is the run's own check
    (settle_check) and is not for the read: the job takes it out before storing."""
    contract = {**contract, "markets": all_markets(registry, contract)}
    built = build_series(registry, raw, members)
    charts = registry["charts"]
    by_id = {c["id"]: c for c in charts}
    units = {c["id"]: c["unit"] for c in charts}
    names = {c["id"]: c["name"] for c in charts}
    names.update({e["id"]: e["name"] for e in registry.get("etfs", [])})
    funds = registry.get("etfs", [])
    own = charts + [e for e in funds if not e.get("same_as")]
    sessions, closed = exchange_sessions(own, built, contract, now, settle_minutes)

    def hold(state: dict[str, Any], exchange: str | None) -> dict[str, Any]:
        """A chart behind on an exchange that is empty even three weekdays back is named for that in the
        summary. Its row still says "behind": the table takes only that or "not_updating" (migration 120)."""
        if state["why"] == "behind" and closed.get(exchange, {}).get("status") == "capped":
            state["why"] = CLOSED_OR_STOPPED
        return state

    states: dict[str, dict[str, Any]] = {}
    for chart in charts:
        pair = (built.get(chart["pair"]), units[chart["pair"]]) if chart.get("pair") else None
        exchange = chart.get("exchange")
        states[chart["id"]] = hold(chart_state(chart, built[chart["id"]], pair, sessions[exchange],
                                               last_stored.get(chart["id"]), allowed_lag(chart, by_id)), exchange)
    for etf in funds:
        if etf.get("same_as"):
            states[etf["id"]] = {**states[etf["same_as"]], "new": False}  # the chart's row stands for it
            continue
        states[etf["id"]] = hold(chart_state(etf, built[etf["id"]], None, sessions[etf["exchange"]], last_stored.get(etf["id"])), etf["exchange"])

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
    down = sources_down(charts, raw, states)
    needed = needed_for_a_read(len(charts) - sum(item["charts"] for item in down if item["set_aside"]))
    summary = {
        "as_of": expected_session("US", contract, now, settle_minutes).isoformat(),
        "charts": len(charts),
        "current": current,
        "needed": needed,
        "enough_for_a_read": current >= needed,
        "sources_down": down,
        "not_current": [{"chart": names[c["id"]], "why": states[c["id"]]["why"]} for c in charts
                        if states[c["id"]]["why"] is not None],
        # An exchange that did not trade the session it was due: "closed" says it last traded `last_session`
        # (the read can say "ASX closed since Thu 24 Dec" and its charts are current); "capped" is an
        # exchange still empty three weekdays back, whose charts are named not current.
        "exchanges_closed": [{"exchange": exchange or "24h", **info} for exchange, info in
                             sorted(closed.items(), key=lambda item: item[0] or "")],
        "classes": {cls: _group([c for c in charts if c["class"] == cls], states, names, cls in NAMED_CLASSES)
                    for cls in registry["classes"]},
        # The breadth charts' own levels: percent of the US list above its 200 day, new highs minus new
        # lows on the US list, and how many of the 11 ASX sectors are above their 200 day.
        "breadth": {names[c["id"]]: round(states[c["id"]]["row"]["close"], 1) for c in charts
                    if c["source"] == "breadth" and states[c["id"]]["why"] is None},
        "funds": {label: _group([e for e in funds if e["exchange"] == exchange], states, names)
                  for exchange, label in FUND_GROUPS.items()},
        # How nervous or confident US shares look, 0 to 100, with its five parts (mood.py). The read is not told it.
        "mood": market_mood(raw, sessions["US"].isoformat()),
        # How many scanned names hold above their 50-day average, and each theme against the S&P 500 (turning.py).
        # The app draws them; the read is not told them.
        "holding_up": holding_up(raw, members, sessions["US"].isoformat()),
        "themes_against_index": themes_against_index(raw, themes or {}, sessions["US"].isoformat()),
        "quotable_today": quotable[:QUOTABLE_LIMIT],
        "changes_today": len(changes),
        "charts_changed_today": len({chart_name for chart_name, _ in changes}),
        "held_as_roll": [names[c["id"]] for c in charts if states[c["id"]]["row"] and states[c["id"]]["row"]["held_as_roll"]],
        "settle": settle_check(own, built, names, stored_closes or {}),
    }
    return rows, summary
