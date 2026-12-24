"""The hand-started coverage rehearsal: who is on each index, why a name is not scored, and when it stops."""
from datetime import datetime, timedelta, timezone

import pytest

from workers.coverage_rehearsal.main import STOP_AFTER_SILENT, members, part_of, rehearse, summarise
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.models import Candle, Ticker

NOW = datetime(2026, 12, 23, 22, 0, tzinfo=timezone.utc)

US = """intro
{| class="wikitable sortable" id="constituents"
|-
! Symbol !! Security !! Sector
|-
|| {{NyseSymbol|MMM}}
|| [[3M]]
|| Industrials
|-
|| {{NyseSymbol|BRK.B}} <!-- DO NOT CHANGE THIS TICKER -->
|| [[Berkshire Hathaway]]
|| Financials
|-
|| {{NasdaqSymbol|GOOGL}}
|| [[Alphabet Inc.|Alphabet]] (Class A)
|| Communication Services
|-
|| {{BZX link|CBOE}}
|| [[Cboe Global Markets]]
|| Financials
|}
{| class="wikitable"
|-
|| {{NyseSymbol|OLD}}
|| [[A company that left]]
|}"""

ASX = """
{| class="wikitable"
|AUD
|}
{| class="wikitable sortable"
!Code!!Company !!Sector
!Market Capitalisation (A$)!!Headquarters
|-
|360
|[[Life360]]
|Information Technology
|3,420,074,734
|[[San Mateo, California|San Mateo]], United States
|-
|CBA
|[[Commonwealth Bank]]<ref>a source</ref>
|Financials
|1
|[[Sydney]]
|-
|FPH|FPH
|[[Fisher & Paykel Healthcare]]
|Healthcare
|}"""


def test_members_are_read_from_the_member_table_only_and_written_as_the_scanner_writes_them():
    assert [(t.symbol, t.company_name, t.currency) for t in members("us", US)] == [
        ("BRK-B", "Berkshire Hathaway", "USD"), ("CBOE", "Cboe Global Markets", "USD"), ("GOOGL", "Alphabet (Class A)", "USD"), ("MMM", "3M", "USD"),
    ]
    assert [(t.symbol, t.company_name, t.country) for t in members("asx", ASX)] == [
        ("360.AX", "Life360", "AU"), ("CBA.AX", "Commonwealth Bank", "AU"), ("FPH.AX", "Fisher & Paykel Healthcare", "AU"),
    ]
    assert members("us", "the table has gone") == []


def test_the_parts_cover_every_name_once_and_a_trial_takes_a_few_from_each():
    tickers = [Ticker(symbol=f"T{n}") for n in range(9)]
    halves = [part_of(tickers, 1, 2, 0), part_of(tickers, 2, 2, 0)]
    assert sorted(t.symbol for half in halves for t in half) == [t.symbol for t in tickers]
    assert [t.symbol for t in part_of(tickers, 2, 2, 2)] == ["T1", "T3"]


def bars(symbol: str, count: int, last: datetime = NOW - timedelta(hours=2)) -> list[Candle]:
    return [
        Candle(
            symbol=symbol, timeframe="1h", candle_time=last - timedelta(hours=count - 1 - n), open=100.0, high=101.0, low=99.0,
            close=100.0 + (n % 7) * 0.4, adjusted_close=100.0, volume=0.0 if n % 4 == 0 else 1000.0, source="made up",
        )
        for n in range(count)
    ]


class FakeYahoo:
    def __init__(self, answers: dict) -> None:
        self.answers, self.asked = answers, []
        self.listings = {"NAME": {"name": "Some Other Business", "type": "EQUITY"}}

    def fetch_ohlcv(self, symbol, timeframe, lookback_days):
        self.asked.append(symbol)
        answer = self.answers[symbol]
        if isinstance(answer, Exception):
            raise answer
        return answer


def ticker(symbol: str, name: str = "") -> Ticker:
    return Ticker(symbol=symbol, provider_symbol=symbol, company_name=name)


def test_each_name_is_scored_by_the_added_names_code_or_given_a_plain_reason():
    yahoo = FakeYahoo({
        "GOOD": bars("GOOD", 400), "NONE": [], "NEW": bars("NEW", 3), "NAME": bars("NAME", 400),
        "OLD": bars("OLD", 400, NOW - timedelta(days=30)), "SHUT": TimeoutError("no answer"),
    })
    names = [ticker("GOOD"), ticker("NONE"), ticker("NEW"), ticker("NAME", "Zebra Mining"), ticker("OLD"), ticker("SHUT")]
    ticks = iter(range(100))
    rows, stopped = rehearse(names, yahoo, load_settings(), clock=lambda: float(next(ticks)), now=NOW)
    by_name = {row["symbol"]: row for row in rows}
    assert stopped is None and yahoo.asked == [t.symbol for t in names]
    assert 0 <= by_name["GOOD"]["score"] <= 100 and by_name["GOOD"]["empty_bars"] == 0.25
    assert {symbol: row["why"] for symbol, row in by_name.items() if "why" in row} == {
        "NONE": "Yahoo has no hourly prices",
        "NEW": "too little history",
        "NAME": "Yahoo's name for it differs from ours",
        "OLD": "no new price for over five trading days",
        "SHUT": "Yahoo refused or failed (TimeoutError)",
    }
    summary = summarise(rows, 6, stopped)
    assert summary["scored"] == 1 and sum(summary["not scored, by reason"].values()) == 5
    assert summary["seconds a stock"]["middle"] == 1.0 and summary["minutes for this part"] == 0.1


class YFRateLimitError(Exception):
    """Named as yfinance names its own "too many requests" error, which is how the job knows it."""


def test_one_too_many_requests_answer_ends_the_run():
    names = [ticker("GOOD"), ticker("LIMIT"), ticker("NEXT")]
    yahoo = FakeYahoo({"GOOD": bars("GOOD", 400), "LIMIT": YFRateLimitError(), "NEXT": bars("NEXT", 400)})
    rows, stopped = rehearse(names, yahoo, load_settings(), now=NOW)
    assert yahoo.asked == ["GOOD", "LIMIT"] and stopped == "Yahoo said too many requests"
    assert summarise(rows, 3, stopped)["stopped early"] == stopped


@pytest.mark.parametrize("nothing", [[], TimeoutError("no")])
def test_it_stops_when_yahoo_goes_quiet_even_when_the_failure_is_hidden_as_no_prices(nothing):
    names = [ticker(f"T{n:02d}") for n in range(40)]
    yahoo = FakeYahoo({t.symbol: nothing for t in names})
    rows, stopped = rehearse(names, yahoo, load_settings(), now=NOW)
    assert len(yahoo.asked) == STOP_AFTER_SILENT == len(rows) and "in a row" in stopped


def test_a_few_names_without_prices_between_answers_do_not_stop_it():
    names = [ticker(f"T{n:02d}") for n in range(20)]
    yahoo = FakeYahoo({t.symbol: bars(t.symbol, 3) if n % STOP_AFTER_SILENT == 0 else [] for n, t in enumerate(names)})
    rows, stopped = rehearse(names, yahoo, load_settings(), now=NOW)
    assert stopped is None and len(rows) == 20


def test_a_part_that_was_refused_still_prints_its_counts_and_then_fails_so_the_next_part_never_starts(monkeypatch, capsys, tmp_path):
    from workers.coverage_rehearsal import main as rehearsal

    page = tmp_path / "summary.md"
    names = [ticker(f"T{n:03d}") for n in range(200)]
    monkeypatch.setenv("REHEARSAL_MARKET", "asx")
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(page))
    monkeypatch.setattr(rehearsal, "fetch_wikitext", lambda _: "")
    monkeypatch.setattr(rehearsal, "members", lambda market, text: names)
    monkeypatch.setattr(rehearsal, "create_provider", lambda name: FakeYahoo({t.symbol: YFRateLimitError() for t in names}))
    with pytest.raises(SystemExit, match="1 of 200 names: Yahoo said too many requests"):
        rehearsal.main()
    assert '"names read": 1' in page.read_text(encoding="utf-8") and '"names read": 1' in capsys.readouterr().out


@pytest.mark.parametrize("market", ["us", "asx"])
def test_a_table_that_has_changed_shape_stops_the_run_before_any_price_is_asked_for(monkeypatch, market):
    from workers.coverage_rehearsal import main as rehearsal

    monkeypatch.setenv("REHEARSAL_MARKET", market)
    monkeypatch.setattr(rehearsal, "fetch_wikitext", lambda page: US if market == "us" else ASX)
    monkeypatch.setattr(rehearsal, "create_provider", lambda name: pytest.fail("asked for prices"))
    with pytest.raises(SystemExit, match="its shape has changed"):
        rehearsal.main()


def test_a_name_is_judged_by_the_time_given_not_by_the_day_the_test_runs():
    then = datetime(2020, 6, 10, 12, 0, tzinfo=timezone.utc)
    for now, scored in ((then, True), (then + timedelta(days=30), False)):
        yahoo = FakeYahoo({"GOOD": bars("GOOD", 400, then - timedelta(hours=2))})
        rows, _ = rehearse([ticker("GOOD")], yahoo, load_settings(), now=now)
        assert ("score" in rows[0]) is scored
