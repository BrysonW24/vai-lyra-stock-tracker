"""Scores read once a day for companies outside the half-hourly scan. Made-up companies and prices only."""
from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from workers.daily_scores import main as job
from workers.stock_scanner.config import load_settings
from workers.stock_scanner.models import Candle


def bars(symbol: str) -> list[Candle]:
    """Hourly prices up to now, rising and falling so every part of a score has something to read."""
    end = datetime.now(timezone.utc).replace(minute=30, second=0, microsecond=0) - timedelta(hours=1)
    out = []
    for back in range(300, -1, -1):
        price = 20 + 3 * math.sin(back / 9)
        out.append(Candle(symbol, "1h", end - timedelta(hours=back), price, price + 0.1, price - 0.1, price, price, 1000.0 + back, "made up"))
    return out


class Prices:
    listings: dict = {}

    def __init__(self, silent: set[str] = frozenset(), refused: set[str] = frozenset()) -> None:
        self.silent, self.refused, self.asked = silent, refused, []

    def fetch_ohlcv(self, symbol, _timeframe, _days):
        self.asked.append(symbol)
        if symbol in self.refused:
            raise type("YFRateLimitError", (Exception,), {})()
        return [] if symbol in self.silent else bars(symbol)


def company(symbol: str, tried_at: str | None = None, **more) -> dict:
    return {
        "symbol": symbol, "provider_symbol": symbol, "company_name": f"{symbol} Example", "country": "US", "currency": "USD",
        "tried_at": tried_at, "score": None, "signal_status": None, "parts": None, "close": None, "session_day": None, "read_at": None, **more,
    }


def run(rows, prices, clock=lambda: 0.0):
    saved: list[list[dict]] = []
    return job.score_companies(rows, prices, load_settings(), saved.append, clock), saved


def test_the_longest_unasked_go_first_and_new_ones_before_them() -> None:
    prices = Prices()
    run([company("AAA", "2026-12-24"), company("BBB", "2026-12-22"), company("CCC")], prices)
    assert prices.asked == ["CCC", "BBB", "AAA"]


def test_a_company_gets_one_whole_reading() -> None:
    counts, [[row]] = run([company("AAA")], Prices())
    assert (counts["asked"], counts["scored"], counts["stopped_early"]) == (1, 1, None)
    assert 0 <= row["score"] <= 100 and row["score"] == pytest.approx(sum(row["parts"].values()))
    assert row["signal_status"] and row["close"] > 0 and row["session_day"] and row["read_at"] == row["tried_at"]


def test_a_company_with_no_prices_keeps_its_last_reading_and_waits_its_turn() -> None:
    old = company("AAA", "2026-12-23", score=61, session_day="2026-12-23", read_at="2026-12-23")
    counts, [[quiet, _]] = run([old, company("BBB", "2026-12-24")], Prices(silent={"AAA"}))
    assert (quiet["score"], quiet["session_day"], quiet["read_at"]) == (61, "2026-12-23", "2026-12-23")
    assert quiet["tried_at"] > "2026-12-24"
    assert counts["scored"] == 1 and sum(counts["not_scored"].values()) == 1


def test_it_stops_when_yahoo_refuses_and_the_rest_come_first_next_time() -> None:
    rows = [company("AAA"), company("BBB"), company("CCC")]
    counts, [saved] = run(rows, Prices(refused={"BBB"}))
    assert counts["asked"] == 2 and counts["stopped_early"]
    again = Prices()
    run(saved + rows[2:], again)
    assert again.asked[0] == "CCC"


def test_it_saves_as_it_goes_and_stops_at_its_time_limit() -> None:
    minutes = iter(range(0, 10_000, 9))
    counts, saved = run([company(f"N{n:03}") for n in range(120)], Prices(), lambda: next(minutes))
    assert counts["stopped_early"] == "out of time"
    assert [len(group) for group in saved] == [job.SAVE_EVERY, counts["asked"] - job.SAVE_EVERY]
    # Every row of a group carries the same columns, which one request needs.
    assert len({tuple(sorted(row)) for group in saved for row in group}) == 1


class Database:
    def __init__(self, rows: list[dict], missing: bool = False) -> None:
        self.rows, self.missing, self.saved = rows, missing, []

    def table(self, _name):
        return self

    def __getattr__(self, _name):
        return lambda *_args, **_kwargs: self

    def range(self, first, last):
        self.page = self.rows[first : last + 1]
        return self

    def upsert(self, group, on_conflict):
        assert on_conflict == "symbol"
        self.saved += group
        return self

    def execute(self):
        if self.missing:
            error = Exception("no such table")
            error.code = "PGRST205"  # type: ignore[attr-defined]
            raise error
        return SimpleNamespace(data=self.page)


@pytest.fixture
def night(monkeypatch):
    def go(database: Database, prices: Prices, scanned: tuple[str, ...] = ()):
        runs: list[dict] = []
        repo = SimpleNamespace(
            enabled=True, client=database, create_run=lambda *_: "run",
            load_active_tickers=lambda: [SimpleNamespace(symbol=symbol) for symbol in scanned],
            finish_run=lambda _id, **what: runs.append(what),
        )
        monkeypatch.setattr(job, "SupabaseRepository", lambda _settings: repo)
        monkeypatch.setattr(job, "create_provider", lambda _name: prices)
        return job.main(), runs

    monkeypatch.setenv("ENABLE_DAILY_SCORES", "true")
    return go


@pytest.mark.parametrize("value", [None, "", "false", "1"])
def test_nothing_is_read_unless_it_is_switched_on(night, monkeypatch, value) -> None:
    monkeypatch.delenv("ENABLE_DAILY_SCORES")
    if value is not None:
        monkeypatch.setenv("ENABLE_DAILY_SCORES", value)
    database, prices = Database([company("AAA")]), Prices()
    assert night(database, prices) == (0, [])
    assert prices.asked == [] and database.saved == []


def test_a_company_the_scan_covers_is_left_to_the_scan(night) -> None:
    database, prices = Database([company("AAA"), company("BBB")]), Prices()
    code, [run_row] = night(database, prices, scanned=("AAA",))
    assert (code, run_row["status"]) == (0, "success")
    assert prices.asked == ["BBB"] and [row["symbol"] for row in database.saved] == ["BBB"]


def test_before_the_table_exists_it_says_so_and_does_not_fail(night, capsys) -> None:
    assert night(Database([], missing=True), Prices()) == (0, [])
    assert "154" in capsys.readouterr().out


def test_a_night_yahoo_refuses_is_a_failed_night(night) -> None:
    code, [run_row] = night(Database([company("AAA"), company("BBB")]), Prices(refused={"AAA"}))
    assert (code, run_row["status"]) == (1, "failed")
