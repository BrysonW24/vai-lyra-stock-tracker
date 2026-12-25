"""Rising names reads a company first in the week something new about it was stored, and everyone else still gets a turn."""
from __future__ import annotations

import datetime

from workers.emerging_winner import fresh_events as fe
from workers.emerging_winner import universe_source as us

MONDAY = datetime.date(2026, 6, 1)
COMPANIES = {
    "SMLR": {"cik": 1, "title": "Small Rocket Works, Inc."},
    "SMLRW": {"cik": 1, "title": "Small Rocket Works, Inc."},
    "TWNA": {"cik": 2, "title": "Twin Harbor Corp"},
    "TWNB": {"cik": 3, "title": "Twin Harbor Inc"},
    "PINN": {"cik": 4, "title": "Pinnacle Group"},
}


class Table:
    def __init__(self, rows):
        self.rows = rows

    def select(self, _columns):
        return self

    def eq(self, column, value):
        return Table([r for r in self.rows if r.get(column) == value])

    def gte(self, column, value):
        return Table([r for r in self.rows if str(r[column]) >= value])

    def in_(self, column, values):
        return Table([r for r in self.rows if r[column] in values])

    def order(self, column, desc=False):
        return Table(sorted(self.rows, key=lambda r: str(r[column]), reverse=desc))

    def limit(self, count):
        return Table(self.rows[:count])

    def execute(self):
        return type("Answer", (), {"data": self.rows})()


class Store:
    """The stored tables; one that is not given cannot be read."""

    def __init__(self, **tables):
        self.tables = {"gov_awards": [], "insider_buys": [], "filing_summaries": [], "ticker_news_map": [], "emerging_winner_predictions": [], **tables}

    def table(self, name):
        if self.tables[name] is None:
            raise RuntimeError("no such table")
        return Table(self.tables[name])


def contract(recipient, day="2026-06-01", kind="new_contract", tickers=()):
    return {"recipient": recipient, "award_date": day, "kind": kind, "tickers": list(tickers)}


def fresh(**tables):
    return fe.fresh_names(Store(**tables), COMPANIES, today=MONDAY)


def test_a_new_contract_brings_its_winner_forward_even_when_lyra_does_not_follow_it():
    assert fresh(gov_awards=[contract("SMALL ROCKET WORKS INC")]) == ["SMLR"]
    assert fresh(gov_awards=[contract("ANYTHING", tickers=["PLTR"])]) == ["PLTR"]


def test_a_winner_that_could_be_another_company_is_left_out():
    unsure = ["TWIN HARBOR CORPORATION", "PINNACLE GROUP LLC", "SMALL ROCKET WORKS OF OHIO INC", ""]
    assert fresh(gov_awards=[contract(name) for name in unsure]) == []


def test_only_the_last_week_and_only_new_contracts_count():
    assert fresh(gov_awards=[contract("SMALL ROCKET WORKS INC", day="2026-05-25")]) == []
    assert fresh(gov_awards=[contract("SMALL ROCKET WORKS INC", kind="contract")]) == []


def test_contracts_then_insider_purchases_then_filings_then_news_each_name_once():
    assert fresh(
        ticker_news_map=[{"ticker": "NEWS", "published_at": "2026-06-01T05:00:00"}, {"ticker": "BUYR", "published_at": "2026-06-01T04:00:00"}],
        filing_summaries=[{"symbol": "FILE", "filed": "2026-05-29"}],
        insider_buys=[{"symbol": "OLDR", "filed_on": "2026-05-28"}, {"symbol": "BUYR", "filed_on": "2026-05-30"}],
        gov_awards=[contract("Small Rocket Works")],
    ) == ["SMLR", "BUYR", "OLDR", "FILE", "NEWS"]


def test_one_event_brings_a_company_forward_once():
    event = {"symbol": "BUYR", "filed_on": "2026-06-01"}
    read = {"symbol": "BUYR", "predicted_at": "2026-06-01T22:20:00"}
    store = Store(insider_buys=[event], emerging_winner_predictions=[read])
    for days in range(1, 15):
        assert fe.fresh_names(store, {}, today=MONDAY + datetime.timedelta(days=days)) == []


def test_a_source_that_cannot_be_read_costs_only_its_own_names():
    news = [{"ticker": "NEWS", "published_at": "2026-06-01T05:00:00"}]
    assert fresh(gov_awards=None, ticker_news_map=news) == ["NEWS"]
    assert fresh(ticker_news_map=news, emerging_winner_predictions=None) == []
    assert fe.fresh_names(None, COMPANIES, today=MONDAY) == []


def test_a_small_companys_contract_moves_nobody_forward_until_it_is_checked_by_hand():
    small = contract("SMALL ROCKET WORKS LLC", kind="small_contract", tickers=["SMLR"])
    assert fresh(gov_awards=[small]) == []
    large = {**small, "kind": "new_contract", "tickers": ["LRGE"]}
    assert fresh(gov_awards=[small, large]) == ["LRGE"]


POOLS = {"us": [f"U{i}" for i in range(700)], "au": [f"A{i}.AX" for i in range(160)]}


def test_names_with_something_new_go_first_and_the_night_stays_the_same_size():
    curated = us._emergence_first()
    wanted = [f"U{i}" for i in range(600, 640)]
    for first in ([], ["U650"], ["GONE", *wanted], wanted):
        names = us.load_candidate_symbols(limit=100, pools=POOLS, today=MONDAY, first=first)
        assert len(names) == len(set(names)) == 100
        expected = [name for name in first if name != "GONE"][: us.FIRST_PLACES]
        assert names[len(curated) : len(curated) + len(expected)] == expected


def test_the_queue_never_stalls_however_many_go_first():
    limit = 100
    turns = -(-860 // (limit - len(us._emergence_first()) - us.FIRST_PLACES)) + 1
    seen: set[str] = set()
    day, runs = MONDAY, 0
    while runs < turns:
        if day.weekday() < 5:
            # Some nights nobody goes first, some nights far more than there are places for.
            first = [f"U{(runs * 37 + i) % 700}" for i in range([0, 3, 50][runs % 3])]
            seen.update(us.load_candidate_symbols(limit=limit, pools=POOLS, today=day, first=first))
            runs += 1
        day += datetime.timedelta(days=1)
    assert set(POOLS["us"]) | set(POOLS["au"]) <= seen
