"""The nightly accounts step at 99 companies and at 600: who is read, in what order, and where it stops."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

from workers.fundamentals_worker import main as worker
from workers.fundamentals_worker.tonight import last_reads, tonights_order
from workers.stock_scanner.models import Ticker

FRIDAY = date(2026, 12, 25)
THURSDAY = date(2026, 12, 24)


def names(count: int, start: int = 0) -> list[Ticker]:
    return [Ticker(symbol=f"N{number:03d}") for number in range(start, start + count)]


def order(tickers, read_on, results_on=None, today=FRIDAY) -> list[str]:
    return [ticker.symbol for ticker in tonights_order(tickers, read_on, results_on or {}, today)]


def test_a_list_read_whole_last_night_is_read_whole_again_in_the_same_order() -> None:
    today = names(99)
    assert order(today, {ticker.symbol: THURSDAY for ticker in today}) == [ticker.symbol for ticker in today]


def test_new_results_go_first_then_the_longest_wait() -> None:
    read_on = {"N000": THURSDAY, "N001": date(2026, 12, 21), "N002": date(2026, 12, 23), "N003": THURSDAY}
    # N003 reported on the day it was last read, perhaps after the read. N002 reported before its last read.
    results = {"N003": THURSDAY, "N002": date(2026, 12, 20)}
    assert order(names(4), read_on, results) == ["N003", "N001", "N002", "N000"]


def test_new_names_take_every_second_place_and_nobody_is_dropped() -> None:
    stored, new = names(99), names(500, 99)
    result = order(stored + new, {ticker.symbol: THURSDAY for ticker in stored})
    assert result[:198:2] == [ticker.symbol for ticker in stored]
    assert sorted(result) == sorted(ticker.symbol for ticker in stored + new)


def test_a_company_read_today_is_left_out() -> None:
    assert order(names(2), {"N000": FRIDAY, "N001": THURSDAY}) == ["N001"]


class Database:
    """Keeps the stored days, hands rows over a page at a time as the real one does."""

    def __init__(self, days: dict[str, date] | None = None) -> None:
        self.stored = [(symbol, on) for symbol, on in (days or {}).items()]

    def table(self, name: str) -> "Database":
        self.name, self.span = name, (0, 999)
        return self

    def __getattr__(self, _name: str):
        return lambda *_args, **_kwargs: self

    def range(self, first: int, last: int) -> "Database":
        self.span = (first, last)
        return self

    def execute(self) -> SimpleNamespace:
        rows = [{"symbol": symbol, "snapshot_date": on.isoformat()} for symbol, on in self.stored]
        return SimpleNamespace(data=rows[self.span[0] : self.span[1] + 1] if self.name == "fundamental_snapshots" else [])


def test_the_last_reads_are_found_past_the_first_thousand_rows() -> None:
    database = Database()
    database.stored = [("BUSY", FRIDAY)] * 1000 + [("LATE", THURSDAY)]
    assert last_reads(database, FRIDAY) == {"BUSY": FRIDAY, "LATE": THURSDAY}


def night(monkeypatch, database: Database, tickers: list[Ticker], covered=lambda _symbol: True) -> tuple[dict, list[str]]:
    """One run in which each company takes 2.25 seconds, as measured on 24 December 2026."""
    seconds = [0.0]
    asked: list[str] = []

    class Provider:
        is_live = True

        def fetch_fundamentals(self, symbol: str):
            asked.append(symbol)
            seconds[0] += 2.25
            return SimpleNamespace(symbol=symbol) if covered(symbol) else None

    def store(_repo, fundamentals, when, _source) -> int:
        database.stored.append((fundamentals.symbol, when.date()))
        return 1

    monkeypatch.setattr(worker, "create_fundamentals_provider", Provider)
    monkeypatch.setattr(worker, "compute_valuation", lambda fundamentals: fundamentals)
    monkeypatch.setattr(worker, "_persist_snapshot", store)
    monkeypatch.setattr(worker, "_persist_valuation_metrics", lambda *_: 1)
    repo = SimpleNamespace(enabled=True, client=database, load_active_tickers=lambda: tickers)
    return worker.run_fundamentals_worker(None, repo, clock=lambda: seconds[0]), asked


def test_ninety_nine_companies_are_all_read_in_one_night(monkeypatch) -> None:
    summary, asked = night(monkeypatch, Database(), names(99))
    assert (summary["status"], len(asked), summary["left_for_next_run"]) == ("success", 99, 0)


def test_a_second_run_the_same_day_has_nothing_to_do_and_does_not_fail(monkeypatch) -> None:
    today = datetime.now(timezone.utc).date()
    # Tomorrow as well, in case the day turns over while this runs.
    database = Database({ticker.symbol: today + timedelta(days=1) for ticker in names(3)})
    summary, asked = night(monkeypatch, database, names(3))
    assert (summary["status"], asked) == ("success", [])


def test_a_second_run_that_asks_only_companies_the_source_has_nothing_for_does_not_fail(monkeypatch) -> None:
    today = datetime.now(timezone.utc).date()
    # Tomorrow as well, in case the day turns over while this runs.
    database = Database({ticker.symbol: today + timedelta(days=1) for ticker in names(3)})
    summary, asked = night(monkeypatch, database, names(4), covered=lambda symbol: symbol != "N003")
    assert (summary["status"], summary["error"], asked) == ("success", None, ["N003"])


def test_nothing_from_the_source_still_fails_when_nothing_was_read_today(monkeypatch) -> None:
    yesterday = datetime.now(timezone.utc).date() - timedelta(days=1)
    database = Database({ticker.symbol: yesterday for ticker in names(3)})
    summary, asked = night(monkeypatch, database, names(4), covered=lambda _symbol: False)
    assert (summary["status"], len(asked)) == ("failed", 4)


def test_six_hundred_stop_at_the_limit_and_are_all_read_within_a_week(monkeypatch) -> None:
    everyone, start = names(600), datetime(2026, 12, 21, 22, 10, tzinfo=timezone.utc)
    # The source has nothing for the last 200, as with ASX names.
    covered = lambda symbol: int(symbol[1:]) < 400  # noqa: E731
    database = Database({ticker.symbol: date(2026, 12, 18) for ticker in names(99)})
    for number in range(5):

        class Clock(datetime):
            @classmethod
            def now(cls, tz=None):
                return start + timedelta(days=number)

        monkeypatch.setattr(worker, "datetime", Clock)
        summary, asked = night(monkeypatch, database, everyone, covered)
        assert summary["status"] == "success"
        assert len(asked) * 2.25 < worker.TIME_LIMIT_SECONDS + 2.25
        assert summary["left_for_next_run"] > 0
        # Companies readers already see are never more than a day behind while the new ones are filled in.
        newest = {symbol: on for symbol, on in sorted(database.stored, key=lambda row: row[1])}
        assert all((start + timedelta(days=number)).date() - newest[ticker.symbol] <= timedelta(days=1) for ticker in names(99))
    assert len({symbol for symbol, _ in database.stored}) == 400


def test_when_the_stored_days_cannot_be_read_the_list_is_read_as_it_stands(monkeypatch) -> None:
    class Broken(Database):
        def execute(self):
            raise RuntimeError("no answer")

    summary, asked = night(monkeypatch, Broken(), names(5))
    assert (summary["status"], asked) == ("success", [ticker.symbol for ticker in names(5)])
