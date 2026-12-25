"""A contract is kept only for a surely matched company under US$2 billion, and always with the day it was signed."""
from __future__ import annotations

import re
from datetime import date, datetime, timezone
from pathlib import Path

from workers.emerging_winner import fresh_events
from workers.finnhub_http import FinnhubError
from workers.small_contracts import main as sc

NOW = datetime(2026, 12, 26, 22, 30, tzinfo=timezone.utc)
# Company names as the SEC writes them, and winners as USAspending does, read by hand on 26 Dec 2026.
COMPANIES = {
    symbol: {"cik": number, "title": title}
    for number, (symbol, title) in enumerate({
        "KELYA": "KELLY SERVICES INC", "SENEA": "Seneca Foods Corp", "MLKN": "MILLERKNOLL, INC.", "NVCR": "NovoCure Ltd",
        "OMCL": "OMNICELL, INC.", "ISSC": "INNOVATIVE SOLUTIONS & SUPPORT INC", "SSYS": "STRATASYS LTD.",
        "OPXS": "Optex Systems Holdings Inc", "HDSN": "HUDSON TECHNOLOGIES INC /NY", "HY": "HYSTER-YALE, INC.",
        "POWL": "POWELL INDUSTRIES INC", "ACN": "Accenture plc", "GD": "GENERAL DYNAMICS CORP", "CUB": "Lionheart Holdings",
        "IMMR": "IMMERSION CORP", "BLBD": "Blue Bird Corp", "NEO": "NEOGENOMICS INC", "WYY": "WIDEPOINT CORP",
        "BKH": "BLACK HILLS CORP /SD/", "SO": "SOUTHERN CO", "PGR": "PROGRESSIVE CORP/OH/", "RS": "RELIANCE, INC.",
        "RAND": "RAND CAPITAL CORP", "TDW": "TIDEWATER INC", "FCPT": "Four Corners Property Trust, Inc.",
    }.items(), 1)
}
RIGHT = {
    "KELLY SERVICES, INC.": "KELYA", "SENECA FOODS CORP": "SENEA", "MILLERKNOLL INC": "MLKN", "NOVOCURE INC": "NVCR",
    "OMNICELL, INC.": "OMCL", "INNOVATIVE SOLUTIONS & SUPPORT INC": "ISSC", "STRATASYS, INC": "SSYS",
    "OPTEX SYSTEMS, INC": "OPXS", "HUDSON TECHNOLOGIES COMPANY": "HDSN", "HYSTER-YALE GROUP, INC.": "HY",
}
NEAR = [
    "VISTA INNOVATIVE SOLUTIONS, LLC", "LIONHEART ALLIANCE, LLC", "LIONHEART LLC", "IMMERSION CONSULTING LLC", "BLACK HILLS AMMUNITION INC",
    "SOUTHERN AIRE CONTRACTING, INC.", "PROGRESSIVE CONSTRUCTION SERVICES LLC", "RELIANCE CONSTRUCTION MANAGEMENT COMPANY",
    "THE RAND CORPORATION", "FOUR LLC", "PROGRESSIVE, INC.", "SOUTHERN LLC", "TIDEWATER, INC.",
    # Probably the company's own, but not under its name, so not sure enough.
    "ACCENTURE FEDERAL SERVICES LLC", "GENERAL DYNAMICS INFORMATION TECHNOLOGY, INC.", "BLUE BIRD BODY COMPANY",
    "NEOGENOMICS LABORATORIES, INC.", "WIDEPOINT INTEGRATED SOLUTIONS CORP", "",
]


def contract(recipient, signed="2026-12-22", amount=75_100.0, record="CONT_AWD_1", **more):
    return {"Recipient Name": recipient, "Recipient UEI": "U1", "Awarding Agency": "NASA", "Award Amount": amount,
            "Base Obligation Date": signed, "Description": "TESTING", "generated_internal_id": record, **more}


class Client:
    def __init__(self, sizes=()):
        self.sizes, self.saved = list(sizes), []

    def table(self, name):
        self.name = name
        return self

    def upsert(self, rows, on_conflict):
        assert (self.name, on_conflict) == ("gov_awards", "id")
        self.saved += rows
        return self

    def __getattr__(self, _word):
        return lambda *_a, **_k: self

    def execute(self):
        return type("Answer", (), {"data": self.sizes})()


def profile(value, currency="USD"):
    return lambda _path, params, _key: {"ticker": params["symbol"], "currency": currency, "marketCapitalization": value}


def run(this_week=(), late_week=(), get=profile(900.0), client=None):
    client = client or Client()

    def page(_start, end, _number):
        rows = this_week if end == NOW.date() else late_week
        if isinstance(rows, Exception):
            raise rows
        return {"results": list(rows), "page_metadata": {"hasNext": False}}

    return client.saved, sc.run(client, COMPANIES, "key", now=NOW, page=page, get=get, sleep=lambda _s: None)


def test_every_match_read_by_hand_is_found_and_no_near_miss_is():
    winners = fresh_events.symbol_of_winner(COMPANIES)
    assert {name: sc.company_of(contract(name), winners, COMPANIES) for name in RIGHT} == RIGHT
    assert [name for name in NEAR if sc.company_of(contract(name), winners, COMPANIES)] == []


def test_another_business_with_a_companys_exact_name_is_left_out():
    winners = fresh_events.symbol_of_winner(COMPANIES)
    (laundry,) = sc.NAMESAKE_UEIS
    assert sc.company_of(contract("POWELL INDUSTRIES INC", **{"Recipient UEI": laundry}), winners, COMPANIES) is None
    assert sc.company_of(contract("POWELL INDUSTRIES INC"), winners, COMPANIES) == "POWL"
    app = (Path(__file__).resolve().parents[1] / "src/lib/ingestion/usaspending.ts").read_text(encoding="utf-8")
    assert set(re.findall(r"'(\w+)'", re.search(r"NAMESAKE_UEIS = new Set\(\[(.*?)\]\)", app, re.S).group(1))) == set(sc.NAMESAKE_UEIS)


def test_a_late_defence_contract_keeps_its_own_day():
    assert sc.weeks(date(2026, 12, 26)) == [(date(2026, 12, 19), date(2026, 12, 26)), (date(2026, 9, 20), date(2026, 9, 27))]
    saved, counts = run([contract("OMNICELL, INC.")], [contract("KELLY SERVICES, INC.", "2026-09-24", 31_626_800.0, "CONT_AWD_2")])
    assert [(r["tickers"], r["award_date"], r["amount_text"], r["kind"]) for r in saved] == [
        (["OMCL"], "2026-12-22", "$75K", "small_contract"), (["KELYA"], "2026-09-24", "$32M", "small_contract"),
    ]
    assert saved[0]["source_url"] == "https://www.usaspending.gov/award/CONT_AWD_1"
    assert counts["kept"] == 2
    # A signing day outside the week read, or none, is not kept: the row could not say when it was signed.
    assert run([contract("OMNICELL, INC.", "2019-01-01"), contract("OMNICELL, INC.", None)])[0] == []


def test_only_a_known_size_under_two_billion_dollars_is_kept():
    won = [contract("OMNICELL, INC.")]
    assert len(run(won, get=profile(1_999.0))[0]) == 1
    for get in (profile(2_000.0), profile(None), profile(0), profile(900.0, "EUR"), lambda *_a: {}, lambda *_a: {"ticker": "OTHER", "currency": "USD", "marketCapitalization": 5}):
        assert run(won, get=get)[0] == []


def test_the_weekly_lists_size_is_used_before_asking_again():
    def never(*_a):
        raise AssertionError("asked")

    client = Client([{"symbol": "OMCL", "currency": "USD", "market_cap_m": "1479.0"}])
    assert len(run([contract("OMNICELL, INC.")], get=never, client=client)[0]) == 1


def test_a_source_that_does_not_answer_is_counted_and_costs_only_its_part():
    def refuse(*_a):
        raise FinnhubError("no")

    saved, counts = run([contract("OMNICELL, INC.")], TimeoutError("slow"))
    assert (len(saved), counts["weeks_failed"]) == (1, 1)
    saved, counts = run([contract("OMNICELL, INC.")], get=refuse)
    assert (saved, counts["sizes_failed"], counts["no_size"]) == ([], 1, 1)


def test_reads_no_further_than_the_largest_five_hundred():
    asked = []

    def page(_start, _end, number):
        asked.append(number)
        return {"results": [contract("X")] * 100, "page_metadata": {"hasNext": True}}

    assert len(sc.largest(date(2026, 12, 19), date(2026, 12, 26), page, lambda _s: None)) == sc.MOST_READ == 500
    assert asked == [1, 2, 3, 4, 5]


def test_a_failed_page_is_asked_twice():
    calls = []

    def post(*_a, **_k):
        calls.append(1)
        if len(calls) == 1:
            raise TimeoutError
        return type("Answer", (), {"raise_for_status": lambda _s: None, "json": lambda _s: {"results": []}})()

    assert sc.fetch_page(date(2026, 12, 19), date(2026, 12, 26), 1, post, lambda _s: None) == {"results": []}
    assert len(calls) == 2
