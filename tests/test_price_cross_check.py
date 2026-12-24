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


def test_the_summary_counts_names_within_each_step():
    results = {
        "AAA": check.Comparison(check.AGREED, 0.1, 0.0),
        "BBB": check.Comparison(check.DISAGREED, 1.25, 3.0),
        "CCC": check.Comparison(check.SECOND_SILENT),
    }
    assert check.summarise(results) == [
        "names 3 | checked 2 | agreed 1 | disagreed 1 | second source silent 1 | first source silent 0"
        " | different day 0 | limit 0.5%",
        "previous closes, of 2 compared: within 0.05%: 0 | within 0.1%: 1 | within 0.25%: 1 | within 0.5%: 1"
        " | within 1%: 1 | within 2%: 2 | over 2%: 0",
        "last price against the same session's close, of 2: within 0.05%: 1 | within 0.1%: 1 | within 0.25%: 1"
        " | within 0.5%: 1 | within 1%: 1 | within 2%: 1 | over 2%: 1"
        " (many far out means the last price is an after-hours trade)",
    ]


def test_nothing_printed_changes_with_the_second_sources_exact_price():
    """The log is public. Two nights whose prices differ but fall in the same steps must print the same
    words, or a reader holding the first source's price could work the second's out."""
    def night(previous_close: float, last: float) -> list[str]:
        results = check.run(["AAA", "BBB"], lambda _s: CLOSES, lambda _s: {"c": last, "pc": previous_close, "t": TUESDAY_CLOSE})
        return [*check.summarise(results), str(check.page_line(results))]

    assert night(101.31, 109.21) == night(101.87, 111.43)
    assert night(101.31, 109.21) != night(100.02, 104.0), "the counts themselves still move"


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


# --- what the operator is told ---

import re  # noqa: E402


def _results(disagreed: int = 0, agreed: int = 0, silent: int = 0, other_day: int = 0) -> dict[str, check.Comparison]:
    out: dict[str, check.Comparison] = {}
    for i in range(disagreed):
        out[f"D{i:02d}"] = check.Comparison(check.DISAGREED, 1.0 + i, 0.0)
    for i in range(agreed):
        out[f"A{i:02d}"] = check.Comparison(check.AGREED, 0.1, 0.0)
    for i in range(silent):
        out[f"S{i:02d}"] = check.Comparison(check.SECOND_SILENT)
    for i in range(other_day):
        out[f"O{i:02d}"] = check.Comparison(check.DIFFERENT_DAY)
    return out


def test_a_night_where_everything_checked_agrees_pages_nobody():
    assert check.page_line(_results(agreed=5, silent=2, other_day=1)) is None
    assert check.page_line({}) is None


def test_a_disagreement_is_told_as_counts_and_tickers_and_never_a_price():
    line = check.page_line(_results(disagreed=2, agreed=95, silent=1, other_day=2))
    assert line == (
        "price cross-check: the two sources disagree on 2 of 97 names checked: D01, D00;"
        " not checked 3 (second source silent 1, first source silent 0, different day 2)"
    )
    assert "%" not in line and "$" not in line and not re.search(r"\d\.\d", line), "no price and no gap"


def test_a_long_list_names_the_worst_ten_and_counts_the_rest():
    line = check.page_line(_results(disagreed=13, agreed=1))
    assert "13 of 14 names checked: D12, D11, D10, D09, D08, D07, D06, D05, D04, D03 and 3 more;" in line


def test_nothing_compared_is_its_own_line():
    line = check.page_line(_results(silent=4, other_day=1))
    assert line == (
        "price cross-check: nothing could be compared across 5 names;"
        " not checked 5 (second source silent 4, first source silent 0, different day 1)"
    )


def _run_main(monkeypatch, tmp_path, results):
    out = tmp_path / "out"
    monkeypatch.setenv(check.SWITCH, "on")
    monkeypatch.setenv("FINNHUB_API_KEY", "k")
    monkeypatch.setenv("GITHUB_OUTPUT", str(out))
    monkeypatch.setattr(check, "YFinanceProvider", lambda: None)
    if isinstance(results, Exception):
        def boom(*_a):
            raise results
        monkeypatch.setattr(check, "run", boom)
    else:
        monkeypatch.setattr(check, "run", lambda *_a: results)
    return check.main(), out.read_text() if out.exists() else ""


def test_the_job_fails_and_hands_the_line_to_the_pager_when_sources_disagree(monkeypatch, tmp_path, capsys):
    code, handed = _run_main(monkeypatch, tmp_path, _results(disagreed=1, agreed=3))
    assert code == 1
    assert handed == "detail=price cross-check: the two sources disagree on 1 of 4 names checked: D00; not checked 0 (second source silent 0, first source silent 0, different day 0)\n"
    assert "::error::price cross-check: the two sources disagree" in capsys.readouterr().out


def test_the_job_passes_and_hands_over_nothing_when_all_agree(monkeypatch, tmp_path):
    assert _run_main(monkeypatch, tmp_path, _results(agreed=4, silent=1)) == (0, "")


def test_a_refused_key_and_a_night_with_nothing_compared_both_page(monkeypatch, tmp_path):
    code, handed = _run_main(monkeypatch, tmp_path, FinnhubKeyRefused("refused"))
    assert code == 1 and handed == "detail=price cross-check: the second source refused its key, so nothing was checked\n"
    (tmp_path / "second").mkdir()
    code, handed = _run_main(monkeypatch, tmp_path / "second", _results(silent=3))
    assert code == 1 and "nothing could be compared across 3 names" in handed


# --- counts only: a week of counts before anyone is paged ---


def _counts_only(monkeypatch, tmp_path, results):
    summary = tmp_path / "summary"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))
    code, handed = _run_main(monkeypatch, tmp_path, results)
    return code, handed, summary.read_text() if summary.exists() else ""


def test_counts_only_records_a_disagreement_and_neither_fails_nor_pages(monkeypatch, tmp_path):
    monkeypatch.setattr(check, "mode", lambda: check.COUNTS)
    code, handed, summary = _counts_only(monkeypatch, tmp_path, _results(disagreed=2, agreed=3))
    assert (code, handed) == (0, ""), "the run passes and nothing is handed to the pager"
    assert "- names 5 | checked 5 | agreed 3 | disagreed 2" in summary
    assert "- not paged (counts only): price cross-check: the two sources disagree on 2 of 5 names checked: D01, D00;" in summary


def test_counts_only_does_not_fail_when_nothing_could_be_compared(monkeypatch, tmp_path):
    monkeypatch.setattr(check, "mode", lambda: check.COUNTS)
    code, handed, summary = _counts_only(monkeypatch, tmp_path, _results(silent=3))
    assert (code, handed) == (0, "") and "nothing could be compared across 3 names" in summary


def test_counts_only_still_fails_for_a_refused_or_missing_key(monkeypatch, tmp_path):
    monkeypatch.setattr(check, "mode", lambda: check.COUNTS)
    code, handed, _ = _counts_only(monkeypatch, tmp_path, FinnhubKeyRefused("refused"))
    assert code == 1 and "refused its key" in handed
    monkeypatch.delenv("FINNHUB_API_KEY")
    assert check.main() == 1


def test_the_paging_setting_records_the_counts_too(monkeypatch, tmp_path):
    code, _, summary = _counts_only(monkeypatch, tmp_path, _results(disagreed=1, agreed=3))
    assert code == 1 and "- names 4 | checked 4 | agreed 3 | disagreed 1" in summary and "not paged" not in summary


@pytest.mark.parametrize(("value", "expected"), [("counts", "counts"), (" Counts ", "counts"), ("on", "on"), ("off", None), ("true", None), ("", None)])
def test_the_switch_has_two_settings_and_anything_else_is_off(monkeypatch, value, expected):
    monkeypatch.setenv(check.SWITCH, value)
    assert check.mode() == expected
