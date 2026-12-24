"""The nightly price cross-check: counts only, off by default, and a verdict that does not depend on
whether the second source's last price is the close or a later after-hours trade."""
from __future__ import annotations

from datetime import date, datetime, timezone

import pytest

from workers.finnhub_http import FinnhubError, FinnhubKeyRefused
from workers.stock_scanner import price_cross_check as check
from workers.stock_scanner.models import Candle

MONDAY, TUESDAY = date(2026, 12, 21), date(2026, 12, 22)
# 4:00pm New York on Tuesday 22 December 2026, as an absolute instant (21:00 UTC in winter).
TUESDAY_CLOSE = datetime(2026, 12, 22, 21, 0, tzinfo=timezone.utc).timestamp()
# 7:55pm New York the same day: an after-hours trade, already Wednesday in UTC.
TUESDAY_LATE = datetime(2026, 12, 23, 0, 55, tzinfo=timezone.utc).timestamp()
CLOSES = {MONDAY: 100.0, TUESDAY: 104.0}


def test_agrees_when_the_previous_closes_match():
    result = check.compare(CLOSES, {"c": 104.0, "pc": 100.2, "t": TUESDAY_CLOSE})
    assert result.verdict == check.AGREED
    assert result.gap_percent == pytest.approx(0.1996, abs=1e-3)
    assert result.last_price_gap_percent == 0


def test_disagrees_past_the_limit():
    result = check.compare(CLOSES, {"c": 104.0, "pc": 101.0, "t": TUESDAY_CLOSE})
    assert result.verdict == check.DISAGREED
    assert result.gap_percent == pytest.approx(0.990, abs=1e-3)


def test_an_after_hours_last_price_does_not_change_the_verdict():
    # The last price ran 5% after the close. The verdict rests on the previous close, so it still
    # agrees; the run is counted separately so the job can say what the last price is.
    result = check.compare(CLOSES, {"c": 109.2, "pc": 100.0, "t": TUESDAY_LATE})
    assert result.verdict == check.AGREED
    assert result.last_price_gap_percent == pytest.approx(4.762, abs=1e-3)


def test_a_session_the_first_source_does_not_have_is_not_compared():
    # The second source has moved on to Wednesday; its previous close is Tuesday's, not Monday's.
    wednesday = datetime(2026, 12, 23, 15, 0, tzinfo=timezone.utc).timestamp()
    assert check.compare(CLOSES, {"c": 105.0, "pc": 104.0, "t": wednesday}).verdict == check.DIFFERENT_DAY
    assert check.compare({TUESDAY: 104.0}, {"c": 104.0, "pc": 100.0, "t": TUESDAY_CLOSE}).verdict == check.DIFFERENT_DAY


@pytest.mark.parametrize("quote", [None, [], {}, {"c": 0, "pc": 0, "t": 0}, {"c": 1.0, "pc": "100", "t": TUESDAY_CLOSE},
                                   {"c": 1.0, "pc": float("nan"), "t": TUESDAY_CLOSE}, {"c": 1.0, "pc": 100.0, "t": 1e30}])
def test_an_unusable_answer_is_silence_not_a_price(quote):
    assert check.compare(CLOSES, quote) == check.Comparison(check.SECOND_SILENT)


def test_no_first_source_closes_is_its_own_count():
    assert check.compare({}, {"c": 104.0, "pc": 100.0, "t": TUESDAY_CLOSE}).verdict == check.FIRST_SILENT


def test_closes_by_day_keeps_raw_positive_closes_only():
    def bar(day: int, close):
        return Candle("AAPL", "1d", datetime(2026, 12, day, tzinfo=timezone.utc), None, None, None, close, 1.0, None, "yfinance")

    assert check.closes_by_day([bar(21, 100.0), bar(22, None), bar(23, 0.0)]) == {MONDAY: 100.0}


def test_run_counts_a_refused_call_as_silence_and_stops_on_a_refused_key():
    def quote(symbol: str):
        if symbol == "BBB":
            raise FinnhubError("quote: HTTP 500")
        return {"c": 104.0, "pc": 100.0, "t": TUESDAY_CLOSE}

    def closes(symbol: str):
        if symbol == "CCC":
            raise RuntimeError("provider down")
        return CLOSES

    results = check.run(["AAA", "BBB", "CCC"], closes, quote)
    assert [results[s].verdict for s in ("AAA", "BBB", "CCC")] == [check.AGREED, check.SECOND_SILENT, check.FIRST_SILENT]

    def refused(_symbol: str):
        raise FinnhubKeyRefused("quote: HTTP 401")

    with pytest.raises(FinnhubKeyRefused):
        check.run(["AAA"], closes, refused)


def test_summary_is_counts_and_percentages():
    results = {
        "AAA": check.Comparison(check.AGREED, 0.1, 0.0),
        "BBB": check.Comparison(check.DISAGREED, 1.25, 3.0),
        "CCC": check.Comparison(check.SECOND_SILENT),
    }
    lines = check.summarise(results)
    assert lines[0].startswith("names 3 | checked 2 | agreed 1 | disagreed 1 | second source silent 1")
    assert "largest 1.250%" in lines[1]
    assert lines[2] == "largest gaps: BBB 1.250%, AAA 0.100%"
    assert "1 of 2 within 0.5%" in lines[3]


def test_off_by_default_and_asks_nobody(monkeypatch, capsys):
    monkeypatch.delenv(check.SWITCH, raising=False)
    monkeypatch.setattr(check, "run", lambda *_: pytest.fail("the check ran with the switch off"))
    assert check.main() == 0
    assert "skipped" in capsys.readouterr().out


def test_on_without_a_key_fails_in_words(monkeypatch, capsys):
    monkeypatch.setenv(check.SWITCH, "on")
    monkeypatch.delenv("FINNHUB_API_KEY", raising=False)
    assert check.main() == 1
    assert "FINNHUB_API_KEY is not set" in capsys.readouterr().out


def test_the_list_is_us_names_only():
    symbols = check.us_symbols()
    assert "AAPL" in symbols and all("." not in s for s in symbols)
