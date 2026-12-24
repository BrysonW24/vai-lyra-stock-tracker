"""The year of profit and share counts from SEC company facts, in the shape data.sec.gov returns, and the nightly job."""
import json
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
import yfinance

from workers.company_value import main as job
from workers.company_value import rules
from workers.stock_scanner.splits import YahooSplits

# conftest.py swaps the reader for one that finds no splits. Two tests here need the real one.
READ_SPLITS = YahooSplits.splits
TODAY = "2026-12-24"
NOW = datetime(2026, 12, 24, 22, 30, tzinfo=timezone.utc)
REPORTS = [
    {"start": "2025-10-01", "end": "2025-12-31", "accn": "K25", "form": "10-K", "filed": "2026-02-10"},
    {"start": "2026-01-01", "end": "2026-03-31", "accn": "Q1", "form": "10-Q", "filed": "2026-05-05"},
    {"start": "2026-04-01", "end": "2026-06-30", "accn": "Q2", "form": "10-Q", "filed": "2026-08-04"},
    {"start": "2026-07-01", "end": "2026-09-30", "accn": "Q3", "form": "10-Q", "filed": "2026-11-03"},
]


def company(profits=(100, 100, 100, 100), cover=((98, "2026-10-30"),), average=100, per_share=None, form="10-Q", cik=1):
    """A company with 100 shares whose four quarters made `profits`, after 300 in the first nine months of 2025."""
    last = {**REPORTS[3], "form": form}
    profit = [{**report, "val": value} for report, value in zip(REPORTS, profits)]
    profit += [
        {**REPORTS[0], "start": "2025-01-01", "val": 300 + profits[0]},
        {**REPORTS[3], "start": "2026-01-01", "val": sum(profits[1:])},
        {**REPORTS[3], "start": "2025-01-01", "end": "2025-09-30", "val": 300},
    ]
    return {
        "cik": cik,
        "facts": {
            "us-gaap": {
                "NetIncomeLoss": {"units": {"USD": profit}},
                "WeightedAverageNumberOfDilutedSharesOutstanding": {"units": {"shares": [{**last, "val": average}]}},
                "EarningsPerShareDiluted": {"units": {"USD/shares": [{**last, "val": profits[3] / 100 if per_share is None else per_share}]}},
            },
            "dei": {"EntityCommonStockSharesOutstanding": {"units": {"shares": [{"end": end, "val": val, "accn": "Q3", "form": form, "filed": "2026-11-03"} for val, end in cover]}}},
        },
    }


def profit_rows(facts):
    return facts["facts"]["us-gaap"]["NetIncomeLoss"]["units"]["USD"]


def row_for(facts, start, end):
    return next(row for row in profit_rows(facts) if (row["start"], row["end"]) == (start, end))


def test_adds_the_last_four_quarters_and_names_the_year() -> None:
    assert rules.years_profit(company(), TODAY) == {"profit": 400, "from": "2025-10-01", "to": "2026-09-30", "quarters": 400, "yearly": 400}
    assert rules.years_profit(company((100, -300, 50, 60)), TODAY)["profit"] == -90


def test_works_out_the_fourth_quarter_from_the_year_less_nine_months() -> None:
    facts = company()
    del profit_rows(facts)[0]
    profit_rows(facts).append({**REPORTS[2], "start": "2025-01-01", "end": "2025-09-30", "val": 300, "accn": "OLD", "filed": "2025-11-04"})
    assert rules.years_profit(facts, TODAY)["profit"] == 400
    # Only the nine months are given again: the year is still on the old footing.
    row_for(facts, "2025-01-01", "2025-09-30")["val"] = 280
    assert rules.years_profit(facts, TODAY)["reason"] == "restated"


def test_uses_the_newest_figure_a_quarter_was_given() -> None:
    facts = company()
    profit_rows(facts).append({**REPORTS[1], "val": 80, "accn": "Q1A", "form": "10-Q/A", "filed": "2026-06-01"})
    row_for(facts, "2026-01-01", "2026-09-30")["val"] = 280
    assert rules.years_profit(facts, TODAY)["profit"] == 380


@pytest.mark.parametrize(("yearly", "kept"), [(407, True), (420, False), (380, False)])
def test_gives_no_profit_when_the_two_ways_of_adding_the_year_are_over_two_percent_apart(yearly, kept) -> None:
    facts = company()
    row_for(facts, "2025-01-01", "2025-12-31")["val"] = yearly
    answer = rules.years_profit(facts, TODAY)
    assert answer == ({"profit": 400, "from": "2025-10-01", "to": "2026-09-30", "quarters": 400, "yearly": yearly} if kept else {"reason": "does_not_add_up", "quarters": 400, "yearly": yearly})


def test_gives_no_profit_without_a_yearly_report_or_with_a_quarter_missing() -> None:
    unchecked = company()
    profit_rows(unchecked).remove(row_for(unchecked, "2025-01-01", "2025-12-31"))
    assert rules.years_profit(unchecked, TODAY) == {"reason": "does_not_add_up"}
    for missing in (1, 3):
        facts = company()
        del profit_rows(facts)[missing]
        assert rules.years_profit(facts, TODAY) == {"reason": "quarter_missing"}


def test_says_so_for_a_foreign_filer_and_for_a_company_with_no_recent_report() -> None:
    foreign = company(form="20-F")
    for row in profit_rows(foreign):
        row["form"] = "20-F"
    assert rules.years_profit(foreign, TODAY) == {"reason": "foreign_accounts"}
    late = (date.fromisoformat(TODAY) + timedelta(days=200)).isoformat()
    assert rules.years_profit(company(), late) == {"reason": "old_report"}
    assert rules.cover_count(company(), [], late) is None and rules.diluted_average(company(), [], late) is None


def test_never_takes_one_share_class_for_the_company() -> None:
    assert rules.diluted_average(company(), [], TODAY) == (100, "2026-09-30")
    # 40 shares at $1 are not the 100 earned.
    assert rules.diluted_average(company(average=40, per_share=1), [], TODAY) is None
    # Two classes on one cover.
    assert rules.cover_count(company(cover=((90, "2026-10-30"), (8, "2026-10-30"))), [], TODAY) is None


@pytest.mark.parametrize(("cover", "reason"), [(105, None), (95, None), (106, "share_counts_differ"), (94, "share_counts_differ"), (None, "shares_not_known")])
def test_values_a_company_on_its_cover_count_only_beside_an_average_within_five_percent(cover, reason) -> None:
    assert rules.no_value_reason(None, (100, "2026-09-30"), cover and (cover, "2026-10-30")) == reason
    assert rules.no_value_reason(None, None, (100, "2026-10-30")) == "shares_not_known"
    # A year that does not add up says nothing about the shares; a foreign filer's reason covers both.
    assert rules.no_value_reason("does_not_add_up", (100, "2026-09-30"), cover and (cover, "2026-10-30")) == reason
    assert rules.no_value_reason("foreign_accounts", (100, "2026-09-30"), (100, "2026-10-30")) == "foreign_accounts"


def test_never_puts_an_older_average_under_newer_profit() -> None:
    facts = company()
    for concept in ("WeightedAverageNumberOfDilutedSharesOutstanding", "EarningsPerShareDiluted"):
        (rows,) = facts["facts"]["us-gaap"][concept]["units"].values()
        rows[0].update(REPORTS[2])
    assert rules.years_profit(facts, TODAY)["to"] == "2026-09-30"
    assert rules.diluted_average(facts, [], TODAY) is None


def test_puts_a_split_since_the_report_on_both_counts_and_an_earlier_one_on_neither() -> None:
    def counts(day):
        return [figure and figure[0] for figure in (rules.diluted_average(company(), [(day, 4.0)], TODAY), rules.cover_count(company(), [(day, 4.0)], TODAY))]

    assert counts("2026-12-01") == [400, 392]
    assert counts("2026-07-02") == [100, 98]
    # Between the day counted and the day filed: the average is restated by then, and which the count is on is not known.
    assert counts("2026-11-02") == [100, None]


class Database:
    """Answers as Production's REST interface does: an upsert changes only the columns it is given."""

    def __init__(self, prices, missing=False) -> None:
        self.prices, self.missing, self.rows = prices, missing, {}

    def table(self, name):
        return Query(self, name)


class NoTable(Exception):
    code = "PGRST205"


class Query:
    def __init__(self, database, name) -> None:
        self.database, self.name, self.row = database, name, None

    def __getattr__(self, _step):
        return lambda *_args, **_kwargs: self

    def upsert(self, row, on_conflict):
        assert on_conflict == "symbol"
        self.row = row
        return self

    def execute(self):
        if self.name == "stock_tickers":
            return SimpleNamespace(data=[{"symbol": symbol, "stock_candles": [{"close": close}] if close else []} for symbol, close in self.database.prices.items()])
        if self.database.missing:
            raise NoTable("Could not find the table 'public.company_values' in the schema cache")
        if self.row:
            self.database.rows[self.row["symbol"]] = {**self.database.rows.get(self.row["symbol"], {}), **self.row}
        return SimpleNamespace(data=[dict(row) for row in self.database.rows.values()])


LISTING = {str(cik): {"cik_str": cik, "ticker": ticker, "title": ticker} for cik, ticker in enumerate(("AAA", "BBB", "CCC", "BRK-B"), start=1)}


class Sec:
    """SEC, with a clock that moves only when the job waits or reads."""

    def __init__(self, answer=None, seconds=0.0) -> None:
        self.answer = answer or (lambda cik: company(cik=cik))
        self.seconds, self.time, self.asked, self.times = seconds, 0.0, [], []

    def read(self, url):
        self.asked.append(url)
        self.times.append(self.time)
        self.time += self.seconds
        return LISTING if url.endswith("company_tickers.json") else self.answer(int(url.split("CIK")[1].split(".")[0]))

    def sleep(self, seconds):
        self.time += seconds

    def ciks(self):
        return [int(url.split("CIK")[1].split(".")[0]) for url in self.asked if "CIK" in url]


def run(database, sec, now=NOW, **splits):
    return job.refresh(database, read=sec.read, **splits, now=lambda: now, clock=lambda: sec.time, sleep=sec.sleep)


THREE = {"AAA": 20, "BBB": 20, "CCC": 20}


def test_keeps_every_figure_with_its_period_and_the_day_it_was_read() -> None:
    database = Database({"AAA": 20})
    run(database, Sec())
    assert database.rows["AAA"] == {
        "symbol": "AAA", "tried_at": NOW.isoformat(), "read_at": NOW.isoformat(), "price_at_read": 20,
        "profit_usd": 400, "profit_from": "2025-10-01", "profit_to": "2026-09-30", "no_profit_reason": None,
        "diluted_shares": 100, "diluted_to": "2026-09-30", "cover_shares": 98, "cover_on": "2026-10-30", "no_value_reason": None,
    }  # fmt: skip


def test_a_failed_read_moves_only_when_tried() -> None:
    def broken(_cik):
        raise TimeoutError

    def no_splits(_symbol):
        raise ConnectionError

    for failure in ({"sec": Sec(broken)}, {"sec": Sec(), "splits_of": no_splits}):
        database = Database({"AAA": 20})
        run(database, Sec())
        good = dict(database.rows["AAA"])
        later = NOW + timedelta(days=1)
        lines = run(database, now=later, **failure)
        assert database.rows["AAA"] == {**good, "tried_at": later.isoformat()}
        assert "0 read, 1 failed, 0 left" in lines[0]
        # A first read that fails keeps no figure and no read date.
        empty = Database({"AAA": 20})
        run(empty, **failure)
        assert empty.rows["AAA"] == {"symbol": "AAA", "tried_at": NOW.isoformat()}


class Answer:
    """One HTTP answer from the price source."""

    def __init__(self, text) -> None:
        self.text = text

    def json(self):
        return json.loads(self.text)


def price_source(monkeypatch, answer) -> list[str]:
    """yfinance itself runs; only its web request is stood in for. Returns the addresses asked for."""
    asked = []

    def get(_self, url, *_args, **_kwargs):
        asked.append(url)
        if isinstance(answer, Exception):
            raise answer
        return Answer(answer)

    monkeypatch.setattr(YahooSplits, "splits", READ_SPLITS)
    monkeypatch.setattr(yfinance.data.YfData, "get", get)
    monkeypatch.setattr(yfinance.data.YfData, "cache_get", get)
    monkeypatch.setattr(yfinance.Ticker, "_get_ticker_tz", lambda _self, timeout: "America/New_York")
    return asked


def chart(splits):
    days = [int(datetime(2026, 12, day, 14, 30, tzinfo=timezone.utc).timestamp()) for day in (1, 2, 3)]
    prices = [20.0, 20.0, 20.0]
    result = {
        "meta": {"currency": "USD", "instrumentType": "EQUITY", "exchangeTimezoneName": "America/New_York", "validRanges": ["1y", "max"], "regularMarketTime": days[-1]},
        "timestamp": days,
        "events": {"splits": {str(days[1]): {"date": days[1], "numerator": 10, "denominator": 1, "splitRatio": "10:1"}}} if splits else {},
        "indicators": {"quote": [{**dict.fromkeys(("open", "high", "low", "close"), prices), "volume": [1, 1, 1]}], "adjclose": [{"adjclose": prices}]},
    }
    return json.dumps({"chart": {"result": [result], "error": None}})


@pytest.mark.parametrize(("splits", "diluted", "cover"), [(True, 1_000, 980), (False, 100, 98)])
def test_puts_the_splits_yfinance_gives_on_both_counts(monkeypatch, splits, diluted, cover) -> None:
    database = Database({"AAA": 20})
    price_source(monkeypatch, chart(splits=splits))
    run(database, Sec())
    assert (database.rows["AAA"]["diluted_shares"], database.rows["AAA"]["cover_shares"]) == (diluted, cover)


@pytest.mark.parametrize("answer", [ConnectionError("lost"), '{"chart": {"result": null, "error": {"code": "500", "description": "failed"}}}', "<html>502 Bad Gateway</html>", "Will be right back"])
def test_a_split_read_that_fails_inside_yfinance_fails_the_name(monkeypatch, answer) -> None:
    database, sec = Database({"AAA": 20}), Sec()
    run(database, Sec())
    good = dict(database.rows["AAA"])
    asked = price_source(monkeypatch, answer)
    later = NOW + timedelta(days=1)
    assert "0 read, 1 failed" in run(database, sec, now=later)[0]
    assert database.rows["AAA"] == {**good, "tried_at": later.isoformat()}
    assert [url.rsplit("/", 1)[-1] for url in asked] == ["AAA"]
    # The splits come first, so SEC is not asked for a file that could not be used.
    assert sec.ciks() == []


def test_a_good_read_replaces_a_figure_the_filings_no_longer_support() -> None:
    database = Database({"AAA": 20})
    run(database, Sec())
    restated = company(cover=())
    row_for(restated, "2025-01-01", "2025-12-31")["val"] = 900
    run(database, Sec(lambda _cik: restated), now=NOW + timedelta(days=1))
    kept = database.rows["AAA"]
    assert (kept["profit_usd"], kept["profit_from"], kept["profit_to"], kept["no_profit_reason"], kept["cover_shares"], kept["cover_on"], kept["no_value_reason"]) == (None, None, None, "does_not_add_up", None, None, "shares_not_known")


def test_stops_for_the_night_at_the_first_refusal() -> None:
    def refuse_the_second(cik):
        if cik == 2:
            raise job.Refused
        return company(cik=cik)

    database, sec = Database(THREE), Sec(refuse_the_second)
    lines = run(database, sec)
    assert sec.ciks() == [1, 2]
    assert "1 read, 1 failed, 1 left for the next run; SEC refused" in lines[0]
    # Refused at the list of companies: no company is asked for.
    refused = Sec()
    refused.read = lambda url: (refused.asked.append(url), (_ for _ in ()).throw(job.Refused()))
    assert "0 read, 0 failed, 3 left" in run(Database(THREE), refused)[0]
    assert len(refused.asked) == 1


def test_reads_once_a_second_at_most_and_those_left_at_the_time_limit_come_first_next_time() -> None:
    database, quick = Database(THREE), Sec(seconds=0.1)
    run(database, quick)
    assert all(after - before >= 1 for before, after in zip(quick.times, quick.times[1:]))
    slow_database, slow = Database(THREE), Sec(seconds=job.TIME_LIMIT_SECONDS / 2)
    assert "1 read, 0 failed, 2 left for the next run; stopped at its time limit" in run(slow_database, slow)[0]
    following = Sec()
    run(slow_database, following, now=NOW + timedelta(days=1))
    assert following.ciks() == [2, 3, 1]


def test_says_why_a_name_has_no_figure_and_never_keeps_another_companys_file() -> None:
    database = Database({"AAA": 20, "BHP.AX": 40, "BRK.B": 500, "NEW": 0})
    sec = Sec(lambda _cik: company(cik=99))
    lines = run(database, sec)
    for column in ("no_profit_reason", "no_value_reason"):
        assert {symbol: row[column] for symbol, row in database.rows.items()} == {"AAA": "unclear_company", "BHP.AX": "not_with_sec", "BRK.B": "share_classes"}
    assert sec.ciks() == [1]
    assert lines[0].endswith("no stored price, so not read: NEW")


def test_the_log_gives_counts_and_tickers_and_no_figure() -> None:
    answers = {1: company((1234, 1234, 1234, 1234), average=100), 2: company(cover=((160, "2026-10-30"),)), 3: company((100, -900, 50, 60), cover=())}
    row_for(answers[1], "2025-01-01", "2025-12-31")["val"] = 9_876
    database = Database(THREE)
    lines = run(database, Sec(lambda cik: {**answers[cik], "cik": cik}))
    assert lines == [
        "SEC company values: 3 read, 0 failed, 0 left for the next run",
        "SEC company values on file for 3 of 3 names; profit to divide by 1, with a share count 1; no profit 1; no figure 1 (AAA does_not_add_up); "
        "cover count 2, none 1 (CCC); company value 1; cover and average more than 5% apart 1 (BBB)",
    ]


@pytest.mark.parametrize(("database", "said"), [(Database(THREE, missing=True), "migration 135 not applied"), (None, "SEC company values stopped early: ValueError")])
def test_never_fails_the_nightly_run(monkeypatch, capsys, database, said) -> None:
    def no_reads(_url):
        raise AssertionError("nothing may be read")

    def repository(_settings):
        if database is None:
            raise ValueError("no answer")
        return SimpleNamespace(enabled=True, client=database)

    monkeypatch.setattr(job, "load_settings", lambda: None)
    monkeypatch.setattr(job, "SupabaseRepository", repository)
    monkeypatch.setattr(job, "read_sec", no_reads)
    job.main()
    assert said in capsys.readouterr().out
