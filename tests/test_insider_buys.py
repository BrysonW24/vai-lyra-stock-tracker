"""Insider purchases: only open-market buys are kept, a plan set in advance is marked, and two buyers make a reading."""
from datetime import date
from types import SimpleNamespace

import pytest

from workers.crossover.engine import Reading, Source, find_crossovers
from workers.crossover.main import insider_reading, load_readings
from workers.insider_buys import main as job
from workers.insider_buys.main import parse_purchase, purchases_for


def trade(code="P", side="A", shares="100", price="20.5", day="2026-12-10"):
    return f"""<nonDerivativeTransaction><transactionDate><value>{day}</value></transactionDate>
      <transactionCoding><transactionCode>{code}</transactionCode></transactionCoding>
      <transactionAmounts><transactionShares><value>{shares}</value></transactionShares>
      <transactionPricePerShare><value>{price}</value></transactionPricePerShare>
      <transactionAcquiredDisposedCode><value>{side}</value></transactionAcquiredDisposedCode></transactionAmounts></nonDerivativeTransaction>"""


def form(*trades, owner="0001234567", relation="<isDirector>1</isDirector>", plan=""):
    return f"""<?xml version="1.0"?><ownershipDocument>{plan}<reportingOwner><reportingOwnerId><rptOwnerCik>{owner}</rptOwnerCik></reportingOwnerId>
      <reportingOwnerRelationship>{relation}</reportingOwnerRelationship></reportingOwner><nonDerivativeTable>{''.join(trades)}</nonDerivativeTable></ownershipDocument>"""


def test_adds_a_filings_purchases_together_and_leaves_everything_else_out() -> None:
    text = form(trade(), trade(shares="50", price="22", day="2026-12-11"), trade(code="S", side="D", shares="900"), trade(code="A", price="0"), trade(code="M"))
    assert parse_purchase(text) == {"owner_cik": 1234567, "role": "director", "traded_on": "2026-12-11", "shares": 150.0, "value_usd": 3150, "planned": False}


@pytest.mark.parametrize("text", [form(trade(code="S", side="D")), form(trade(price="0")), form(), "not xml"])
def test_a_filing_with_no_purchase_gives_nothing(text) -> None:
    assert parse_purchase(text) is None


def test_marks_a_plan_set_in_advance_and_reads_the_role() -> None:
    found = parse_purchase(form(trade(), relation="<isDirector>true</isDirector><isOfficer>true</isOfficer>", plan="<aff10b5One>1</aff10b5One>"))
    assert found["planned"] is True and found["role"] == "officer"
    assert parse_purchase(form(trade(), relation="<isTenPercentOwner>1</isTenPercentOwner>"))["role"] == "large owner"


SUBMISSIONS = {"filings": {"recent": {
    "form": ["4", "4", "8-K", "4"],
    "filingDate": ["2026-12-12", "2026-12-11", "2026-12-11", "2026-11-01"],
    "accessionNumber": ["0001-26-000003", "0001-26-000002", "0001-26-000009", "0001-26-000001"],
    "primaryDocument": ["xslF345X05/a.xml", "b.xml", "c.htm", "d.xml"],
}}}


def test_reads_only_recent_form_4s_and_counts_a_failed_read() -> None:
    asked: list[str] = []

    def fetch(url: str) -> str | None:
        asked.append(url)
        return form(trade()) if url.endswith("/a.xml") else None

    rows, failed = purchases_for("ACME", 42, "2026-12-05", lambda _cik: SUBMISSIONS, fetch, lambda: None)
    assert [url.rsplit("/", 1)[1] for url in asked] == ["a.xml", "b.xml"]
    assert failed == 1
    assert [(row["symbol"], row["accession"], row["filed_on"]) for row in rows] == [("ACME", "0001-26-000003", "2026-12-12")]
    assert rows[0]["source_url"] == "https://www.sec.gov/Archives/edgar/data/42/000126000003/a.xml"


def test_a_company_whose_index_did_not_load_is_a_failure_not_a_quiet_week() -> None:
    assert purchases_for("ACME", 42, "2026-12-05", lambda _cik: None, lambda _url: None, lambda: None) == ([], 1)


def test_the_first_fill_is_bounded(monkeypatch) -> None:
    monkeypatch.delenv("INSIDER_BUYS_LOOKBACK_DAYS", raising=False)
    assert job.lookback_days() == 7
    monkeypatch.setenv("INSIDER_BUYS_LOOKBACK_DAYS", "365")
    assert job.lookback_days() == 365
    monkeypatch.setenv("INSIDER_BUYS_LOOKBACK_DAYS", "4000")
    with pytest.raises(SystemExit):
        job.lookback_days()


TODAY = date(2026, 12, 15)


def bought(owner, filed="2026-12-10", planned=False):
    return {"owner_cik": owner, "filed_on": filed, "planned": planned, "source_url": f"https://www.sec.gov/{owner}", "read_at": "2026-12-15T00:00:00Z"}


def test_two_different_buyers_are_unusual_one_buying_twice_is_not() -> None:
    assert insider_reading("ACME", [bought(1), bought(1, "2026-12-12")], TODAY) is None
    pair = insider_reading("ACME", [bought(1), bought(2)], TODAY)
    trio = insider_reading("ACME", [bought(1), bought(2), bought(3)], TODAY)
    assert pair.unusual and trio.z > pair.z
    assert pair.text == "2 insiders bought shares in the last 14 days"


def test_plans_and_old_purchases_do_not_make_a_cluster() -> None:
    assert insider_reading("ACME", [bought(1), bought(2, planned=True)], TODAY) is None
    assert insider_reading("ACME", [bought(1), bought(2, "2026-12-01")], TODAY) is None


def test_a_cluster_still_needs_a_second_kind_of_source() -> None:
    pair = insider_reading("ACME", [bought(1), bought(2)], TODAY)
    assert find_crossovers([pair], {}, "2026-12-15") == []
    news = Reading("ACME", "news", 2.5, "9 in the last 14 days", (Source("x", "https://example.org", ""),))
    assert [c.k for c in find_crossovers([pair, news], {}, "2026-12-15")] == [2]


class NoTable(Exception):
    """What PostgREST answers for a table the database does not have yet."""

    code = "PGRST205"


class Query:
    """A database without insider_buys: every other table is there and empty."""

    def __init__(self, table: str) -> None:
        self.table = table

    def __getattr__(self, _name):
        return lambda *_args, **_kwargs: self

    def execute(self):
        if self.table == "insider_buys":
            raise NoTable("Could not find the table 'public.insider_buys' in the schema cache")
        return SimpleNamespace(data=[], count=0)


CLIENT = SimpleNamespace(table=Query)


def test_before_the_table_exists_the_job_stops_cleanly_and_reads_nothing(monkeypatch, capsys) -> None:
    def never(*_args, **_kwargs):
        raise AssertionError("no run, company or filing may be read before the table exists")

    repo = SimpleNamespace(enabled=True, client=CLIENT, create_run=never, finish_run=never, load_active_tickers=never)
    monkeypatch.setattr(job, "load_settings", lambda: None)
    monkeypatch.setattr(job, "SupabaseRepository", lambda _settings: repo)
    monkeypatch.setattr(job, "cik_by_symbol", never)
    job.main()
    assert "migration 125 not applied" in capsys.readouterr().out


def test_any_other_database_error_is_not_mistaken_for_a_missing_table(monkeypatch) -> None:
    def refuse(_table):
        raise RuntimeError("connection reset")

    monkeypatch.setattr(job, "load_settings", lambda: None)
    monkeypatch.setattr(job, "SupabaseRepository", lambda _settings: SimpleNamespace(enabled=True, client=SimpleNamespace(table=refuse)))
    with pytest.raises(RuntimeError):
        job.main()


def test_before_the_table_exists_the_other_families_are_still_read() -> None:
    asked: list[str] = []
    client = SimpleNamespace(table=lambda name: asked.append(name) or Query(name))
    assert load_readings(client, TODAY, {}) == ([], {})
    assert {"gov_awards", "market_events", "scout_items", "stock_signals", "insider_buys"} <= set(asked)
