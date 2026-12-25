"""A symbol whose price does not follow on from the close we already hold is held back, with the reason.

A reused symbol can pass the name check (no listing metadata, a shared word) and still give itself away by
its price. Splits must not trip it: our stored closes are as written, the provider's are restated.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

from tests.test_scanner_safety import _Provider, _repo, _run, _finished
from workers.stock_scanner.models import Candle, Ticker
from workers.stock_scanner.ticker_health import price_continuity_reason

STORED_AT = datetime(2026, 12, 1, 20, tzinfo=timezone.utc)


def _bars(close: float, start: datetime = STORED_AT, count: int = 5) -> list[Candle]:
    return [
        Candle(symbol="X", timeframe="1h", candle_time=start + timedelta(hours=i), open=close, high=close, low=close,
               close=close, adjusted_close=close, volume=1, source="test")
        for i in range(count)
    ]


def _splits(*events: tuple[str, float]):
    return lambda: list(events)


def _never():
    raise AssertionError("the split history is only read when a price is far from the stored close")


def test_a_normal_night_reads_no_split_history() -> None:
    assert price_continuity_reason(_bars(101.0), (STORED_AT, 100.0), _never) is None


def test_a_move_inside_the_limit_is_not_a_reuse() -> None:
    assert price_continuity_reason(_bars(60.0), (STORED_AT, 100.0), _never) is None  # a 40% gap down


def test_a_first_ever_scan_has_nothing_to_follow_on_from() -> None:
    assert price_continuity_reason(_bars(10.05), None, _never) is None
    assert price_continuity_reason(_bars(10.05), (STORED_AT, 0.0), _never) is None


def test_a_reused_symbol_is_held_back_and_the_reason_names_both_prices_and_dates() -> None:
    later = datetime(2026, 12, 4, 20, tzinfo=timezone.utc)
    reason = price_continuity_reason(_bars(10.05, later), (datetime(2025, 7, 14, 20, tzinfo=timezone.utc), 351.0), _splits())

    assert reason
    for part in ("10.05", "2026-12-04", "351.00", "2025-07-14", "no split explains it"):
        assert part in reason


def test_a_ten_for_one_split_is_not_a_reuse() -> None:
    # Stored 100 before the split; the provider restates the same bar as 10.
    assert price_continuity_reason(_bars(10.0), (STORED_AT, 100.0), _splits(("2026-12-02", 10.0))) is None


def test_a_reverse_split_is_not_a_reuse() -> None:
    assert price_continuity_reason(_bars(20.0), (STORED_AT, 2.0), _splits(("2026-12-02", 0.1))) is None


def test_a_split_before_the_stored_bar_does_not_explain_a_jump_after_it() -> None:
    reason = price_continuity_reason(_bars(10.0), (STORED_AT, 100.0), _splits(("2026-11-20", 10.0)))
    assert reason and "100.00" in reason and "10.00" in reason


def test_a_jump_bigger_than_the_split_is_still_held_back() -> None:
    reason = price_continuity_reason(_bars(2.0), (STORED_AT, 100.0), _splits(("2026-12-02", 10.0)))
    assert reason and "recorded split" in reason


def test_unreadable_splits_hold_the_symbol_back_for_the_night_and_say_why() -> None:
    def broken():
        raise ConnectionError("rate limited")

    for reader in (broken, lambda: None, None):
        reason = price_continuity_reason(_bars(10.0), (STORED_AT, 100.0), reader)
        assert reason and "split history could not be read" in reason and "100.00" in reason and "10.00" in reason


def test_a_provider_bar_before_the_stored_one_is_compared_at_the_stored_time() -> None:
    # The provider's window reaches back past our last bar: that bar's own close is the like-for-like one.
    early = _bars(100.0, STORED_AT - timedelta(hours=3), 3) + _bars(100.0, STORED_AT, 3)
    assert price_continuity_reason(early, (STORED_AT, 100.0), _never) is None


# The whole scan: a held-back symbol stores nothing and is on the run record with its reason.

def _scan_with_stored_close(monkeypatch, stored_close, name="AAA"):
    repo = _repo()
    repo.latest_stored_candle.side_effect = lambda symbol, timeframe: (
        (datetime.now(timezone.utc) - timedelta(days=200), stored_close) if symbol == name else None
    )
    repo.load_active_tickers.return_value = [Ticker(symbol=s, provider_symbol=s, company_name=s) for s in ("AAA", "BBB", "CCC")]
    monkeypatch.setattr("workers.stock_scanner.main.YahooSplits", lambda *_names: MagicMock(splits=lambda symbol: []))
    _run(monkeypatch, repo, provider=_Provider())
    return repo


def test_a_symbol_whose_price_jumped_is_not_stored_and_its_reason_is_on_the_run_record(monkeypatch) -> None:
    repo = _scan_with_stored_close(monkeypatch, 5000.0)  # the test provider closes near 100

    payload = _finished(repo)["payload"]
    assert payload["symbols_not_scored"] == ["AAA"]
    assert "5000.00" in payload["not_scored_reasons"]["AAA"]
    assert all(c.symbol != "AAA" for call in repo.save_candles.call_args_list for c in call.args[0])
    assert _finished(repo)["status"] == "success"  # held back, not failed: scan_enabled is never switched off


def test_a_symbol_that_follows_on_is_scored_and_has_no_reason(monkeypatch) -> None:
    repo = _scan_with_stored_close(monkeypatch, 101.0)

    payload = _finished(repo)["payload"]
    assert payload["symbols_not_scored"] == [] and payload["not_scored_reasons"] == {}
    assert "AAA" in payload["symbols_scanned"]


def test_the_repository_reads_one_row_and_skips_a_close_that_is_not_usable() -> None:
    from workers.stock_scanner.supabase_repo import SupabaseRepository

    class Query:
        def __init__(self, rows):
            self.rows, self.calls = rows, []

        def __getattr__(self, name):
            def call(*args, **kwargs):
                self.calls.append((name, args))
                return self
            return call

        def execute(self):
            return MagicMock(data=self.rows)

    repo = SupabaseRepository.__new__(SupabaseRepository)
    query = Query([{"candle_time": "2026-12-04T20:00:00Z", "close": "10.05"}])
    repo.client = MagicMock(table=lambda name: query)
    assert repo.latest_stored_candle("ANSS", "1h") == (datetime(2026, 12, 4, 20, tzinfo=timezone.utc), 10.05)
    assert ("limit", (1,)) in query.calls and ("gt", ("close", 0)) in query.calls
    repo.client = MagicMock(table=lambda name: Query([]))
    assert repo.latest_stored_candle("ANSS", "1h") is None
