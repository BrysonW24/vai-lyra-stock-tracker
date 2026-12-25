"""The indicator job: its source parsers, the day's compile, and what it stores and prunes
(workers/indicators/sources.py, compile.py, main.py)."""

from __future__ import annotations

import math
import random
import re
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest

from workers.indicators import main as job
from workers.indicators import sources
from workers.indicators.compile import PUBLISHED, compile_day, expected_session
from workers.indicators.registry import load_registry, yahoo_symbols
from workers.world_sessions.sessions import load_contract

CONTRACT = load_contract()
FRIDAY_RUN = datetime(2026, 12, 11, 21, 10, tzinfo=timezone.utc)  # 8:10am Saturday in Sydney


def weekdays_to(last: date, count: int) -> list[str]:
    out, day = [], last
    while len(out) < count:
        if day.weekday() < 5:
            out.append(day.isoformat())
        day -= timedelta(days=1)
    return out[::-1]


def walk(seed: int, last: date, count: int = 400, start: float = 100.0) -> list[tuple[str, float]]:
    rng, value, out = random.Random(seed), start, []
    for day in weekdays_to(last, count):
        value *= 1 + rng.gauss(0, 0.01)
        out.append((day, value))
    return out


# --- sources -------------------------------------------------------------------------------------------

def test_treasury_columns_read_every_year_and_skip_blanks():
    year_one = "﻿Date,3 Mo,2 Yr,10 Yr\n12/31/2025,4.31,3.48,4.17\n12/30/2025,4.32,,4.15\n"
    year_two = "Date,3 Mo,2 Yr,10 Yr\n12/11/2026,3.70,3.51,4.14\nnot a date,1,1,1\n"
    got = sources.treasury_columns([year_one, year_two], {"2 Yr", "10 Yr"})
    assert got["10 Yr"] == [("2025-12-30", 4.15), ("2025-12-31", 4.17), ("2026-12-11", 4.14)]
    assert got["2 Yr"] == [("2025-12-31", 3.48), ("2026-12-11", 3.51)]  # the blank day is left out


def test_rba_series_finds_columns_on_the_series_id_row():
    table = (
        "F2 CAPITAL MARKET YIELDS,,\nTitle,2 year,10 year\nSeries ID,FCMYGBAG2D,FCMYGBAG10D\n"
        "09-Dec-2026,3.61,4.40\n10-Dec-2026,3.63,\n11-Dec-2026,3.60,4.38\n"
    )
    got = sources.rba_series(table, {"FCMYGBAG2D", "FCMYGBAG10D"})
    assert got["FCMYGBAG2D"] == [("2026-12-09", 3.61), ("2026-12-10", 3.63), ("2026-12-11", 3.6)]
    assert got["FCMYGBAG10D"] == [("2026-12-09", 4.4), ("2026-12-11", 4.38)]
    with pytest.raises(ValueError, match="Series ID"):
        sources.rba_series("no header here\n", {"FCMYGBAG2D"})


ECB_XML = (
    '<Cube><Cube time="2026-12-11"><Cube currency="USD" rate="1.25"/><Cube currency="CNY" rate="8.75"/></Cube>'
    '<Cube time="2026-12-10"><Cube currency="USD" rate="1.20"/></Cube>'
    '<Cube time="2015-12-31"><Cube currency="USD" rate="1.09"/><Cube currency="CNY" rate="7.06"/></Cube></Cube>'
)


def test_ecb_pairs_come_from_two_rates_of_the_same_day():
    got = sources.read_ecb_fx({"USD/CNY", "EUR/USD", "CNY/USD"}, "2016-01-01", lambda _: ECB_XML)
    assert got["USD/CNY"] == [("2026-12-11", 7.0)]  # no yuan rate on the 10th, and 2015 is before the start
    assert got["EUR/USD"] == [("2026-12-10", 1.2), ("2026-12-11", 1.25)]
    assert got["CNY/USD"] == [("2026-12-11", pytest.approx(1 / 7))]


def test_ecb_yields_and_the_gap_between_two_of_them():
    asked = []

    def read(url):
        asked.append(url)
        return ("KEY,INSTRUMENT_FM,DATA_TYPE_FM,TIME_PERIOD,OBS_VALUE\n"
                "a,G_N_A,SR_10Y,2026-12-10,3.0\na,G_N_A,SR_10Y,2026-12-11,3.25\n"
                "c,G_N_C,SR_10Y,2026-12-11,3.75\nc,G_N_C,SR_10Y,2026-12-14,NaN\n")

    got = sources.read_ecb_yields({"G_N_A.SR_10Y", "G_N_C.SR_10Y-G_N_A.SR_10Y"}, "2016-01-01", read)
    assert got["G_N_A.SR_10Y"] == [("2026-12-10", 3.0), ("2026-12-11", 3.25)]
    assert got["G_N_C.SR_10Y-G_N_A.SR_10Y"] == [("2026-12-11", 0.5)]
    assert len(asked) == 1 and "G_N_A+G_N_C" in asked[0]


def test_japans_two_files_join_and_skip_titles_notes_and_dashes():
    def read(url):
        if "historical" in url:
            return "Interest Rate,,\nDate,2Y,10Y\n2015/12/30,0.1,0.2\n2026/11/30,1.80,2.70\n"
        return 'Interest Rate (December 2026),,\nDate,2Y,10Y\n2026/12/1,1.81,-\n2026/12/2,1.85,2.78\n"a note, below",,\n'

    got = sources.read_mof({"2Y", "10Y"}, "2016-01-01", read)
    assert got["2Y"] == [("2026-11-30", 1.8), ("2026-12-01", 1.81), ("2026-12-02", 1.85)]
    assert got["10Y"] == [("2026-11-30", 2.7), ("2026-12-02", 2.78)]
    with pytest.raises(ValueError, match="header"):
        sources.read_mof({"2Y"}, "2016-01-01", lambda _: "<html>moved</html>")


def test_canada_norway_and_the_stress_index_read_their_own_shapes():
    canada = ('"TERMS AND CONDITIONS"\n"https://www.bankofcanada.ca/terms/"\n\n"SERIES"\n"id","label"\n"X10","Ten year"\n\n'
              '"OBSERVATIONS"\n"date","X10"\n"2026-12-10","3.70"\n"2026-12-11",""\n"2026-12-14","3.73"\n')
    assert sources.read_bank_of_canada({"X10"}, "2016-01-01", lambda _: canada) == {"X10": [("2026-12-10", 3.7), ("2026-12-14", 3.73)]}
    norway = "TENOR;TIME_PERIOD;OBS_VALUE\n10Y;2026-12-11;4.298\n10Y;2026-12-10;4.276\n"
    assert sources.read_norges({"10Y"}, "2016-01-01", lambda _: norway) == {"10Y": [("2026-12-10", 4.276), ("2026-12-11", 4.298)]}
    stress = "Date,OFR FSI,Credit\n2015-12-31,1,1\n2026-12-10,-2.1,-0.7\n"
    assert sources.read_ofr({"Credit"}, "2016-01-01", lambda _: stress) == {"Credit": [("2026-12-10", -0.7)]}


def official_registry() -> dict:
    charts = [("F1", "ecb_fx", "USD/CNY"), ("O1", "ofr", "Credit"), ("O2", "ofr", "Funding")]
    return {"charts": [{"id": i, "source": s, "series": k} for i, s, k in charts]}


def test_an_official_source_is_tried_again_and_one_down_never_costs_another():
    asked, waits = [], []

    def text(url):
        asked.append(url)
        if "ecb.europa.eu" in url and len(asked) < 3:
            raise TimeoutError("slow today")
        if "ecb.europa.eu" in url:
            return ECB_XML
        return "Date,Credit\n2026-12-10,-0.7\n"

    got, failed = sources.fetch_all(official_registry(), [], CONTRACT, FRIDAY_RUN, 5, text=text, pause=waits.append)
    assert got["ecb_fx:USD/CNY"] == [("2026-12-11", 7.0)] and len(asked) == 4  # two slow answers, then a good one
    assert waits.count(sources.OFFICIAL_WAIT_SECONDS) == 2
    assert got["ofr:Credit"] and failed == {"ofr:Funding": "nothing_published"}

    def down(url):
        if "ecb.europa.eu" in url:
            raise TimeoutError("down")
        return "Date,Credit,Funding\n2026-12-10,-0.7,-0.1\n"

    got, failed = sources.fetch_all(official_registry(), [], CONTRACT, FRIDAY_RUN, 5, text=down, pause=lambda _: None)
    assert set(got) == {"ofr:Credit", "ofr:Funding"} and failed == {"ecb_fx:USD/CNY": "TimeoutError"}


def test_a_us_bar_counts_once_the_close_has_settled():
    def at(day: str, hour: int) -> int:
        return int(datetime.fromisoformat(f"{day}T{hour:02d}:00:00+00:00").timestamp())

    chart = {"meta": {"exchangeTimezoneName": "America/New_York"},
             "timestamp": [at("2026-12-10", 14), at("2026-12-11", 14)],
             "indicators": {"quote": [{"close": [101.0, 102.0]}]}}
    us = CONTRACT["markets"]["US"]
    before_close = datetime(2026, 12, 11, 20, 0, tzinfo=timezone.utc)
    assert sources.yahoo_series(chart, us, before_close, 5)[0] == [("2026-12-10", 101.0)]
    assert sources.yahoo_series(chart, us, FRIDAY_RUN, 5)[0] == [("2026-12-10", 101.0), ("2026-12-11", 102.0)]
    # Lyra's world board waits 30 minutes after the close; at 21:10 UTC in December that would leave the day out.
    assert sources.yahoo_series(chart, us, FRIDAY_RUN, 30)[0] == [("2026-12-10", 101.0)]


def test_the_session_each_chart_should_have():
    assert expected_session("US", CONTRACT, FRIDAY_RUN, 5) == date(2026, 12, 11)
    assert expected_session("AU", CONTRACT, FRIDAY_RUN, 5) == date(2026, 12, 11)
    assert expected_session(None, CONTRACT, FRIDAY_RUN, 5) == date(2026, 12, 10)  # round the clock: yesterday
    monday = datetime(2026, 12, 14, 21, 10, tzinfo=timezone.utc)
    assert expected_session(None, CONTRACT, monday, 5) == date(2026, 12, 11)  # back over the weekend
    saturday = datetime(2026, 12, 12, 21, 10, tzinfo=timezone.utc)
    assert expected_session("US", CONTRACT, saturday, 5) == date(2026, 12, 11)


def test_fetch_all_reads_each_series_once_and_one_failure_costs_nothing_else():
    registry = load_registry()
    asked: list[str] = []

    def chart(symbol: str) -> dict:
        asked.append(symbol)
        if symbol == "^VIX3M":
            raise ConnectionError("refused")
        return {"meta": {}, "timestamp": [], "indicators": {"quote": [{"close": []}]}}

    texts: list[str] = []

    def text(url: str) -> str:
        texts.append(url)
        return "Series ID,FCMYGBAG2D,FCMYGBAG10D,FIRMMCRTD,FXRTWI\n" if "rba.gov.au" in url else "Date\n"

    got, failed = sources.fetch_all(registry, ["AAPL", "XLK"], CONTRACT, FRIDAY_RUN, 5,
                                    chart=chart, text=text, pause=lambda _: None)
    assert sorted(asked) == sorted(set(asked)) and "AAPL" in asked  # a scan name a chart already reads is not asked twice
    assert set(yahoo_symbols(registry)) <= set(asked)
    assert failed.pop("^VIX3M") == "ConnectionError"
    # Every other failure is an official file these stand-in answers leave empty, each named on its own.
    assert failed and {key.partition(":")[0] for key in failed} == set(sources.OFFICIAL)
    assert sum("daily_treasury_yield_curve" in url for url in texts) == 11  # 2016 to 2026
    assert sum("rba.gov.au" in url for url in texts) == 3


# --- compile -------------------------------------------------------------------------------------------

def small_registry() -> dict:
    return {
        "classes": ["shares", "bonds_rates", "volatility_internals"],
        "charts": [
            {"id": "S1", "class": "shares", "name": "Share one", "source": "yahoo", "series": "AAA", "pair": "S2", "unit": "percent", "kind": "index", "exchange": "US"},
            {"id": "S2", "class": "shares", "name": "Share two", "source": "yahoo", "series": "BBB", "pair": None, "unit": "percent", "kind": "index", "exchange": "US"},
            {"id": "B1", "class": "bonds_rates", "name": "Ten year", "source": "treasury", "series": "10 Yr", "pair": None, "unit": "points", "kind": "yield", "exchange": "US"},
            {"id": "B2", "class": "bonds_rates", "name": "Two year", "source": "treasury", "series": "2 Yr", "pair": None, "unit": "points", "kind": "yield", "exchange": "US"},
            {"id": "B3", "class": "bonds_rates", "name": "Curve", "source": "derived", "series": "B1-B2", "pair": None, "unit": "points", "kind": "curve", "exchange": "US"},
            {"id": "V1", "class": "volatility_internals", "name": "List above 200 day", "source": "breadth", "series": "US above200", "members": "us_scan_list", "pair": None, "unit": "points", "kind": "breadth", "exchange": "US"},
            {"id": "V2", "class": "volatility_internals", "name": "One over two", "source": "ratio", "series": "AAA/BBB", "pair": None, "unit": "percent", "kind": "ratio", "exchange": "US"},
        ],
        "etfs": [
            {"id": "ET01", "name": "Fund like share one", "series": "AAA", "exchange": "US", "unit": "percent", "kind": "fund", "same_as": "S1"},
            {"id": "ET02", "name": "Fund three", "series": "CCC", "exchange": "US", "unit": "percent", "kind": "fund", "same_as": None},
        ],
    }


def small_raw(last: date = date(2026, 12, 11)) -> dict:
    raw = {symbol: walk(seed, last) for seed, symbol in enumerate(["AAA", "BBB", "CCC", "M1", "M2", "M3"])}
    raw["treasury:10 Yr"] = [(d, 4 + v / 1000) for d, v in walk(10, last)]
    raw["treasury:2 Yr"] = [(d, 3 + v / 1000) for d, v in walk(11, last)]
    return raw


def test_a_fresh_day_compiles_every_chart_and_one_summary():
    rows, summary = compile_day(small_registry(), small_raw(), ["M1", "M2", "M3"], CONTRACT, FRIDAY_RUN, 5, {})
    by_id = {row["chart_id"]: row for row in rows}
    assert set(by_id) == {"S1", "S2", "B1", "B2", "B3", "V1", "V2", "ET02"}  # ET01 is S1's row
    assert by_id["B3"]["close"] == round(by_id["B1"]["close"] - by_id["B2"]["close"], 4)
    assert by_id["B3"]["unit"] == "points" and all(row["as_of"] == "2026-12-11" for row in rows)
    assert by_id["S1"]["divergence"]["with"] == "S2"
    assert summary["as_of"] == "2026-12-11" and summary["current"] == 7 and summary["not_current"] == []
    assert summary["enough_for_a_read"] is False  # 7 is under the 90 a read needs
    shares = summary["classes"]["shares"]
    assert shares["charts"] == 2 and shares["current"] == 2
    assert sum(shares["weekly_trend"].values()) == 2
    assert summary["funds"]["us"]["charts"] == 2  # the fund covered by a chart counts in its group
    # Bonds and volatility mix directions (yields against bond prices, the VIX against breadth), so
    # their charts are also listed by name with their own facts; shares are not.
    assert set(summary["classes"]["bonds_rates"]["by_chart"]) == {"Ten year", "Two year", "Curve"}
    assert summary["classes"]["bonds_rates"]["by_chart"]["Curve"]["weekly_trend"] == by_id["B3"]["trend_w"]
    assert "by_chart" not in shares
    assert summary["breadth"] == {"List above 200 day": round(by_id["V1"]["close"], 1)}


def test_a_chart_behind_is_named_not_counted_and_reports_no_changes():
    raw = small_raw()
    raw["BBB"] = walk(1, date(2026, 12, 8))  # three weekdays behind
    rows, summary = compile_day(small_registry(), raw, ["M1", "M2", "M3"], CONTRACT, FRIDAY_RUN, 5, {})
    by_id = {row["chart_id"]: row for row in rows}
    assert {"chart": "Share two", "why": "behind"} in summary["not_current"]
    assert by_id["S2"]["stale"] == "behind" and by_id["S2"]["changed_today"] == []
    assert summary["classes"]["shares"]["current"] == 1


def test_a_missing_source_is_not_read_and_so_is_what_is_built_from_it():
    raw = small_raw()
    del raw["treasury:2 Yr"]
    rows, summary = compile_day(small_registry(), raw, ["M1", "M2", "M3"], CONTRACT, FRIDAY_RUN, 5, {})
    assert {"chart": "Two year", "why": "not_read"} in summary["not_current"]
    assert {"chart": "Curve", "why": "not_read"} in summary["not_current"]
    assert "B3" not in {row["chart_id"] for row in rows}


def test_a_source_that_publishes_late_is_held_to_its_own_lag_and_so_is_a_spread_built_on_it():
    registry = small_registry()
    registry["charts"] += [
        {"id": "O1", "class": "bonds_rates", "name": "Stress", "source": "ofr", "series": "Credit", "pair": None, "unit": "points", "kind": "index", "exchange": "US"},
        {"id": "O2", "class": "bonds_rates", "name": "Ten year less stress", "source": "derived", "series": "B1-O1", "pair": None, "unit": "points", "kind": "spread", "exchange": "US"},
    ]
    raw = small_raw()
    raw["ofr:Credit"] = walk(12, date(2026, 12, 8))  # three weekdays behind the session
    _, summary = compile_day(registry, raw, ["M1", "M2", "M3"], CONTRACT, FRIDAY_RUN, 5, {})
    assert summary["not_current"] == []
    raw["ofr:Credit"] = walk(12, date(2026, 12, 7))
    _, summary = compile_day(registry, raw, ["M1", "M2", "M3"], CONTRACT, FRIDAY_RUN, 5, {})
    assert {item["chart"] for item in summary["not_current"]} == {"Stress", "Ten year less stress"}


def test_a_bar_already_stored_is_not_written_again_so_its_changes_are_reported_once():
    registry, raw = small_registry(), small_raw()
    rows, _ = compile_day(registry, raw, ["M1", "M2", "M3"], CONTRACT, FRIDAY_RUN, 5, {})
    stored = {row["chart_id"]: row["as_of"] for row in rows}
    again, summary = compile_day(registry, raw, ["M1", "M2", "M3"], CONTRACT, FRIDAY_RUN, 5, stored)
    assert again == []  # a US holiday, or a second run: nothing new, nothing repeated
    assert summary["changes_today"] == 0 and summary["current"] == 7  # still current, still counted


def test_only_a_change_that_stands_out_from_chance_is_quotable():
    # A clean 80-session cycle: each cross above the 50 day average lands at the same point of the
    # cycle, so the next 20 sessions go the same way every time - a record the strict rule must quote.
    from workers.indicators import facts as f

    closes = [100 + 10 * math.sin(2 * math.pi * i / 80) for i in range(2600)]
    session = f.facts_by_session(list(zip(weekdays_to(date(2026, 12, 11), 2600), closes)), "percent")
    crosses = [i for i in range(1, 2600) if ("crossed_above_50d", "up") in f.events(session[i - 1], session[i])]
    cut = crosses[-1] + 1  # end the series on a session where it crosses
    raw = {**small_raw(), "AAA": list(zip(weekdays_to(date(2026, 12, 11), cut), closes[:cut]))}
    rows, summary = compile_day(small_registry(), raw, ["M1", "M2", "M3"], CONTRACT, FRIDAY_RUN, 5, {})

    change = next(c for c in {r["chart_id"]: r for r in rows}["S1"]["changed_today"] if c["event"] == "crossed_above_50d")
    assert change["record"]["n"] >= 30 and change["record"]["verdict"] in ("better_than_usual", "worse_than_usual")
    quoted = {k: change["record"][k] for k in ("n", "right", "rate", "usual", "verdict")}
    quoted |= {"confirmed_by": change["confirmed_by"], "not_confirmed_by": change["not_confirmed_by"]}
    assert {"chart": "Share one", "event": "crossed_above_50d", **quoted} in summary["quotable_today"]
    # The random walks' changes have short or ordinary records: none of them is quoted.
    assert {q["chart"] for q in summary["quotable_today"]} == {"Share one"}
    assert all(q["verdict"] in ("better_than_usual", "worse_than_usual") for q in summary["quotable_today"])


def _state(trend_w, *, pair=None, corr=None, diverging=False, why=None):
    divergence = {"with": pair, "corr": corr, "diverging": diverging} if pair else None
    return {"why": why, "row": {"trend_w": trend_w, "divergence": divergence, "changed_today": []}}


def test_a_partner_confirms_a_change_the_way_their_link_says_it_should():
    from workers.indicators.compile import confirmation, partners

    charts = [
        {"id": "CU", "pair": "AUD"}, {"id": "AUD", "pair": None}, {"id": "AL", "pair": "CU"},
        {"id": "TLT", "pair": "TNX"}, {"id": "TNX", "pair": None}, {"id": "IG", "pair": "TLT"},
        {"id": "LOOSE", "pair": "CU"}, {"id": "LATE", "pair": "CU"},
    ]
    names = {c["id"]: c["id"].lower() for c in charts}
    links = partners(charts)
    assert links["CU"] == ["AL", "AUD", "LATE", "LOOSE"]  # its own pair, and every chart naming it

    states = {
        "CU": _state("down", pair="AUD", corr=0.57),
        "AUD": _state("down"),
        "AL": _state("up", pair="CU", corr=0.6),       # usually with copper, still rising: not confirmed
        "LOOSE": _state("down", pair="CU", corr=0.1),  # no usual link: says nothing
        "LATE": _state("down", pair="CU", corr=0.8, why="behind"),  # not current: says nothing
        "TLT": _state("up", pair="TNX", corr=-0.9),
        "TNX": _state("down"),                          # yield falling as long Treasuries rise: confirms
        "IG": _state("flat", pair="TLT", corr=0.7),     # flat: not confirmed
    }
    assert confirmation("CU", "down", links, states, names) == {"confirmed_by": ["aud"], "not_confirmed_by": ["al"]}
    assert confirmation("TLT", "up", links, states, names) == {"confirmed_by": ["tnx"], "not_confirmed_by": ["ig"]}
    # The same partner pointing the right way but moving against their usual link does not confirm.
    states["CU"] = _state("down", pair="AUD", corr=0.57, diverging=True)
    assert confirmation("CU", "down", links, states, names)["confirmed_by"] == []


# --- store and prune -----------------------------------------------------------------------------------

class FakeTable:
    def __init__(self, db: "FakeClient", name: str):
        self.db, self.name, self.op, self.filters, self.payload = db, name, "select", [], None

    def select(self, *_):
        return self

    def gte(self, column, value):
        self.filters.append(("gte", column, value))
        return self

    def lt(self, column, value):
        self.filters.append(("lt", column, value))
        return self

    def order(self, *_ , **__):
        return self

    def limit(self, *_):
        return self

    def range(self, start, end):
        self.window = (start, end)
        return self

    def eq(self, *_):
        return self

    def upsert(self, payload, on_conflict):
        self.op, self.payload, self.conflict = "upsert", payload, on_conflict
        return self

    def delete(self):
        self.op = "delete"
        return self

    def execute(self):
        self.db.calls.append((self.name, self.op, self.payload, getattr(self, "conflict", None), list(self.filters)))
        if self.op == "select" and self.name == "stock_tickers":
            return type("R", (), {"data": [{"symbol": "M1"}, {"symbol": "M2"}]})()
        if self.op == "select" and self.name == job.DAYS_TABLE:
            start, end = getattr(self, "window", (0, 999))
            return type("R", (), {"data": self.db.stored[start : end + 1]})()
        return type("R", (), {"data": []})()


class FakeClient:
    def __init__(self, stored=None):
        self.calls, self.stored = [], stored or []

    def table(self, name):
        return FakeTable(self, name)


def everything_fresh(registry, members, contract, now, settle, recent=()):
    last = date(2026, 12, 11)
    raw = {symbol: walk(i, last) for i, symbol in enumerate(sorted(set(yahoo_symbols(registry)) | set(members)))}
    raw |= {symbol: walk(i, last)[-62:] for i, symbol in enumerate(sorted(set(recent) - set(raw)))}  # three months
    for chart in registry["charts"]:
        if chart["source"] in PUBLISHED:
            raw[f"{chart['source']}:{chart['series']}"] = [(d, 3 + v / 100) for d, v in walk(len(raw), last)]
    return raw, {}


def test_a_run_stores_new_rows_keeps_the_read_and_prunes_its_own_tables():
    client = FakeClient()
    result = job.run(client, FRIDAY_RUN, fetch=everything_fresh)
    assert result["current"] == 200 and result["enough_for_a_read"] is True
    assert result["rows_written"] == 244  # the 200 charts and the 44 funds no chart covers

    upserts = [c for c in client.calls if c[1] == "upsert"]
    assert {(name, conflict) for name, _, _, conflict, _ in upserts} == {
        (job.DAYS_TABLE, "chart_id,as_of"), (job.SUMMARIES_TABLE, "as_of"),
    }
    summary_row = next(payload for name, _, payload, _, _ in upserts if name == job.SUMMARIES_TABLE)
    assert set(summary_row) == {"as_of", "summary", "charts", "current"}  # never the read's own columns

    deletes = {name: filters for name, op, _, _, filters in client.calls if op == "delete"}
    assert deletes == {
        job.DAYS_TABLE: [("lt", "as_of", "2026-11-06")],  # 35 days before 11 December
        job.SUMMARIES_TABLE: [("lt", "as_of", "2025-11-06")],  # 400 days before
    }


def test_a_second_run_on_the_same_bars_writes_only_the_summary():
    first = FakeClient()
    job.run(first, FRIDAY_RUN, fetch=everything_fresh)
    written = [row for name, op, payload, _, _ in first.calls if name == job.DAYS_TABLE and op == "upsert" for row in payload]
    stored = sorted(({"chart_id": r["chart_id"], "as_of": r["as_of"], "close": r["close"]} for r in written), key=lambda r: r["as_of"])
    second = FakeClient(stored=stored)
    result = job.run(second, FRIDAY_RUN, fetch=everything_fresh)
    assert result["rows_written"] == 0
    assert result["settle"] == {"checked": 244, "differs": 0, "charts": []}  # every stored close is what it was
    assert result["exchanges_closed"] == []
    summary_row = next(payload for name, op, payload, *_ in second.calls if name == job.SUMMARIES_TABLE and op == "upsert")
    assert "settle" not in summary_row["summary"]  # the run's own check is not handed to the read
    assert [name for name, op, *_ in second.calls if op == "upsert"] == [job.SUMMARIES_TABLE]


def test_a_missing_table_means_the_migration_is_not_applied_yet():
    class Missing(Exception):
        code = "PGRST205"

    class Client:
        def table(self, _):
            raise Missing()

    assert job.table_missing(Client(), job.DAYS_TABLE) is True


# --- a market that did not trade, the settle check, and who the job says it is --------------------------

MONDAY_RUN = datetime(2026, 12, 28, 21, 10, tzinfo=timezone.utc)  # Boxing Day's holiday in Australia, 8:10am Tuesday in Sydney


def two_market_registry() -> dict:
    registry = small_registry()
    registry["charts"] += [
        {"id": "A1", "class": "shares", "name": "Aussie one", "source": "yahoo", "series": "DDD", "pair": None, "unit": "percent", "kind": "index", "exchange": "AU"},
        {"id": "A2", "class": "shares", "name": "Aussie two", "source": "yahoo", "series": "EEE", "pair": None, "unit": "percent", "kind": "index", "exchange": "AU"},
    ]
    return registry


def two_market_raw(us_last: date, au_last: date, a2_last: date | None = None) -> dict:
    raw = small_raw(us_last)
    raw["DDD"] = walk(20, au_last)
    raw["EEE"] = walk(21, a2_last or au_last)
    return raw


def test_a_two_day_close_is_a_closed_market_not_a_stale_feed():
    # Every ASX chart's newest bar is Thursday 24 December: the 25th and the 28th were holidays.
    raw = two_market_raw(date(2026, 12, 28), date(2026, 12, 24))
    _, summary = compile_day(two_market_registry(), raw, ["M1", "M2", "M3"], CONTRACT, MONDAY_RUN, 5, {})
    assert summary["not_current"] == [] and summary["current"] == 9
    assert summary["exchanges_closed"] == [{"exchange": "AU", "status": "closed", "last_session": "2026-12-24", "expected": "2026-12-28"}]


def test_a_chart_on_an_exchange_that_did_trade_is_still_behind():
    raw = two_market_raw(date(2026, 12, 28), date(2026, 12, 24), a2_last=date(2026, 12, 22))
    _, summary = compile_day(two_market_registry(), raw, ["M1", "M2", "M3"], CONTRACT, MONDAY_RUN, 5, {})
    assert summary["not_current"] == [{"chart": "Aussie two", "why": "behind"}]  # its market traded the 24th; it did not
    assert summary["exchanges_closed"][0]["status"] == "closed"


def test_an_exchange_still_empty_three_weekdays_back_is_named_closed_or_stopped():
    raw = two_market_raw(date(2026, 12, 28), date(2026, 12, 18))  # a feed that stopped a week and a half ago
    _, summary = compile_day(two_market_registry(), raw, ["M1", "M2", "M3"], CONTRACT, MONDAY_RUN, 5, {})
    assert {item["why"] for item in summary["not_current"]} == {"exchange_closed_or_feed_stopped"}
    assert {item["chart"] for item in summary["not_current"]} == {"Aussie one", "Aussie two"}
    assert summary["exchanges_closed"] == [{"exchange": "AU", "status": "capped", "last_session": "2026-12-18", "expected": "2026-12-28"}]


def allowed_words() -> dict[str, set[str]]:
    """Each column of indicator_days the database holds to a list of words, read from the migration that made it."""
    sql = (Path(__file__).resolve().parents[1] / "supabase/migrations/120_indicator_layer.sql").read_text()
    table = sql.split("create table if not exists public.indicator_days (", 1)[1].split("\n);", 1)[0]
    found = re.findall(r"^\s*(\w+) text(?: not null)? check \(\1 in \(([^)]*)\)\)", table, re.MULTILINE)
    return {column: set(re.findall(r"'([^']*)'", words)) for column, words in found}


def refused_by_the_table(rows: list[dict]) -> list[tuple[str, str, str]]:
    return [(row["chart_id"], column, row[column]) for row in rows for column, words in allowed_words().items()
            if row[column] is not None and row[column] not in words]


def a_day_without(*sources: str, old: tuple[str, ...] = (), lost: int = 0):
    """Every chart fresh, except: nothing from these sources, a month-old series for these charts, and this
    many Yahoo charts that no other chart is worked out from not read."""
    def fetch(registry, members, contract, now, settle, recent=()):
        raw, failed = everything_fresh(registry, members, contract, now, settle, recent)
        used: set[str] = set()
        for chart in registry["charts"]:
            key = f"{chart['source']}:{chart['series']}"
            if chart["source"] in sources:
                del raw[key]
            elif chart["id"] in old:
                raw[key] = walk(3, date(2026, 11, 11))
            if chart["source"] == "ratio":
                used |= set(chart["series"].split("/"))
            if isinstance(chart.get("members"), list):
                used |= set(chart["members"])
        spare = [c["series"] for c in registry["charts"] if c["source"] == "yahoo" and not {c["series"], c["id"]} & used]
        assert lost <= len(spare)
        for symbol in spare[:lost]:
            del raw[symbol]
        return raw, failed
    return fetch


ECB = ("ecb_fx", "ecb_yc")


def test_one_publisher_down_is_set_aside_and_named_and_the_rest_must_still_be_nine_in_ten():
    result = job.run(FakeClient(), FRIDAY_RUN, fetch=a_day_without(*ECB, old=("AU15", "AU16")))
    assert result["current"] == 178 and result["needed"] == 162 and result["enough_for_a_read"] is True
    # 15 currencies, 3 yields, and the 2 charts worked out from those yields.
    assert result["sources_down"] == [{"source": "European Central Bank", "charts": 20, "set_aside": True}]

    # The rule is not lowered: of the other 180, 18 not current is the most a read allows.
    assert job.run(FakeClient(), FRIDAY_RUN, fetch=a_day_without(*ECB, lost=18))["enough_for_a_read"] is True
    short = job.run(FakeClient(), FRIDAY_RUN, fetch=a_day_without(*ECB, lost=19))
    assert short["current"] == 161 and short["enough_for_a_read"] is False


def test_only_one_publisher_is_set_aside_and_every_other_missing_one_counts():
    result = job.run(FakeClient(), FRIDAY_RUN, fetch=a_day_without(*ECB, "norges", "treasury", "treasury_real"))
    assert [(item["source"], item["set_aside"]) for item in result["sources_down"]] == [
        ("European Central Bank", True), ("US Treasury", False), ("Norges Bank", False)]
    assert result["needed"] == 162


def test_a_source_that_answered_with_old_figures_or_in_part_is_not_down_and_neither_is_yahoo():
    late = job.run(FakeClient(), FRIDAY_RUN, fetch=a_day_without(old=("AU15", "AU16")))
    part = job.run(FakeClient(), FRIDAY_RUN, fetch=a_day_without("ecb_yc"))
    yahoo = job.run(FakeClient(), FRIDAY_RUN, fetch=a_day_without(lost=21))
    for result in (late, part, yahoo):
        assert result["sources_down"] == [] and result["needed"] == 180
    assert yahoo["current"] == 179 and yahoo["enough_for_a_read"] is False


class KeptSummaries(FakeClient):
    """A database holding these days' summaries, answering the filters, order and limit it is asked for."""

    def __init__(self, days: dict[str, list[str] | None]):
        super().__init__()
        self.days = [{"as_of": day, "summary": {} if down is None else {"sources_down": [{"source": s} for s in down]}}
                     for day, down in days.items()]

    def table(self, name):
        table = FakeTable(self, name)
        if name != job.SUMMARIES_TABLE:
            return table
        asked = {"desc": False, "limit": None}
        run_it = table.execute

        def order(_, desc=False):
            asked["desc"] = desc
            return table

        def limit(count):
            asked["limit"] = count
            return table

        def execute():
            answer = run_it()
            if table.op == "select":
                keep = {"lt": lambda a, b: a < b, "gte": lambda a, b: a >= b}
                rows = [row for row in self.days if all(keep[op](row[column], value) for op, column, value in table.filters)]
                answer.data = sorted(rows, key=lambda row: row["as_of"], reverse=asked["desc"])[: asked["limit"]]
            return answer

        table.order, table.limit, table.execute = order, limit, execute
        return table


BANK, NORGES = "European Central Bank", "Norges Bank"


@pytest.mark.parametrize("days, stuck", [
    ({"2026-12-09": [BANK], "2026-12-10": [BANK]}, [BANK]),
    ({"2026-12-10": [BANK]}, []),  # the second day in a row
    ({"2026-12-08": [BANK], "2026-12-09": [BANK], "2026-12-10": []}, []),  # it came back yesterday
    ({"2026-12-09": [NORGES], "2026-12-10": [BANK]}, []),  # not the same one each day
    ({"2026-12-10": [BANK], "2026-12-11": [BANK]}, []),  # the day being run again is not another day
    ({"2026-11-05": [BANK], "2026-11-06": [BANK]}, []),  # weeks ago is not in a row
    ({"2026-12-09": None, "2026-12-10": None}, []),  # summaries from before this was recorded
])
def test_a_publisher_missing_a_third_day_in_a_row_is_named(days, stuck):
    result = job.run(KeptSummaries(days), FRIDAY_RUN, fetch=a_day_without(*ECB))
    assert result["as_of"] == "2026-12-11" and result["sources_stuck"] == stuck
    assert result["enough_for_a_read"] is True  # the day itself is still good


def test_a_day_with_every_publisher_read_names_none_whatever_came_before():
    result = job.run(KeptSummaries({"2026-12-09": [BANK], "2026-12-10": [BANK]}), FRIDAY_RUN, fetch=everything_fresh)
    assert result["sources_stuck"] == []


@pytest.mark.parametrize("days, status", [({"2026-12-10": [BANK]}, "success"), ({"2026-12-09": [BANK], "2026-12-10": [BANK]}, "failed")])
def test_the_third_day_fails_the_run_so_it_pages_and_the_day_is_still_stored(monkeypatch, capsys, days, status):
    client, finished = KeptSummaries(days), []

    class Repo:
        enabled = True

        def __init__(self, _):
            self.client = client

        def create_run(self, *_):
            return "run-1"

        def finish_run(self, _, **told):
            finished.append(told["status"])

    real_run = job.run
    monkeypatch.setattr(job, "SupabaseRepository", Repo)
    monkeypatch.setattr(job, "load_settings", lambda: None)
    monkeypatch.setattr(job, "run", lambda c, _, then: {**real_run(c, FRIDAY_RUN, fetch=a_day_without(*ECB)), "connections": 0})
    if status == "failed":
        with pytest.raises(SystemExit) as stopped:
            job.main()
        assert stopped.value.code == 1
        assert "::error::nothing could be read from European Central Bank for 3 days in a row" in capsys.readouterr().out
    else:
        job.main()
        assert "::error::" not in capsys.readouterr().out
    assert finished == [status]
    assert {name for name, op, *_ in client.calls if op == "upsert"} == {job.DAYS_TABLE, job.SUMMARIES_TABLE}


def test_the_newest_stored_session_is_right_when_a_page_ends_inside_a_day():
    charts = [f"C{n:03}" for n in range(600)]
    rows = [{"chart_id": chart, "as_of": day, "close": 1.0} for day in ("2026-12-10", "2026-12-11") for chart in charts]

    class Paged(FakeTable):
        """Rows the order asked for does not settle come back in a different order on every read, as Postgres may."""

        def order(self, column, **_):
            self.by = [*getattr(self, "by", []), column]
            return self

        def execute(self):
            self.db.reads += 1
            shuffled = random.Random(self.db.reads).sample(rows, len(rows))
            start, end = self.window
            return type("R", (), {"data": sorted(shuffled, key=lambda row: [row[c] for c in self.by])[start : end + 1]})()

    class Client(FakeClient):
        reads = 0

        def table(self, name):
            return Paged(self, name)

    client = Client()
    assert job.last_stored(client, date(2026, 12, 12)) == {chart: "2026-12-11" for chart in charts}
    assert client.reads >= 2


def lunar_new_year(registry, members, contract, now, settle, recent=()):
    """Every chart fresh but Shanghai's and Hong Kong's, which last traded eight weekdays ago."""
    raw, failed = everything_fresh(registry, members, contract, now, settle, recent)
    for chart in registry["charts"]:
        if chart["exchange"] in ("CN", "HK"):
            raw[chart["series"]] = walk(5, date(2026, 12, 1))
    return raw, failed


def test_a_long_holiday_writes_only_rows_the_table_takes_and_the_summary_says_why():
    assert allowed_words()["stale"] and {"unit", "trend_d", "vs200", "extreme", "turning"} <= set(allowed_words())
    shut = {c["id"]: c["name"] for c in load_registry()["charts"] if c["exchange"] in ("CN", "HK")}
    client = FakeClient()
    result = job.run(client, FRIDAY_RUN, fetch=lunar_new_year)

    rows = [row for name, op, payload, *_ in client.calls if name == job.DAYS_TABLE and op == "upsert" for row in payload]
    assert shut and set(shut) <= {row["chart_id"] for row in rows}
    assert refused_by_the_table(rows) == []
    assert {row["stale"] for row in rows if row["chart_id"] in shut} == {"behind"}
    assert result["not_current"] == [{"chart": name, "why": "exchange_closed_or_feed_stopped"} for name in shut.values()]


class RowRefused(Exception):
    code = "23514"  # Postgres: a row breaks a check


class CheckedTable(FakeTable):
    """The days table with the migration's own checks: one bad row refuses the whole write, as Postgres does."""

    def execute(self):
        if self.op == "upsert" and self.name == job.DAYS_TABLE and refused_by_the_table(self.payload):
            raise RowRefused()
        return super().execute()


class CheckedClient(FakeClient):
    def table(self, name):
        return CheckedTable(self, name)


def test_one_refused_row_costs_its_own_chart_and_no_other():
    rows, summary = compile_day(small_registry(), small_raw(), ["M1", "M2", "M3"], CONTRACT, FRIDAY_RUN, 5, {})
    next(row for row in rows if row["chart_id"] == "B2")["stale"] = "a word the table does not know"
    client = CheckedClient()
    assert job.store(client, rows, summary) == ["B2"]
    stored = [row["chart_id"] for name, op, payload, *_ in client.calls if name == job.DAYS_TABLE and op == "upsert" for row in payload]
    assert sorted(stored) == sorted(row["chart_id"] for row in rows if row["chart_id"] != "B2")  # each once
    assert [name for name, op, *_ in client.calls if op == "upsert"][-1] == job.SUMMARIES_TABLE


def test_a_failure_that_is_not_a_refused_row_is_raised_at_once():
    tries = []

    class Down(FakeTable):
        def execute(self):
            tries.append(self.name)
            raise ConnectionError("no route")

    class Client(FakeClient):
        def table(self, name):
            return Down(self, name)

    with pytest.raises(ConnectionError):
        job.store(Client(), [{"chart_id": "S1"}, {"chart_id": "S2"}], {})
    assert tries == [job.DAYS_TABLE]


def test_a_normal_day_closes_no_exchange():
    _, summary = compile_day(two_market_registry(), two_market_raw(date(2026, 12, 11), date(2026, 12, 11)),
                             ["M1", "M2", "M3"], CONTRACT, FRIDAY_RUN, 5, {})
    assert summary["exchanges_closed"] == []


def test_the_settle_check_counts_stored_closes_that_moved():
    registry, members = small_registry(), ["M1", "M2", "M3"]
    raw = small_raw()
    rows, _ = compile_day(registry, raw, members, CONTRACT, FRIDAY_RUN, 5, {})
    stored = {row["chart_id"]: (row["as_of"], row["close"]) for row in rows}
    _, same = compile_day(registry, raw, members, CONTRACT, FRIDAY_RUN, 5, {k: v[0] for k, v in stored.items()}, stored)
    assert same["settle"] == {"checked": 8, "differs": 0, "charts": []}  # 7 charts and the one fund no chart covers

    raw["AAA"] = raw["AAA"][:-1] + [(raw["AAA"][-1][0], raw["AAA"][-1][1] * 1.01)]  # a provider corrects Share one's close
    _, moved = compile_day(registry, raw, members, CONTRACT, FRIDAY_RUN, 5, {k: v[0] for k, v in stored.items()}, stored)
    assert moved["settle"]["differs"] >= 1 and "Share one" in moved["settle"]["charts"]
    assert moved["settle"]["checked"] == 8


def test_the_settle_check_skips_a_chart_the_store_has_never_seen():
    _, summary = compile_day(small_registry(), small_raw(), ["M1", "M2", "M3"], CONTRACT, FRIDAY_RUN, 5, {}, {})
    assert summary["settle"] == {"checked": 0, "differs": 0, "charts": []}


def test_yahoo_is_asked_as_a_browser_and_the_treasury_and_rba_as_what_we_are(monkeypatch):
    seen: list[tuple[str, str]] = []

    class Answer:
        content = b"Date\n"

        def raise_for_status(self):
            return None

        def json(self):
            return {"chart": {"result": [{}]}}

    monkeypatch.setattr(sources.requests, "get", lambda url, headers, timeout: (seen.append((url, headers["User-Agent"])), Answer())[1])
    sources.yahoo_chart("AAPL")
    sources.fetch_all({"charts": [{"id": "B1", "source": "treasury", "series": "10 Yr", "exchange": "US"}], "etfs": []},
                      [], CONTRACT, FRIDAY_RUN, 5, chart=lambda s: {}, pause=lambda _: None)
    agents = {"yahoo" if "yahoo" in url else "treasury": agent for url, agent in seen}
    assert agents["yahoo"] == "Mozilla/5.0"
    assert agents["treasury"].startswith("Lyra-indicators/") and "Mozilla" not in agents["treasury"]
