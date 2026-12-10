from workers.emerging_winner.institutional_source import changes_by_symbol
from workers.investor_filings.main import latest_13f


def _row(manager, period, positions):
    return {"manager_id": manager, "period_end": period, "positions": positions}


def test_sums_tracked_managers_and_ignores_new_or_unknown_history():
    rows = [
        _row("a", "2026-09-30", [{"symbol": "X", "shares": 120, "prev_shares": 100}, {"symbol": "N", "shares": 50, "prev_shares": 0}]),
        _row("a", "2026-06-30", [{"symbol": "X", "shares": 100, "prev_shares": 90}]),  # an older quarter is not used
        _row("b", "2026-09-30", [{"symbol": "X", "shares": 80, "prev_shares": 100}, {"symbol": "U", "shares": 5, "prev_shares": None}]),
    ]
    out = changes_by_symbol(rows)
    assert out == {"X": 0.0}  # (120+80 - 100-100) / 200
    assert "N" not in out and "U" not in out


def test_newest_filing_for_a_quarter_wins_over_the_original():
    subs = {"filings": {"recent": {
        "form": ["13F-HR", "13F-HR/A", "13F-HR"],
        "accessionNumber": ["a1", "a2", "a0"],
        "filingDate": ["2026-11-10", "2026-11-20", "2026-08-10"],
        "reportDate": ["2026-09-30", "2026-09-30", "2026-06-30"],
    }}}
    got = latest_13f(subs)
    assert [(f["period_end"], f["accession"], f["form"]) for f in got] == [("2026-09-30", "a2", "13F-HR/A"), ("2026-06-30", "a0", "13F-HR")]


def test_one_big_manager_does_not_dominate_each_manager_counts_once():
    rows = [
        _row("big", "2026-09-30", [{"symbol": "X", "shares": 1_010_000, "prev_shares": 1_000_000}]),  # +1%
        _row("small", "2026-09-30", [{"symbol": "X", "shares": 150, "prev_shares": 100}]),  # +50%
    ]
    assert changes_by_symbol(rows) == {"X": 25.5}
