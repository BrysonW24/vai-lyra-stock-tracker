"""The one-off long read of the routes (workers/indicators/routes_history.py). Made-up prices only."""

from __future__ import annotations

import random
from datetime import date, timedelta

from workers.indicators import connections as c
from workers.indicators import routes_history as h
from workers.indicators.registry import load_registry
from workers.world_sessions.sessions import load_contract

CONTRACT, REGISTRY = load_contract(), load_registry()
LIST = c.load_connections(REGISTRY)


def days(first: date, last: date = date(2026, 12, 24)) -> list[str]:
    return [d.isoformat() for d in (first + timedelta(n) for n in range((last - first).days + 1)) if d.weekday() < 5]


def world(seed: int, late: dict[str, date] | None = None) -> dict[str, list[tuple[str, float]]]:
    rng, built = random.Random(seed), {}
    for cid in {cid for route in LIST["routes"] for cid in h.charts_of(route)}:
        value, out = 100.0, []
        for day in days((late or {}).get(cid, date(1996, 1, 1))):
            value *= 1 + rng.gauss(0, 0.02)
            out.append((day, value))
        built[cid] = out
    return built


def test_a_route_goes_back_as_far_as_its_shortest_chart_and_no_further():
    routes = {r["id"]: r for r in h.read_routes(LIST, REGISTRY, world(1, {"CM04": date(2005, 3, 1)}), CONTRACT)}
    assert (routes["oil_up"]["since"], routes["oil_up"]["held_back_by"]) == ("2005-03-01", ["CM04"])
    assert routes["shares_down"]["since"] == "1996-01-01"


def test_history_starts_after_its_last_long_hole():
    held = [(day, 1.0) for day in days(date(2000, 1, 3), date(2000, 6, 30))]
    after = [(day, 1.0) for day in days(date(2000, 9, 1), date(2000, 12, 29))]
    assert h.unbroken(held + after)[0][0] == "2000-09-01"
    assert h.unbroken(held)[0][0] == "2000-01-03"  # weekends are not holes


def test_the_two_parts_add_up_to_the_whole():
    for route in h.read_routes(LIST, REGISTRY, world(2), CONTRACT):
        assert 0 < route["cases_before_2016"] < route["cases"]
        for step in route["steps"]:
            for one in step["ahead"].values():
                before, since = one["parts"]["before_2016"], one["parts"]["since_2016"]
                assert before["n"] + since["n"] == one["n"] and before["right"] + since["right"] == one["right"]
                pooled = (before["usual_right"] + since["usual_right"]) / (before["windows"] + since["windows"])
                assert round(100 * pooled) == one["usual"]


def test_a_pattern_that_turned_around_is_changed_and_not_claimed():
    def step(before: tuple[int, int], since: tuple[int, int], p: float):
        part = lambda right, n: {"right": right, "n": n, "usual_right": 500, "windows": 1000}
        return {"right": before[0] + since[0], "n": before[1] + since[1], "usual": 50, "p": p,
                "parts": {"before_2016": part(*before), "since_2016": part(*since)}}

    held, turned, late_only = step((45, 50), (16, 20), 1e-6), step((49, 50), (8, 20), 1e-6), step((0, 0), (38, 40), 1e-6)
    h.settle([held, turned, late_only])
    assert [held["verdict"], turned["verdict"], late_only["verdict"]] == ["more", "changed", "more"]


def test_unrelated_markets_over_thirty_years_give_no_claim():
    claims = [a["verdict"] for seed in range(6) for route in h.read_routes(LIST, REGISTRY, world(20 + seed), CONTRACT)
              for step in route["steps"] for a in step["ahead"].values()]
    assert claims.count("no_better") > 300 and claims.count("more") + claims.count("less") <= 1


def test_no_price_is_written():
    text = str(h.read_routes(LIST, REGISTRY, world(3), CONTRACT))
    assert "close" not in text and len(text) < 40_000
