"""How the charts connect, and what tended to follow (workers/indicators/connections.py). Made-up prices only."""

from __future__ import annotations

import copy
import json
import random
from datetime import date, timedelta

import pytest

from workers.indicators import connections as c
from workers.indicators import main as job
from workers.indicators.registry import load_registry
from workers.world_sessions.sessions import load_contract

CONTRACT = load_contract()
TEN_YEARS = 2520


def days(count: int, last: date = date(2026, 12, 24)) -> list[str]:
    out, day = [], last
    while len(out) < count:
        if day.weekday() < 5:
            out.append(day.isoformat())
        day -= timedelta(days=1)
    return out[::-1]


def pair(seed: int, share, count: int = TEN_YEARS):
    """Two price series whose daily moves share `share(i)` of their size."""
    rng, a, b, one, two = random.Random(seed), 100.0, 100.0, [], []
    for i, day in enumerate(days(count)):
        x, own, s = rng.gauss(0, 0.01), rng.gauss(0, 0.01), share(i)
        a, b = a * (1 + x), b * (1 + s * x + (1 - s * s) ** 0.5 * own)
        one.append((day, a))
        two.append((day, b))
    return one, two


def linked(a, b, a_clock=21.0, b_clock=21.0, today="2026-12-24"):
    return c.link(a, "percent", a_clock, b, "percent", b_clock, today, c.margin(129))


# --- the fixed list ---------------------------------------------------------------------------------------

def test_the_list_names_real_charts_and_a_broken_one_is_refused(tmp_path):
    registry = load_registry()
    good = c.load_connections(registry)
    assert len(good["links"]) == 43 and len(good["routes"]) == 6
    for spoil, words in (
        (lambda d: d["links"].append(["EQ01", "EQ01"]), "not two different charts"),
        (lambda d: d["links"].append(d["links"][0][::-1]), "listed twice"),
        (lambda d: d["routes"][0]["steps"].append({"chart": "ZZ99", "way": "up"}), "ZZ99 is not a chart"),
        (lambda d: d["routes"][0]["steps"].append({"chart": "CM01", "way": "up"}), "cannot be the trigger itself"),
        (lambda d: d["routes"][0]["steps"][0].update(way="sideways"), "up or down"),
    ):
        bad = copy.deepcopy(good)
        spoil(bad)
        (tmp_path / "bad.json").write_text(json.dumps(bad))
        with pytest.raises(c.ConnectionsError, match=words):
            c.load_connections(registry, tmp_path / "bad.json")


# --- links ------------------------------------------------------------------------------------------------

def test_a_real_link_is_found_by_day_week_and_month_and_eighteen_months_is_too_few():
    views = linked(*pair(1, lambda _: 0.8))["views"]
    assert {v: views[v]["verdict"] for v in ("day", "week", "month")} == {"day": "linked", "week": "linked", "month": "linked"}
    assert [views[v]["history"]["stretches"] for v in ("day", "week", "month")] == [2519, 503, 125]
    assert (views["day"]["year"]["stretches"], views["week"]["year"]["stretches"], views["month"]["year"]) == (252, 50, None)
    assert views["18_months"] == {"stretches": 6, "verdict": "too_few"}


def test_two_rising_prices_with_unrelated_changes_are_not_linked():
    a, b = pair(2, lambda _: 0.0)
    rising = [(day, value * 1.002**i) for i, (day, value) in enumerate(a)], [(day, value * 1.002**i) for i, (day, value) in enumerate(b)]
    assert linked(*rising)["views"]["day"]["verdict"] == "no_link"


def test_a_link_seen_only_this_year_or_only_before_it_is_not_steady():
    for share in (lambda i: 0.8 if i >= TEN_YEARS - 260 else 0.0, lambda i: 0.0 if i >= TEN_YEARS - 260 else 0.8):
        assert linked(*pair(3, share))["views"]["week"]["verdict"] == "not_steady"
    assert linked(*pair(4, lambda i: -0.8 if i >= TEN_YEARS - 260 else 0.8))["views"]["day"]["verdict"] == "not_steady"


def test_a_link_must_point_the_same_way_in_four_years_of_five():
    whole = {"strength": 0.5, "low": 0.4, "high": 0.6, "stretches": 500}
    year = {"strength": 0.5, "low": 0.1, "high": 0.8, "stretches": 50}
    mostly = {str(2016 + i): 0.4 if i >= 2 else -0.1 for i in range(10)}
    assert c.link_verdict(whole, year, mostly) == "linked"
    assert c.link_verdict(whole, year, {**mostly, "2018": -0.1}) == "not_steady"
    assert c.link_verdict(whole, year, {"2024": 0.5, "2025": 0.5}) == "too_few"  # two years cannot show it
    assert c.link_verdict(whole, {**year, "strength": 0.2}, mostly) == "not_steady"
    assert c.link_verdict({**whole, "low": -0.01}, year, mostly) == "not_steady"
    assert c.link_verdict({**whole, "strength": 0.2}, {**year, "strength": 0.1}, mostly) == "no_link"
    assert c.link_verdict({**whole, "stretches": 29}, year, mostly) == "too_few"


def test_a_short_history_never_counts_the_same_year_twice():
    for sessions in (253, 378, 504):  # a year, a year and a half, two years
        views = linked(*pair(12, lambda _: 0.8, sessions))["views"]
        assert {views[v]["verdict"] for v in c.VIEWS} == {"too_few"}
    views = linked(*pair(13, lambda i: 0.8 if i >= TEN_YEARS - 252 else 0.0))["views"]
    assert views["day"]["year"]["strength"] > 0.7 and abs(views["day"]["earlier"]["strength"]) < 0.1


def test_a_step_that_only_moves_with_its_trigger_is_not_seen_to_follow_it():
    # The step is priced before the trigger's close but dated the same day. Counted from that price, the day's
    # shared move would look like something that followed.
    right = cases = 0
    for seed in range(12):
        cause, step = pair(300 + seed, lambda _: 0.9)
        fired = c.triggers(cause, "percent", 5)
        early = [(step[i][0], step[i - 1][1]) for i in range(1, len(step))]
        counted = c.count(early, c.starts(cause[1:], 21, [i - 1 for i in fired], early, 21, 1), 1, "up")
        right, cases = right + counted["right"], cases + counted["n"]
    assert cases > 200 and 0.42 <= right / cases <= 0.58


def test_each_full_year_is_read_on_its_own():
    years = linked(*pair(11, lambda i: 0.9 if i >= TEN_YEARS // 2 else -0.9))["views"]["week"]["years"]
    assert years["2018"] < -0.7 and years["2025"] > 0.7
    assert "2017" not in years  # the prices start part way through it
    assert c.margin(1) == pytest.approx(1.96, abs=0.001) and c.margin(129) == pytest.approx(3.55, abs=0.01)


def test_luck_rarely_draws_a_link_and_a_real_one_is_rarely_missed():
    drawn = missed = 0
    for seed in range(40):
        drawn += any(linked(*pair(100 + seed, lambda _: 0.0))["views"][v]["verdict"] == "linked" for v in c.VIEWS)
        missed += linked(*pair(200 + seed, lambda _: 0.65))["views"]["week"]["verdict"] != "linked"
    assert drawn == 0 and missed <= 2


def test_one_wild_session_does_not_make_a_link():
    a, b = pair(5, lambda _: 0.0)
    for series in (a, b):  # both crash to a fifth for one session, near the end
        series[-40] = (series[-40][0], series[-40][1] / 5)
    assert linked(a, b)["views"]["day"]["verdict"] == "no_link"


def test_a_price_at_or_below_zero_leaves_that_change_out():
    a, b = pair(6, lambda _: 0.8)
    a[1200] = (a[1200][0], -37.6)
    assert linked(a, b)["views"]["week"]["verdict"] == "linked"


def test_the_answer_does_not_hang_on_the_day_it_is_read():
    a, b = pair(7, lambda _: 0.5)
    read = [linked(a[: len(a) - k], b[: len(b) - k])["views"]["week"]["year"]["strength"] for k in range(5)]
    assert max(read) - min(read) <= 0.06


def test_closes_are_matched_by_when_they_happened():
    charts = {chart["id"]: chart for chart in load_registry()["charts"]}
    at = {cid: c.clock(charts[cid], CONTRACT) for cid in ("AU01", "EQ01", "FX01", "FX02", "FX13", "CM01")}
    assert at["FX01"] < at["AU01"] < at["EQ01"] == at["FX02"] == at["CM01"] < at["FX13"]
    a, b = pair(8, lambda _: 0.8)
    dates = [day for day, _ in b]
    late = [(dates[i + 1], b[i][1]) for i in range(len(b) - 1)]  # each close printed with the next session's date
    assert linked(a, late, at["EQ01"], at["EQ01"])["views"]["day"]["verdict"] == "no_link"
    assert linked(a, late, at["EQ01"], at["FX01"])["views"]["day"]["verdict"] == "linked"
    assert linked(late, a, at["FX01"], at["EQ01"])["views"]["day"]["verdict"] == "linked"


def test_the_real_list_reads_on_the_real_markets_and_an_unlisted_one_stops_only_a_chart_in_use():
    registry = load_registry()
    connections = c.load_connections(registry)
    charts = {chart["id"]: chart for chart in registry["charts"]}
    unlisted = [cid for cid, chart in charts.items() if chart.get("exchange") and chart["exchange"] not in CONTRACT["markets"]]
    assert unlisted and not set(unlisted) & set(c.used(connections))  # Oslo and others are charts, and in no link or route
    assert all(-24 < c.clock(charts[cid], CONTRACT) <= 24 for cid in c.used(connections))
    nothing_read = c.compile_connections(connections, registry, {}, CONTRACT, "2026-12-24")
    assert len(nothing_read) == 49
    routes = [r["facts"] for r in nothing_read if r["kind"] == "route"]
    assert routes and all(r["since"] is None and r["after_18_months"]["missing"] is True for r in routes)
    moved = copy.deepcopy(registry)
    next(chart for chart in moved["charts"] if chart["id"] == "EQ02")["exchange"] = "ZZ"
    with pytest.raises(c.ConnectionsError, match=r"EQ02 \(.*Nasdaq.*\) trades on ZZ, which the market contract does not list"):
        c.compile_connections(connections, moved, {}, CONTRACT, "2026-12-24")


def test_a_week_with_a_holiday_matches_the_nearest_session_and_never_an_old_one():
    a = [("2026-12-21", 1.0), ("2026-12-22", 2.0), ("2026-12-24", 3.0)]
    b = [("2026-12-18", 7.0), ("2026-12-21", 8.0), ("2026-12-24", 9.0)]
    assert c.align(a, 21, b, 21) == [("2026-12-21", 1.0, 8.0), ("2026-12-24", 3.0, 9.0)]
    assert c.align(a, 21, b, -1) == [("2026-12-21", 1.0, 9.0), ("2026-12-22", 2.0, 9.0)]
    assert c.align(a, 5, b, 21) == [("2026-12-21", 1.0, 7.0), ("2026-12-22", 2.0, 8.0), ("2026-12-24", 3.0, 8.0)]
    assert c.align(a, 21, [("2026-11-02", 7.0)], 21) == []


def test_apart_now_needs_a_link_and_two_big_moves_against_it():
    a, b = pair(9, lambda _: 0.8)
    up = [(day, value * (1.01 ** max(0, i - (TEN_YEARS - 21)))) for i, (day, value) in enumerate(a)]
    down = [(day, value * (0.99 ** max(0, i - (TEN_YEARS - 21)))) for i, (day, value) in enumerate(b)]
    now = linked(up, down)["apart"]
    assert now["now"] is True and now["a"] > 0 > now["b"]
    assert linked(a, b)["apart"]["now"] is False
    assert linked(*pair(10, lambda _: 0.0))["apart"] is None  # no usual link to break
    assert linked(up, down, today="2027-01-20")["apart"] is None  # old closes say nothing about now


# --- routes -----------------------------------------------------------------------------------------------

def flat(count: int, moves: dict[int, float]) -> list[tuple[str, float]]:
    value, out = 100.0, []
    for i, day in enumerate(days(count)):
        value *= 1 + moves.get(i, 0.0)
        out.append((day, value))
    return out


def test_a_trigger_counts_once_however_long_it_lasts():
    series = flat(200, {50: 0.2, 55: 0.05, 60: 0.05, 120: 0.2})
    assert c.triggers(series, "percent", 15) == [50, 120]
    assert c.triggers(flat(200, {50: -0.2}), "percent", -15) == [50]
    assert c.triggers(series, "percent", -15) == []
    assert c.separate([50, 60, 69, 70, 95], 20) == [50, 70, 95]


def test_a_step_starts_at_the_first_close_after_the_trigger_was_known():
    series = flat(120, {})
    assert c.starts(series, 21, [50], series, 24, 5) == [50]  # Bitcoin's day ends after the US close
    assert c.starts(series, 21, [50], series, 21, 5) == [51]  # the same clock is not after: yields are priced before the shares close
    assert c.starts(series, 21, [50], series, 5, 5) == [51]  # Australia had already shut
    assert c.starts(series, 21, [50], series, -1, 5) == [51]  # a currency close is a session behind its date
    assert c.starts(series, 21, [50, 52, 118], series, 21, 5) == [51]  # overlapping, and not finished yet
    assert c.starts(series, 21, [30, 60, 100], series, 21, 40) == [31]  # 60 overlaps, 100 is not finished


def test_times_out_of_times_against_the_usual_rate():
    target = flat(101, {i: 0.01 if i % 4 else -0.01 for i in range(1, 101)})
    counted = c.count(target, [3, 7, 10], 1, "up")
    assert (counted["right"], counted["n"], counted["usual"], counted["sessions"]) == (1, 3, 75, 1)
    assert counted["p"] is None  # three cases are never tested


def test_fishers_exact_test_matches_known_answers():
    assert c.fisher(3, 4, 1, 4) == pytest.approx(0.4857, abs=1e-4)  # the lady tasting tea
    assert c.fisher(8, 10, 1, 6) == pytest.approx(0.0350, abs=1e-4)
    assert c.fisher(20, 40, 60, 120) == pytest.approx(1.0)


def test_more_than_usual_allows_for_every_step_looked_at():
    def tested(p, right=30):
        return {"p": p, "right": right, "n": 40, "usual": 50}

    alone = [tested(0.01)]
    c.judge(alone)
    assert alone[0]["verdict"] == "more"
    crowd = [tested(0.01)] + [{"p": None, "right": 1, "n": 9, "usual": 50} for _ in range(75)]
    c.judge(crowd)
    assert crowd[0]["verdict"] == "no_better" and crowd[1]["verdict"] == "too_few"
    against = [tested(0.0001, right=5)] + [tested(0.5) for _ in range(75)]
    c.judge(against)
    assert against[0]["verdict"] == "less" and {x["verdict"] for x in against[1:]} == {"no_better"}


def world(seed: int, follow: float = 0.0):
    """A made-up registry's worth of prices. `follow`: how hard petrol is pushed each session for 20 after oil jumps."""
    registry, rng = load_registry(), random.Random(seed)
    built = {}
    for chart in registry["charts"]:
        value, out = 100.0, []
        for day in days(TEN_YEARS):
            value *= 1 + rng.gauss(0, 0.035)  # lively enough that a trigger is met 30 times or more
            out.append((day, value))
        built[chart["id"]] = out
    fired = c.triggers(built["CM01"], "percent", 15)
    value, petrol = 100.0, []
    for i, day in enumerate(days(TEN_YEARS)):
        value *= 1 + rng.gauss(0, 0.02) + (follow if any(0 < i - f <= 20 for f in fired) else 0.0)
        petrol.append((day, value))
    built["CM04"] = petrol
    return registry, built


def compiled(registry, built):
    return c.compile_connections(c.load_connections(registry), registry, built, CONTRACT, "2026-12-24")


def test_unrelated_markets_give_no_claim_and_a_planted_one_is_found():
    claims = 0
    for seed in range(12):
        rows = compiled(*world(seed))
        claims += sum(a["verdict"] in ("more", "less") for r in rows if r["kind"] == "route"
                      for s in r["facts"]["steps"] for a in s["ahead"].values())
    assert claims <= 1
    oil = next(r for r in compiled(*world(1, follow=0.02)) if r["id"] == "oil_up")["facts"]
    month = next(s for s in oil["steps"] if s["chart"] == "CM04")["ahead"]["month"]
    assert month["verdict"] == "more" and month["right"] <= month["n"] <= oil["cases"] and month["n"] >= 30


def test_every_row_is_small_and_a_chart_not_read_is_named():
    registry, built = world(3)
    built["CM04"] = None
    rows = compiled(registry, built)
    assert len(rows) == 49 and len({(r["kind"], r["id"]) for r in rows}) == 49
    assert max(len(json.dumps(r["facts"])) for r in rows) < 4000
    by_id = {r["id"]: r["facts"] for r in rows}
    assert by_id["CM04-CM01"]["missing"] == ["CM04"] and "views" not in by_id["CM04-CM01"]
    petrol = next(s for s in by_id["oil_up"]["steps"] if s["chart"] == "CM04")["ahead"]["week"]
    assert petrol["missing"] is True and petrol["verdict"] == "too_few"
    slow = by_id["oil_up"]["slow"][0]
    assert slow["ahead"]["sessions"] == 126 and slow["ahead"]["verdict"] == "too_few"
    past = by_id["oil_up"]["after_18_months"]["cases"]
    assert 1 <= len(past) <= 6 and all(p["low"] <= p["end"] <= p["high"] for p in past)
    assert "missing" not in by_id["oil_up"]["after_18_months"]
    built["AU01"] = None
    oil = next(r["facts"] for r in compiled(registry, built) if r["id"] == "oil_up")
    assert oil["since"] and oil["after_18_months"] == {"chart": "AU01", "cases": [], "missing": True}


# --- the job ----------------------------------------------------------------------------------------------

class Store:
    def __init__(self, missing=False, broken=False):
        self.rows, self.missing, self.broken = [], missing, broken

    def table(self, name):
        assert name == job.CONNECTIONS_TABLE
        return self

    def select(self, *_):
        return self

    limit = select

    def upsert(self, rows, on_conflict):
        assert on_conflict == "kind,id"
        if self.broken:
            raise RuntimeError("the store said no")
        self.rows = rows
        return self

    def execute(self):
        if self.missing:
            raise type("NoTable", (Exception,), {"code": "PGRST205"})()
        return self


def test_the_job_stores_49_rows_and_a_fault_is_reported_not_raised(monkeypatch):
    registry, built = world(4)
    monkeypatch.setattr(job, "build_series", lambda *_: built)
    store = Store()
    assert job.store_connections(store, registry, {}, [], CONTRACT, "2026-12-24") == {"connections": 49}
    assert {row["as_of"] for row in store.rows} == {"2026-12-24"} and all(row["written_at"] for row in store.rows)
    assert job.store_connections(Store(missing=True), registry, {}, [], CONTRACT, "2026-12-24") == {"connections": "table missing"}
    assert str(job.store_connections(Store(broken=True), registry, {}, [], CONTRACT, "2026-12-24")["connections"]).startswith("failed")
