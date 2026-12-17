"""The nightly's data intake: no key is a clean skip, a refused call is not an empty result, and
what a live feed sends can actually be stored."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from workers import finnhub_http
from workers.emerging_winner import outcome_job
from workers.emerging_winner.repo import EmergingWinnerRepo
from workers.events_worker import events_provider, main as events_main
from workers.finnhub_http import FinnhubError
from workers.fundamentals_worker import main as fundamentals_main
from workers.fundamentals_worker.fundamentals_provider import FinnhubFundamentalsProvider
from workers.intelligence_worker import main as intelligence_main
from workers.intelligence_worker.news_provider import FinnhubNewsProvider, NewsItem
from workers.stock_scanner import config
from workers.stock_scanner.models import Ticker

WORKERS = [
    (events_main, "run_events_worker"),
    (intelligence_main, "run_intelligence_worker"),
    (fundamentals_main, "run_fundamentals_worker"),
]


class _Repo:
    enabled = True
    client = None

    def __init__(self, *_args) -> None:
        pass

    def load_active_tickers(self):
        return [Ticker(symbol="NVDA"), Ticker(symbol="AMD"), Ticker(symbol="MSFT")]


def _refuse(*_args, **_kwargs):
    raise FinnhubError("calendar/earnings: HTTP 401")


@pytest.mark.parametrize("module, runner", WORKERS)
def test_a_scheduled_run_without_a_key_skips_cleanly(module, runner, monkeypatch, capsys) -> None:
    monkeypatch.delenv("FINNHUB_API_KEY", raising=False)
    monkeypatch.setattr(config, "load_settings", lambda: None)
    monkeypatch.setattr(module, "SupabaseRepository", _Repo)
    monkeypatch.setattr(module, runner, lambda *_: pytest.fail("the worker ran without a key"))

    module.main()

    assert "FINNHUB_API_KEY is not set" in capsys.readouterr().out


def test_live_fundamentals_now_run_when_the_key_is_set(monkeypatch) -> None:
    """The mapping is built (Finnhub profile2 + metric), so the worker runs instead of saying it is unbuilt."""
    monkeypatch.setenv("FINNHUB_API_KEY", "k")
    monkeypatch.setattr(config, "load_settings", lambda: None)
    monkeypatch.setattr(fundamentals_main, "SupabaseRepository", _Repo)
    ran = []
    monkeypatch.setattr(fundamentals_main, "run_fundamentals_worker", lambda *_: ran.append(True) or {"status": "success"})

    fundamentals_main.main()

    assert ran == [True]


@pytest.mark.parametrize(
    "call",
    [
        lambda: events_provider.FinnhubEventsProvider("k").fetch_events(),
        lambda: events_provider.FinnhubEventsProvider("k").fetch_ipos(),
        lambda: FinnhubNewsProvider("k").fetch_company_news("NVDA"),
        lambda: FinnhubFundamentalsProvider("k").fetch_fundamentals("NVDA"),
    ],
)
def test_a_refused_call_is_raised_not_returned_as_nothing(call, monkeypatch) -> None:
    monkeypatch.setattr(finnhub_http, "finnhub_get", _refuse)

    with pytest.raises(FinnhubError):
        call()


def test_a_refused_events_calendar_fails_the_run(monkeypatch) -> None:
    monkeypatch.setattr(finnhub_http, "finnhub_get", _refuse)
    monkeypatch.setattr(events_main, "create_events_provider", lambda: events_provider.FinnhubEventsProvider("k"))

    summary = events_main.run_events_worker(None, _Repo())

    assert summary["status"] == "failed"
    assert "earnings calendar" in summary["error"] and "IPO calendar" in summary["error"]


def test_the_ipo_call_names_its_dates_and_survives_real_shapes(monkeypatch) -> None:
    seen = {}
    ahead = (datetime.now(timezone.utc) + timedelta(days=10)).strftime("%Y-%m-%d")

    def fake(path, params, _key, **_):
        seen.update(params)
        row = {"symbol": "ABC", "date": ahead, "name": "Abc", "exchange": None, "price": "14.00-16.00",
               "numberOfShares": 5_000_000, "status": "expected"}
        return {"ipoCalendar": [row, row, {**row, "symbol": ""}, {**row, "symbol": "GONE", "status": "withdrawn"}]}

    monkeypatch.setattr(finnhub_http, "finnhub_get", fake)

    ipos = events_provider.FinnhubEventsProvider("k").fetch_ipos()

    assert {"from", "to"} <= set(seen)
    assert [(i.symbol, i.offer_price, i.shares_offered_m, i.exchange, i.status) for i in ipos] == [
        ("ABC", 14.0, 5.0, "unknown", "upcoming"),
        ("GONE", 14.0, 5.0, "unknown", "withdrawn"),
    ]
    assert {i.symbol: i.provider_status for i in ipos} == {"ABC": "expected", "GONE": "withdrawn"}


def test_a_past_listing_is_recent_only_when_the_provider_says_priced() -> None:
    s = events_provider.ipo_status
    assert s("expected", "2026-07-01", "2026-07-17") == "unconfirmed"
    assert s("filed", "2026-07-01", "2026-07-17") == "unconfirmed"
    assert s(None, "2026-07-01", "2026-07-17") == "unconfirmed"
    assert s("priced", "2026-07-01", "2026-07-17") == "recent"
    assert s("priced", "2026-07-20", "2026-07-17") == "priced"
    assert s("expected", "2026-07-20", "2026-07-17") == "upcoming"
    assert s("withdrawn", "2026-07-20", "2026-07-17") == "withdrawn"


def test_a_listing_missing_from_a_complete_read_is_marked_and_a_listing_whose_date_moved_is_not() -> None:
    from workers.events_worker.main import missing_ipo_symbols

    stored = [
        {"symbol": "GONE", "ipo_date": "2026-08-01", "status": "upcoming"},
        {"symbol": "KEEP", "ipo_date": "2026-08-02", "status": "priced"},
        {"symbol": "MOVED", "ipo_date": "2026-08-03", "status": "upcoming"},
        {"symbol": "OLD", "ipo_date": "2026-05-01", "status": "upcoming"},  # before the window: not covered
        {"symbol": "DONE", "ipo_date": "2026-08-04", "status": "recent"},
    ]
    # MOVED came back under a new date (the symbol is still named), so it is not missing.
    read = {"KEEP", "MOVED"}
    assert missing_ipo_symbols(stored, read, "2026-07-01", "2026-10-15") == ["GONE"]


class _Client:
    def __init__(self):
        self.touched = False

    def table(self, *_a):
        self.touched = True
        return self


def test_a_failed_or_empty_read_marks_nothing() -> None:
    from workers.events_worker.main import _mark_missing_ipos

    class Repo:
        client = _Client()

    assert _mark_missing_ipos(Repo, [], None) == 0
    assert _mark_missing_ipos(Repo, [], {"complete": False, "from": "a", "to": "b"}) == 0
    assert Repo.client.touched is False


def test_an_empty_calendar_is_not_a_complete_read(monkeypatch) -> None:
    monkeypatch.setattr(finnhub_http, "finnhub_get", lambda *_a, **_k: {"ipoCalendar": []})
    provider = events_provider.FinnhubEventsProvider("k")
    assert provider.fetch_ipos() == []
    assert provider.last_ipo_read["complete"] is False


class _HalfRefusedNews:
    is_live = True

    def fetch_company_news(self, symbol, days=7):
        if symbol != "NVDA":
            raise FinnhubError("company-news: HTTP 429")
        return [NewsItem("NVDA", "NVDA and AMD sign a supply deal", "NVDA, AMD", "Reuters", "reuters.com",
                         "News", datetime(2026, 12, 1, tzinfo=timezone.utc))]


class _Table:
    def __init__(self, log, name):
        self.log, self.name = log, name

    def upsert(self, rows, **_):
        self.rows = rows
        self.log.setdefault(self.name, []).extend(rows)
        return self

    def execute(self):
        return type("R", (), {"data": self.rows})()


class _RecordingRepo(_Repo):
    def __init__(self) -> None:
        self.written: dict[str, list] = {}
        self.client = type("C", (), {"table": lambda _self, name: _Table(self.written, name)})()


def test_news_is_stored_once_with_its_title_and_a_mostly_refused_night_fails(monkeypatch) -> None:
    monkeypatch.setattr(intelligence_main, "create_news_provider", lambda: _HalfRefusedNews())
    repo = _RecordingRepo()

    summary = intelligence_main.run_intelligence_worker(None, repo)

    rows = repo.written["news_items"]
    assert len(rows) == 1 and rows[0]["title"] == rows[0]["headline"]
    keys = [(r["ticker"], r["headline"], r["source"]) for r in repo.written["ticker_news_map"]]
    assert len(keys) == len(set(keys))
    assert summary["status"] == "failed" and "2 of 3" in summary["error"]


class _ApiError(Exception):
    def __init__(self, code):
        super().__init__(code)
        self.code = code


def _ew_repo(code):
    class _Query:
        def __getattr__(self, _name):
            return lambda *a, **k: self

        def execute(self):
            raise _ApiError(code)

    repo = EmergingWinnerRepo.__new__(EmergingWinnerRepo)
    repo.client = _Query()
    return repo


def test_outcomes_skip_when_the_ledger_was_never_applied(monkeypatch, capsys) -> None:
    monkeypatch.delenv("EW_REAL_UNIVERSE", raising=False)
    monkeypatch.setattr(outcome_job, "EmergingWinnerRepo", lambda: _ew_repo("PGRST205"))

    assert outcome_job.main() == 0
    assert "056 + 057" in capsys.readouterr().out


@pytest.mark.parametrize("code, switched_on", [("PGRST301", "0"), ("PGRST205", "1")])
def test_outcomes_still_fail_on_an_outage_or_once_the_engine_is_on(code, switched_on, monkeypatch) -> None:
    monkeypatch.setenv("EW_REAL_UNIVERSE", switched_on)
    monkeypatch.setattr(outcome_job, "EmergingWinnerRepo", lambda: _ew_repo(code))

    with pytest.raises(_ApiError):
        outcome_job.main()


@pytest.mark.parametrize(
    "module, runner, factory",
    [
        (events_main, "run_events_worker", "create_events_provider"),
        (intelligence_main, "run_intelligence_worker", "create_news_provider"),
        (fundamentals_main, "run_fundamentals_worker", "create_fundamentals_provider"),
    ],
)
def test_sample_data_never_reaches_a_live_table(module, runner, factory, monkeypatch) -> None:
    """July 2026: the demo providers' invented IPOs, earnings and financials were written to
    production and shown as real."""
    monkeypatch.delenv("FINNHUB_API_KEY", raising=False)
    assert getattr(module, factory)().is_live is False
    repo = _RecordingRepo()

    getattr(module, runner)(None, repo)

    assert repo.written == {}


def _run_mark(stored_symbols, named_symbols):
    from workers.events_worker.main import _mark_missing_ipos

    calls = []

    class Q:
        def __init__(self, data):
            self.data = data

        def select(self, *_a): return self
        def in_(self, *_a): return self
        def gte(self, *_a): return self
        def lte(self, *_a): return self
        def execute(self): return self
        def update(self, *a):
            calls.append(a)
            return self

    class Client:
        def table(self, *_a):
            return Q([{"symbol": s, "ipo_date": "2026-08-01", "status": "upcoming"} for s in stored_symbols])

    class Repo:
        client = Client()

    read_ipos = [events_provider.IpoCompany(s, s, "2026-08-01", "x", "pending", "upcoming", 1.0, 1.0, 0.0, 0.0) for s in named_symbols]
    read = {"complete": True, "named": len(read_ipos), "from": "2026-07-01", "to": "2026-10-15"}
    return _mark_missing_ipos(Repo, read_ipos, read), calls


def test_a_one_row_reply_marks_nothing_at_any_stored_size() -> None:
    for stored in (2, 3, 10):
        marked, calls = _run_mark([f"S{n}" for n in range(stored)], ["S0"])
        assert (marked, calls) == (0, []), stored


def test_ten_new_names_that_confirm_none_of_ours_marks_nothing() -> None:
    marked, calls = _run_mark(["A", "B", "C"], [f"N{n}" for n in range(10)])
    assert (marked, calls) == (0, [])


def test_a_read_that_confirms_most_of_ours_marks_the_one_it_dropped() -> None:
    marked, calls = _run_mark(["A", "B", "C", "D"], ["A", "B", "C"])
    assert marked == 1 and len(calls) == 1


def test_a_row_dropped_as_malformed_makes_the_read_incomplete(monkeypatch) -> None:
    ahead = (datetime.now(timezone.utc) + timedelta(days=10)).strftime("%Y-%m-%d")
    good = {"symbol": "ABC", "date": ahead, "name": "Abc", "status": "expected", "price": "1"}
    monkeypatch.setattr(finnhub_http, "finnhub_get", lambda *_a, **_k: {"ipoCalendar": [good, {"name": "no symbol"}]})
    provider = events_provider.FinnhubEventsProvider("k")
    provider.fetch_ipos()
    assert provider.last_ipo_read["complete"] is False
