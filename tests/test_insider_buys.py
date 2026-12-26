"""Insider purchases: only open-market buys are kept, a plan set in advance is marked, and two buyers make a reading."""
from datetime import date, datetime, timedelta, timezone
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
NAMES = ["ACME", "BOLT", "CORK"]


def last_run(day: str, **payload):
    return {"started_at": f"{day}T22:19:01.064738+00:00", "payload": payload}


def test_an_ordinary_gap_owes_nothing_and_a_long_stop_owes_the_days_before_the_week() -> None:
    owed = lambda last: job.missed_after_a_stop(last, "2026-12-08", TODAY, NAMES)  # noqa: E731
    assert owed(None) is None
    assert owed(last_run("2026-12-11")) is None  # a Friday, then a Monday holiday
    assert owed(last_run("2026-11-20")) == {"since": "2026-11-13", "before": "2026-12-08", "left": NAMES}
    assert owed(last_run("2026-06-01"))["since"] == "2026-09-16"  # ninety days, and no further


def test_what_a_night_left_is_taken_up_the_next_night_until_it_is_too_old() -> None:
    left = {"since": "2026-11-13", "before": "2026-12-08", "left": ["CORK", "GONE"]}
    assert job.missed_after_a_stop(last_run("2026-12-14", missed=left), "2026-12-08", TODAY, NAMES) == {**left, "left": ["CORK"]}
    old = {"since": "2026-08-01", "before": "2026-09-01", "left": ["CORK"]}
    assert job.missed_after_a_stop(last_run("2026-12-14", missed=old), "2026-12-08", TODAY, NAMES) is None
    # Stopped again before it was done: every company is owed again, from the earlier start.
    again = job.missed_after_a_stop(last_run("2026-12-05", missed=left), "2026-12-08", TODAY, NAMES)
    assert again == {"since": "2026-11-13", "before": "2026-12-08", "left": NAMES}


class Store:
    """The two tables the job reads and writes, held in memory."""

    def __init__(self, runs=(), buys=()):
        self.rows = {"stock_scanner_runs": list(runs), "insider_buys": list(buys)}

    def table(self, name):
        held = self.rows[name]

        class Asked:
            def upsert(self, rows, on_conflict, ignore_duplicates=False):
                assert on_conflict == "accession"
                for row in rows:
                    saved = next((r for r in held if r["accession"] == row["accession"]), None)
                    if saved is None:
                        held.append(dict(row))
                    elif not ignore_duplicates:
                        saved.update(row)
                return self

            def __getattr__(self, _name):
                return lambda *_args, **_kwargs: self

            def execute(self):
                return SimpleNamespace(data=held)

        return Asked()


def filing(number: int, filed: str):
    return {"filings": {"recent": {"form": ["4"], "filingDate": [filed], "accessionNumber": [f"0001-26-{number:06}"], "primaryDocument": ["a.xml"]}}}


MISSED = {"since": "2026-11-13", "before": "2026-12-08", "left": NAMES}


def test_missed_purchases_are_added_a_saved_one_is_left_and_a_failed_company_stays_owed() -> None:
    saved = {"accession": "0001-26-000001", "symbol": "ACME", "shares": 7}
    store = Store(buys=[dict(saved)])
    filings = {1: filing(1, "2026-11-20"), 2: None, 3: filing(3, "2026-12-07")}
    owed, found = job.read_missed(store, MISSED, {"ACME": 1, "BOLT": 2, "CORK": 3}, filings.get, lambda _url: form(trade()), lambda: None)
    assert store.rows["insider_buys"][0] == saved
    assert [row["accession"] for row in store.rows["insider_buys"]] == ["0001-26-000001", "0001-26-000003"]
    assert (owed, found) == ({**MISSED, "left": ["BOLT"]}, 2)


def test_a_filing_outside_the_missed_days_is_not_read_again() -> None:
    def never(_url):
        raise AssertionError("not one of the missed days")

    for day in ("2026-11-12", "2026-12-08"):
        assert purchases_for("ACME", 1, "2026-11-13", lambda _cik: filing(1, day), never, lambda: None, "2026-12-08") == ([], 0)


def test_the_missed_read_stops_at_its_time_limit_and_when_sec_refuses() -> None:
    names = [f"N{number}" for number in range(6)]
    ciks = {name: number for number, name in enumerate(names)}
    missed = {**MISSED, "left": names}
    minutes = iter([0, 0, 100, 240, 240])
    owed, _ = job.read_missed(Store(), missed, ciks, lambda cik: filing(cik, "2026-11-20"), lambda _url: form(), lambda: None, lambda: next(minutes))
    assert owed["left"] == names[2:]
    asked: list[int] = []
    owed, _ = job.read_missed(Store(), missed, ciks, lambda cik: asked.append(cik), lambda _url: None, lambda: None, lambda: 0)
    assert asked == [0, 1, 2] and owed["left"] == names[3:] + names[:3]


def test_three_companies_that_always_fail_do_not_hold_up_the_others() -> None:
    names = [f"N{number}" for number in range(6)]
    ciks = {name: number for number, name in enumerate(names)}
    store = Store()
    submissions = lambda cik: None if cik < 3 else filing(cik, "2026-11-20")  # noqa: E731
    night = lambda missed: job.read_missed(store, missed, ciks, submissions, lambda _url: form(trade()), lambda: None, lambda: 0)[0]  # noqa: E731
    first = night({**MISSED, "left": names})
    assert store.rows["insider_buys"] == []
    second = night(first)
    assert [row["symbol"] for row in store.rows["insider_buys"]] == names[3:]
    assert second["left"] == names[:3]


def test_a_run_after_a_long_stop_reads_the_week_and_the_missed_days_and_keeps_what_is_owed(monkeypatch) -> None:
    today = datetime.now(timezone.utc).date()
    ago = lambda days: (today - timedelta(days=days)).isoformat()  # noqa: E731
    store = Store(runs=[last_run(ago(30))])
    done: list[dict] = []
    repo = SimpleNamespace(enabled=True, client=store, create_run=lambda *_args: "run", finish_run=lambda _id, **how: done.append(how),
                           load_active_tickers=lambda: [SimpleNamespace(symbol=name) for name in NAMES])
    both = {"filings": {"recent": {"form": ["4", "4", "4"], "filingDate": [ago(1), ago(20), ago(60)],
                                   "accessionNumber": ["0001-26-000011", "0001-26-000012", "0001-26-000013"], "primaryDocument": ["a.xml"] * 3}}}
    monkeypatch.delenv("INSIDER_BUYS_LOOKBACK_DAYS", raising=False)
    monkeypatch.setattr(job, "load_settings", lambda: None)
    monkeypatch.setattr(job, "SupabaseRepository", lambda _settings: repo)
    monkeypatch.setattr(job, "cik_by_symbol", lambda: {"ACME": 1, "BOLT": 2, "CORK": 3})
    monkeypatch.setattr(job, "SPACING_SECONDS", 0)
    monkeypatch.setattr(job, "fetch_submissions", lambda cik: {1: both, 2: filing(2, ago(2)), 3: None}[cik])
    monkeypatch.setattr(job, "fetch_text", lambda _url: form(trade()))
    job.main()
    assert sorted(row["filed_on"] for row in store.rows["insider_buys"]) == sorted([ago(1), ago(2), ago(20)])
    assert done == [{"status": "success", "payload": {"names": 3, "purchases": 2, "reads_failed": 1, "missed_purchases": 1,
                                                       "missed": {"since": ago(37), "before": ago(7), "left": ["CORK"]}}}]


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
