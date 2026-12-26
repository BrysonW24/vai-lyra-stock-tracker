"""Past picks are marked in turns: a set number of companies a night, saved as it goes, never past the job's time."""

from types import SimpleNamespace

import pytest

from workers.emerging_winner import outcome_job as job
from workers.emerging_winner.history_source import DailyBar
from workers.emerging_winner.repo import EmergingWinnerRepo

TODAY = "2026-12-28"
# Flat at 10, then 25: a pick made on the 1st has more than doubled.
DOUBLED = [DailyBar(f"2026-12-{day:02}", close, close, close, close, 1000.0, close) for day, close in ((1, 10.0), (2, 10.0), (3, 25.0))]


def names(count: int) -> list[str]:
    return [f"N{number:04}" for number in range(count)]


def picks(symbols: list[str]) -> dict[str, list[dict]]:
    return {symbol: [{"id": f"pick-{symbol}", "symbol": symbol, "predicted_at": "2026-12-01T22:00:00+00:00"}] for symbol in symbols}


class Ledger:
    """What a run saves, and the place it keeps, in the order they happen."""

    def __init__(self) -> None:
        self.marked: list[str] = []
        self.places: list[str] = []
        self.marked_at_place: list[int] = []

    def save_outcomes(self, rows: list[dict]) -> int:
        self.marked += [row["symbol"] for row in rows]
        return len(rows)

    def keep(self, last: str) -> None:
        self.places.append(last)
        self.marked_at_place.append(len(self.marked))


@pytest.fixture
def asked(monkeypatch):
    """The companies Yahoo was asked for. A name in `answers` gets that answer, the others have doubled."""
    seen = SimpleNamespace(names=[], answers={})

    def fetch(symbol):
        seen.names.append(symbol)
        return seen.answers.get(symbol, DOUBLED)

    monkeypatch.setattr(job.hs, "fetch_yfinance_history", fetch)
    monkeypatch.setattr(job.hs, "polite_sleep", lambda *_: None)
    return seen


def night(ledger: Ledger, todo, after: str = "", stop_at: float = 1.0, clock=lambda: 0.0):
    return job.mark(ledger, todo, after, TODAY, ledger.keep, stop_at, clock)


def test_every_company_is_read_once_before_any_is_read_again(asked) -> None:
    everyone, ledger = names(1500), Ledger()
    after = ""
    for _ in range(3):
        night(ledger, picks(everyone), after)
        after = ledger.places[-1]
    assert asked.names[:1500] == everyone
    assert asked.names[1500:] == everyone[:300]
    assert len(asked.names) == 3 * job.NAMES_A_NIGHT


def test_companies_added_and_marked_between_nights_do_not_lose_the_place(asked) -> None:
    ledger = Ledger()
    # N0599 was the last one read. It is marked now, so it is gone from the list, and two companies are new.
    left = [name for name in names(1000) if name != "N0599"] + ["N0599A", "A"]
    night(ledger, picks(left), after="N0599")
    assert asked.names[:2] == ["N0599A", "N0600"]
    # Then round to the start, where the other new one is.
    assert asked.names[402] == "N0000" and asked.names[401] == "A"


def test_what_is_marked_is_saved_before_the_place_moves_past_it(asked) -> None:
    ledger = Ledger()
    assert night(ledger, picks(names(120))) == (120, 120)
    assert ledger.places == ["N0049", "N0099", "N0119"]
    assert ledger.marked_at_place == [50, 100, 120]


def test_a_failed_save_leaves_the_place_at_the_last_good_one(asked) -> None:
    class Away(Ledger):
        def save_outcomes(self, rows):
            if len(self.marked) >= 50:
                raise RuntimeError("database away")
            return super().save_outcomes(rows)

    ledger = Away()
    with pytest.raises(RuntimeError):
        night(ledger, picks(names(120)))
    assert ledger.places == ["N0049"]


def test_a_night_with_no_time_left_stops_and_the_next_goes_on_from_there(asked) -> None:
    ledger, seconds = Ledger(), iter(range(1000))
    assert night(ledger, picks(names(100)), stop_at=70, clock=lambda: next(seconds)) == (70, 70)
    assert ledger.places == ["N0049", "N0069"]
    night(ledger, picks(names(100)), after=ledger.places[-1])
    assert asked.names[70] == "N0070"
    # No time at all: nothing is asked for, and the place stays where it was.
    late = Ledger()
    assert night(late, picks(names(100)), stop_at=0) == (0, 0) and late.places == []


def test_companies_that_never_answer_do_not_hold_up_the_others(asked) -> None:
    everyone, ledger = names(40), Ledger()
    asked.answers = {name: None for name in everyone[:job.REFUSALS_IN_A_ROW]}
    assert night(ledger, picks(everyone)) == (job.REFUSALS_IN_A_ROW, 0)
    night(ledger, picks(everyone), after=ledger.places[-1])
    assert sorted(set(ledger.marked)) == everyone[job.REFUSALS_IN_A_ROW:]


def test_a_company_with_no_prices_or_odd_ones_does_not_stop_the_night(asked, monkeypatch) -> None:
    everyone, ledger = names(30), Ledger()
    # Yahoo answers that it has nothing for twelve in a row: they are gone, it is not refusing.
    asked.answers = {name: [] for name in everyone[:12]}
    ordinary = job.mature_prediction
    odd = [DailyBar("2026-12-01", 7.0, 7.0, 7.0, 7.0, 1.0, 7.0)]
    asked.answers[everyone[12]] = odd

    def label(predicted_at, bars, *, data_end):
        if bars is odd:
            raise ZeroDivisionError
        return ordinary(predicted_at, bars, data_end=data_end)

    monkeypatch.setattr(job, "mature_prediction", label)
    assert night(ledger, picks(everyone)) == (30, 17)
    assert ledger.marked == everyone[13:]


def test_the_time_left_counts_what_scoring_already_took() -> None:
    started = 1_000_000.0
    assert job.seconds_left(str(started), started + 13 * 60) == job.MARK_SECONDS
    assert job.seconds_left(str(started), started + 24 * 60) == 2 * 60
    assert job.seconds_left(str(started), started + 27 * 60) < 0
    assert job.seconds_left("", started) == job.MARK_SECONDS


class RunLog:
    """stock_scanner_runs, held in memory, newest last."""

    def __init__(self) -> None:
        self.rows: list[dict] = []

    def table(self, name):
        assert name == "stock_scanner_runs"
        return Asked(self.rows)


class Asked:
    def __init__(self, rows) -> None:
        self.rows, self.found, self.not_ = rows, list(rows), self
        self.values: dict | None = None

    def select(self, _columns):
        return self

    def insert(self, row):
        self.rows.append({"id": str(len(self.rows)), "payload": None, **row})
        self.found = self.rows[-1:]
        return self

    def update(self, values, **_):
        self.values = values
        return self

    def eq(self, column, value):
        self.found = [row for row in self.found if row[column] == value]
        return self

    def is_(self, column, _null):
        self.found = [row for row in self.found if row[column] is not None]
        return self

    def order(self, _column, desc):
        assert desc
        self.found = self.found[::-1]
        return self

    def limit(self, count):
        self.found = self.found[:count]
        return self

    def execute(self):
        for row in self.found if self.values else []:
            row.update(self.values)
        return SimpleNamespace(data=[dict(row) for row in self.found])


def test_the_place_is_kept_when_a_run_is_cut_off_or_reads_nobody() -> None:
    repo = EmergingWinnerRepo.__new__(EmergingWinnerRepo)
    repo.client = RunLog()
    repo.client.rows.append({"id": "scan", "job_name": "hourly_stock_scanner", "payload": {"after": "not ours"}})
    assert repo.marking_place() == ""
    cut_off = repo.start_marking()
    repo.keep_marking_place(cut_off, "MNO")
    assert repo.marking_place() == "MNO"
    # The next run had no time to read anybody: it leaves no place, so the one before still counts.
    repo.finish_marking(repo.start_marking(), "success")
    assert repo.marking_place() == "MNO"


def test_the_whole_job_goes_on_from_the_last_run_and_says_when_it_failed(asked, monkeypatch) -> None:
    repo = EmergingWinnerRepo.__new__(EmergingWinnerRepo)
    repo.client = RunLog()
    ledger = Ledger()
    monkeypatch.setenv("EW_REAL_UNIVERSE", "1")
    monkeypatch.delenv("EW_JOB_STARTED", raising=False)
    monkeypatch.setattr(job, "EmergingWinnerRepo", lambda: repo)
    monkeypatch.setattr(repo, "fetch_predictions_before", lambda _cutoff: [p for some in picks(names(700)).values() for p in some])
    monkeypatch.setattr(repo, "fetch_outcomes", lambda limit: [{"prediction_id": "pick-N0000"}])
    monkeypatch.setattr(repo, "save_outcomes", ledger.save_outcomes)
    assert job.main() == 0
    # N0000 is marked already, so the night reads N0001 to N0600.
    assert (asked.names[0], asked.names[-1], len(asked.names)) == ("N0001", "N0600", 600)
    assert repo.client.rows[-1]["status"] == "success" and repo.client.rows[-1]["payload"] == {"after": "N0600"}

    def away(_rows):
        raise RuntimeError("database away")

    monkeypatch.setattr(repo, "save_outcomes", away)
    with pytest.raises(RuntimeError):
        job.main()
    assert asked.names[600] == "N0601"
    assert repo.client.rows[-1]["status"] == "failed" and repo.marking_place() == "N0600"
