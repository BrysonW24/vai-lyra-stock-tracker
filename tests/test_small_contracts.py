"""A contract is kept only for a surely matched company under US$2 billion, and always with the day it was signed."""
from __future__ import annotations

import re
from datetime import date, datetime, timezone
from pathlib import Path

from workers import finnhub_http
from workers.emerging_winner import fresh_events
from workers.finnhub_http import FinnhubError, FinnhubKeyRefused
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
    """The two tables: `saved` is what was kept as contracts, `sizes` the weekly company list."""

    def __init__(self, sizes=()):
        self.sizes, self.saved = {row["symbol"]: row for row in sizes}, []

    def table(self, name):
        self.name = name
        return self

    def upsert(self, rows, on_conflict):
        if self.name == "reference_stocks":
            assert on_conflict == "symbol"
            self.sizes.update({row["symbol"]: row for row in rows})
        else:
            assert (self.name, on_conflict) == ("gov_awards", "id")
            self.saved += rows
        return self

    def __getattr__(self, _word):
        return lambda *_a, **_k: self

    def execute(self):
        return type("Answer", (), {"data": list(self.sizes.values())})()


def profile(value, currency="USD", country="US"):
    return lambda _path, params, _key: {"ticker": params["symbol"], "currency": currency, "country": country, "marketCapitalization": value}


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
    for get in (profile(2_000.0), profile(None), profile(0), profile(900.0, "EUR"), profile(900.0, None), lambda *_a: {}, lambda *_a: {"ticker": "OTHER", "currency": "USD", "country": "US", "marketCapitalization": 5}):
        assert run(won, get=get)[0] == []


def test_a_foreign_companys_size_is_not_trusted_even_when_finnhub_says_us_dollars():
    won = [contract("OMNICELL, INC.")]
    for country in ("ID", "DK", None):
        assert run(won, get=profile(900.0, country=country))[0] == []
        stored = Client([{"symbol": "OMCL", "currency": "USD", "country": country, "market_cap_m": 900.0}])
        assert run(won, client=stored)[0] == []


def test_forty_sizes_go_out_at_no_more_than_28_in_any_minute():
    now, sent = [1_000.0], []

    def sleep(seconds):
        now[0] += seconds

    def http_get(_url, params, timeout):
        sent.append(now[0])
        now[0] += 0.2
        body = profile(900.0)("", params, "")
        return type("Response", (), {"status_code": 200, "json": lambda _self: body})()

    def get(path, params, key):
        return finnhub_http.finnhub_get(path, params, key, sleep=sleep, clock=lambda: now[0], http_get=http_get)

    finnhub_http.reset_throttle()
    symbols = [f"S{i}" for i in range(50)]
    _sizes, counts = sc.sizes_of(Client(), {symbol: {"title": symbol} for symbol in symbols}, symbols, "key", NOW, get, sleep)
    finnhub_http.reset_throttle()
    assert (len(sent), counts["sizes_waiting"]) == (40, 10)
    assert max(sum(start <= at < start + 60 for at in sent) for start in sent) <= 28


def test_a_size_is_asked_for_once_and_then_kept_in_the_weekly_list():
    client, asked = Client(), []

    def get(path, params, key):
        asked.append(params["symbol"])
        return profile(900.0)(path, params, key)

    for _night in range(2):
        run([contract("OMNICELL, INC.")], get=get, client=client)
    assert asked == ["OMCL"]
    assert client.sizes["OMCL"]["market_cap_m"] == 900.0
    assert client.sizes["OMCL"]["profiled_at"] == NOW.isoformat()


def test_a_company_with_no_size_is_left_out_counted_and_not_asked_again():
    client = Client([{"symbol": "OMCL", "currency": "USD", "country": "US", "market_cap_m": None}])

    def never(*_a):
        raise AssertionError("asked")

    saved, counts = run([contract("OMNICELL, INC.")], get=never, client=client)
    assert (saved, counts["no_size"], counts["sizes_asked"]) == ([], 1, 0)


def test_the_nightly_limit_holds_and_the_rest_get_their_turn(monkeypatch):
    monkeypatch.setattr(sc, "MOST_SIZES_ASKED", 1)
    client = Client()
    won = [contract("KELLY SERVICES, INC.", amount=900.0, record="A"), contract("OMNICELL, INC.", amount=100.0, record="B")]
    saved, counts = run(won, client=client)
    # The smallest contract's winner goes first, and the other waits. It is counted, never guessed.
    assert [row["tickers"] for row in saved] == [["OMCL"]]
    assert (counts["sizes_asked"], counts["sizes_waiting"], counts["no_size"]) == (1, 1, 1)
    client.saved = []
    run(won, client=client)
    assert {row["tickers"][0] for row in client.saved} == {"OMCL", "KELYA"}


def test_a_call_that_fails_is_counted_and_the_next_company_is_still_asked():
    def get(path, params, key):
        if params["symbol"] == "OMCL":
            raise FinnhubError("slow")
        return profile(900.0)(path, params, key)

    saved, counts = run([contract("OMNICELL, INC."), contract("KELLY SERVICES, INC.", record="B")], [contract("X", "2026-09-24")], get=get)
    assert [row["tickers"] for row in saved] == [["KELYA"]]
    assert (counts["sizes_asked"], counts["sizes_failed"], counts["no_size"]) == (2, 1, 1)
    assert not sc.went_wrong(counts)


def test_a_refused_key_stops_the_asking_and_keeps_what_was_known():
    def refuse(*_a):
        raise FinnhubKeyRefused("no")

    client = Client([{"symbol": "OMCL", "currency": "USD", "country": "US", "market_cap_m": "1479.0"}])
    saved, counts = run([contract("OMNICELL, INC."), contract("KELLY SERVICES, INC.", record="B"), contract("SENECA FOODS CORP", record="C")], get=refuse, client=client)
    assert [row["tickers"] for row in saved] == [["OMCL"]]
    assert (counts["sizes_asked"], counts["sizes_failed"]) == (1, 1)
    assert sc.went_wrong(counts)


def test_a_week_that_fails_costs_only_its_part_and_is_told():
    saved, counts = run([contract("OMNICELL, INC.")], TimeoutError("slow"))
    assert len(saved) == 1
    assert [(week["read"], week["whole"]) for week in counts["weeks"]] == [(1, True), (0, False)]
    assert sc.went_wrong(counts)


def pages(asked, fail_at=None):
    def page(_start, _end, number):
        asked.append(number)
        if number == fail_at:
            raise TimeoutError("slow")
        return {"results": [contract("X")] * 100, "page_metadata": {"hasNext": True}}

    return page


def test_reads_the_two_thousand_largest_a_page_at_a_time_with_a_pause():
    asked, slept = [], []
    rows, whole = sc.largest(date(2026, 12, 19), date(2026, 12, 26), pages(asked), slept.append)
    assert (len(rows), whole, sc.MOST_READ) == (2000, True, 2000)
    assert asked == list(range(1, 21))
    assert slept == [sc.PAUSE_SECONDS] * 19


def test_a_read_that_stops_early_keeps_what_it_has_and_says_it_is_part():
    rows, whole = sc.largest(date(2026, 12, 19), date(2026, 12, 26), pages([], fail_at=9), lambda _s: None)
    assert (len(rows), whole) == (800, False)
    ticks = iter(range(0, 10_000, 30))
    rows, whole = sc.largest(date(2026, 12, 19), date(2026, 12, 26), pages([]), lambda _s: None, lambda: next(ticks))
    assert (len(rows), whole) == (200, False)
    assert not sc.went_wrong({"weeks": [{"read": 800}], "sizes_failed": 0, "sizes_asked": 0})


def test_a_failed_page_is_asked_twice():
    calls = []

    def post(*_a, **_k):
        calls.append(1)
        if len(calls) == 1:
            raise TimeoutError
        return type("Answer", (), {"raise_for_status": lambda _s: None, "json": lambda _s: {"results": []}})()

    assert sc.fetch_page(date(2026, 12, 19), date(2026, 12, 26), 1, post, lambda _s: None) == {"results": []}
    assert len(calls) == 2
