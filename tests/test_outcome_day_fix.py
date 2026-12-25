"""The one-off correction of results read a trading day late: what it calls wrong, what it changes, what it keeps."""

from datetime import datetime, timezone

import pytest

from tests.test_outcome_days import december, ny
from workers.stock_scanner import outcome_day_fix as fix
from workers.stock_scanner.models import Candle, Ticker
from workers.stock_scanner.outcome_baseline import MIN_NAMES, CloseSeries, Yardsticks
from workers.stock_scanner.outcome_days import HORIZON_DAYS, exchange_day

NOW = datetime(2026, 12, 31, 2, 0, tzinfo=timezone.utc)
TIMES = december()
# A dollar a bar from 100, so every figure names the bar it was read from.
BARS = [(at, 100.0 + n) for n, at in enumerate(TIMES)]


def at_bar(clock: datetime) -> float:
    return 100.0 + TIMES.index(clock)


def moved(start: datetime, end: datetime) -> float:
    return (at_bar(end) - at_bar(start)) / at_bar(start) * 100


def row(row_id: str, flagged: datetime, **figures) -> dict:
    blank = {name: None for name in fix.FIGURES}
    return {
        "id": row_id, "symbol": "N0", "signal_candle_time": flagged.isoformat(), "signal_type": "t", "signal_status": "strong_setup",
        **blank, **figures, "sample_horizon_bars": {"1d": 7, "5d": 35, "20d": 140, "60d": 420}, fix.BACKUP_COLUMN: None,
    }


LATE_DAY = ny("2026-12-23", "15:30")  # a day on is the 24th's close; the old count read the 28th
LATE_HOURS = ny("2026-12-22", "09:30")  # five days on is the 30th at 9:30; the old count read 12:30 that day
ON_TIME = ny("2026-12-23", "12:30")


def saved_rows() -> list[dict]:
    return [
        row("late-day", LATE_DAY, return_1d=moved(LATE_DAY, ny("2026-12-28", "11:30")), scan_return_1d=7.0, index_return_1d=8.0),
        row(
            "late-hours", LATE_HOURS,
            return_1d=moved(LATE_HOURS, ny("2026-12-23", "09:30")), return_5d=moved(LATE_HOURS, ny("2026-12-30", "12:30")), scan_return_5d=1.0,
        ),
        row("on-time", ON_TIME, return_1d=moved(ON_TIME, ny("2026-12-24", "12:30"))),
        row("odd", ON_TIME, return_1d=55.5),  # no stored price gives this, by either count
    ]


def yardsticks(index: bool = True) -> Yardsticks:
    names = {f"N{n}": CloseSeries.build(BARS) for n in range(MIN_NAMES)}
    return Yardsticks(names, CloseSeries.build((at, close * 2) for at, close in BARS) if index else None, HORIZON_DAYS)


def test_only_a_result_from_the_next_trading_day_is_called_late() -> None:
    found = {(f.row["id"], f.horizon): f for f in fix.findings(saved_rows(), {"N0": BARS})}
    assert {key: f.kind for key, f in found.items()} == {
        ("late-day", "1d"): fix.LATE_DAY,
        ("late-hours", "5d"): fix.LATE_HOURS,
        ("odd", "1d"): fix.UNEXPLAINED,
    }
    late = found[("late-day", "1d")]
    assert late.corrected == pytest.approx(moved(LATE_DAY, ny("2026-12-24", "12:30")))
    assert (late.saved_from, late.corrected_from) == (ny("2026-12-28", "11:30"), ny("2026-12-24", "12:30"))


def test_a_day_with_no_stored_price_is_left_as_saved() -> None:
    without_the_24th = [bar for bar in BARS if exchange_day("N0", bar[0]).day != 24]
    saved = row("gap", LATE_DAY, return_1d=(without_the_24th[[at for at, _ in without_the_24th].index(LATE_DAY) + 7][1] - at_bar(LATE_DAY)) / at_bar(LATE_DAY) * 100)
    found = fix.findings([saved], {"N0": without_the_24th})
    assert [f.kind for f in found] == [fix.NO_PRICE]
    assert fix.settle(found, yardsticks(), {"N0": without_the_24th})[1] == {}


def test_the_correction_is_the_result_its_two_yardsticks_and_the_rows_marker() -> None:
    found, changes = fix.settle(fix.findings(saved_rows(), {"N0": BARS}), yardsticks(), {"N0": BARS})
    to_the_close = moved(LATE_DAY, ny("2026-12-24", "12:30"))
    assert set(changes) == {"late-day"}
    assert set(changes["late-day"]) == {"return_1d", "scan_return_1d", "index_return_1d", "sample_horizon_bars"}
    assert changes["late-day"]["return_1d"] == pytest.approx(to_the_close)
    # Every scanned name and the index moved as the share did, over the same hours.
    assert changes["late-day"]["scan_return_1d"] == pytest.approx(to_the_close, abs=0.001)
    assert changes["late-day"]["index_return_1d"] == pytest.approx(to_the_close, abs=0.001)
    # The row now names that result as read by the calendar, so the nightly job measures beside it the same way.
    assert changes["late-day"]["sample_horizon_bars"] == {"1d": 7, "5d": 35, "20d": 140, "60d": 420, "by_day": ["1d"]}
    assert [f.kind for f in found if f.row["id"] == "late-day"] == [fix.LATE_DAY]


def test_with_no_index_price_the_result_is_left_and_counted_and_no_index_figure_is_emptied() -> None:
    found, changes = fix.settle(fix.findings(saved_rows(), {"N0": BARS}), yardsticks(index=False), {"N0": BARS})
    assert changes == {}
    assert [f.kind for f in found if f.row["id"] == "late-day"] == [fix.NO_INDEX]
    lines = fix.totals(saved_rows(), found)
    assert "Wrong day: 1 (25.0%)" in lines[0] and "The write would correct 0 and leave 1 with No index price." in lines[0]
    # An index that stops before the right hours is the same: no price is taken from another day.
    short = Yardsticks(
        {f"N{n}": CloseSeries.build(BARS) for n in range(MIN_NAMES)},
        CloseSeries.build((at, close) for at, close in BARS if at < ny("2026-12-18", "09:30")),
        HORIZON_DAYS,
    )
    assert fix.settle(fix.findings(saved_rows(), {"N0": BARS}), short, {"N0": BARS})[1] == {}


def test_a_share_on_another_market_has_no_yardsticks_and_is_corrected_alone() -> None:
    from tests.trading_bars import bar_times
    from datetime import datetime as dt
    from zoneinfo import ZoneInfo

    sydney = ZoneInfo("Australia/Sydney")
    opened = dt.fromisoformat("2026-12-21T10:00").replace(tzinfo=sydney)
    # The ASX closed early on 24 December too.
    times = bar_times(opened, 60, symbol="CBA.AX", bars_on={"2026-12-24": 4})
    bars = [(at, 100.0 + n) for n, at in enumerate(times)]
    flagged = dt.fromisoformat("2026-12-23T15:00").replace(tzinfo=sydney)
    start = times.index(flagged)
    saved = {**row("asx", flagged, return_1d=(bars[start + 7][1] - bars[start][1]) / bars[start][1] * 100), "symbol": "CBA.AX"}
    found, changes = fix.settle(fix.findings([saved], {"CBA.AX": bars}), yardsticks(index=False), {"CBA.AX": bars})
    assert [f.kind for f in found] == [fix.LATE_DAY]
    assert (changes["asx"]["scan_return_1d"], changes["asx"]["index_return_1d"]) == (None, None)
    assert found[0].corrected_from == dt.fromisoformat("2026-12-24T13:00").replace(tzinfo=sydney)


def test_a_result_already_read_by_the_calendar_is_not_judged_again() -> None:
    by_day = {**saved_rows()[0], "sample_horizon_bars": {"1d": 7, "by_day": ["1d"]}}
    assert fix.findings([by_day], {"N0": BARS}) == []


class Query:
    def __init__(self, rows: dict[str, dict], values: dict) -> None:
        self.rows, self.values, self.id, self.kept, self.negate = rows, values, None, None, False

    def eq(self, column, value):
        assert column == "id"
        self.id = value
        return self

    @property
    def not_(self):
        self.negate = True
        return self

    def is_(self, column, value):
        assert (column, value) == (fix.BACKUP_COLUMN, "null")
        self.kept, self.negate = self.negate, False
        return self

    def execute(self):
        row = self.rows[self.id]
        if (row[fix.BACKUP_COLUMN] is not None) == self.kept:
            row.update(self.values)


class Client:
    """Stored rows that take an update only when its filters match, as the database does."""

    def __init__(self, rows: list[dict]) -> None:
        self.rows = {r["id"]: r for r in rows}
        self.updates = 0

    def table(self, name):
        assert name == "signal_outcomes"
        client = self

        class Table:
            def update(self, values):
                client.updates += 1
                return Query(client.rows, values)

        return Table()


class Repo:
    def __init__(self, rows: list[dict]) -> None:
        self.client = Client(rows)


def run_write(repo: Repo) -> tuple[int, int]:
    rows = [dict(r) for r in repo.client.rows.values()]
    _, changes = fix.settle(fix.findings(rows, {"N0": BARS}), yardsticks(), {"N0": BARS})
    return fix.apply(repo, rows, changes, NOW)


def test_the_write_keeps_the_old_figures_first_and_touches_only_the_late_day_row() -> None:
    before = {r["id"]: dict(r) for r in saved_rows()}
    repo = Repo(saved_rows())
    assert run_write(repo) == (1, 1)
    after = repo.client.rows

    # The late day: corrected, with what it was kept beside it.
    assert after["late-day"]["return_1d"] == pytest.approx(moved(LATE_DAY, ny("2026-12-24", "12:30")))
    kept = after["late-day"][fix.BACKUP_COLUMN]
    assert kept["kept_at"] == NOW.isoformat()
    assert kept["figures"] == {**{name: before["late-day"][name] for name in fix.FIGURES}, "sample_horizon_bars": before["late-day"]["sample_horizon_bars"]}
    assert (kept["figures"]["return_1d"], kept["figures"]["scan_return_1d"], kept["figures"]["index_return_1d"]) == (before["late-day"]["return_1d"], 7.0, 8.0)

    # The right day at another hour, the one nothing explains and the one that was right: not touched at all.
    for row_id in ("late-hours", "odd", "on-time"):
        assert after[row_id] == before[row_id]


def test_a_second_run_changes_nothing_and_never_keeps_a_corrected_figure_as_the_old_one() -> None:
    repo = Repo(saved_rows())
    run_write(repo)
    once = {row_id: dict(r) for row_id, r in repo.client.rows.items()}
    updates = repo.client.updates
    assert run_write(repo) == (0, 0)
    assert repo.client.rows == once and repo.client.updates == updates
    # What was kept is still the figure from before the first run.
    assert once["late-day"][fix.BACKUP_COLUMN]["figures"]["return_1d"] == pytest.approx(moved(LATE_DAY, ny("2026-12-28", "11:30")))


def test_a_row_kept_by_another_run_is_never_kept_again() -> None:
    rows = saved_rows()
    repo = Repo([dict(r) for r in rows])
    # Read before another run kept and corrected the row: this run still holds the old figures.
    _, changes = fix.settle(fix.findings(rows, {"N0": BARS}), yardsticks(), {"N0": BARS})
    run_write(repo)
    first = dict(repo.client.rows["late-day"][fix.BACKUP_COLUMN])
    fix.apply(repo, rows, changes, datetime(2027, 1, 1, tzinfo=timezone.utc))
    assert repo.client.rows["late-day"][fix.BACKUP_COLUMN] == first


def test_the_report_counts_each_kind_for_each_result_length() -> None:
    rows = saved_rows()
    found, _ = fix.settle(fix.findings(rows, {"N0": BARS}), yardsticks(), {"N0": BARS})
    lines = fix.totals(rows, found)
    assert lines[0].startswith("1d: 4 saved. Wrong day: 1 (25.0%), typical error ")
    assert "The write would correct 1 and leave 0 with No index price." in lines[0] and lines[0].endswith("not reproduced 1.")
    assert lines[1].startswith("5d: 1 saved. Wrong day: 0 (0.0%). The write would correct 0 and leave 0 with No index price. Also left: right day, other hour 1;")
    assert lines[3].startswith("60d: 0 saved. Wrong day: 0 (n/a).")
    # Totals only: no share is named in a line that goes to a public log.
    assert not [line for line in lines if "N0" in line]


def test_the_report_file_has_a_line_for_each_result_found(tmp_path) -> None:
    rows = saved_rows()
    found, changes = fix.settle(fix.findings(rows, {"N0": BARS}), yardsticks(), {"N0": BARS})
    path = tmp_path / "rows.csv"
    fix.write_rows(str(path), found, changes)
    lines = path.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 4
    late = dict(zip(lines[0].split(","), lines[1].split(",")))
    assert (late["kind"], late["changed_by_write"], late["scan_saved"], late["index_saved"]) == ("late_day", "yes", "7.0", "8.0")
    assert late["corrected_read_from"] == ny("2026-12-24", "12:30").isoformat()


class Stored:
    """signal_outcomes behind main(): one select of every row, and the updates."""

    def __init__(self, rows: list[dict], backup_column: bool = True) -> None:
        self.client = Client(rows)
        self.enabled, self.backup_column, self.selected = True, backup_column, ""
        client, stored = self.client, self

        class Select:
            def __getattr__(self, name):
                return lambda *args, **kwargs: self

            def execute(self):
                if fix.BACKUP_COLUMN in stored.selected and not stored.backup_column:
                    raise RuntimeError("column signal_outcomes.before_day_fix does not exist")
                wanted = [c.strip() for c in stored.selected.split(",")]
                return type("R", (), {"data": [{c: r[c] for c in wanted} for r in client.rows.values()]})()

        table = client.table

        def with_select(name):
            both = table(name)
            both.select = lambda columns: setattr(stored, "selected", columns) or Select()
            return both

        client.table = with_select

    def load_closes_from(self, symbol, timeframe, start):
        return [bar for bar in BARS if bar[0] >= start]

    def load_active_tickers(self):
        return [Ticker(symbol=f"N{n}") for n in range(MIN_NAMES)]


class Provider:
    """The price source, which is asked for the index and nothing else."""

    def __init__(self, index: bool) -> None:
        self.index, self.asked = index, []

    def fetch_ohlcv(self, symbol, timeframe, lookback_days):
        self.asked.append((symbol, timeframe, lookback_days))
        if not self.index:
            raise RuntimeError("no prices")
        return [Candle(symbol=symbol, timeframe=timeframe, candle_time=at, open=c, high=c, low=c, close=c * 2, adjusted_close=c, volume=1.0, source="test") for at, c in BARS]


def run_main(monkeypatch, stored: Stored, step: list[str], index: bool = True) -> Provider:
    provider = Provider(index)
    monkeypatch.setattr(fix, "load_settings", lambda: type("S", (), {"default_timeframe": "1h", "market_data_provider": "test"})())
    monkeypatch.setattr(fix, "SupabaseRepository", lambda _settings: stored)
    monkeypatch.setattr(fix, "create_provider", lambda _name: provider)
    fix.main(step)
    return provider


@pytest.mark.parametrize("step", [["report"], ["write", "--expect", "1"]])
def test_a_run_asks_the_price_source_once_for_the_index_as_the_nightly_job_does(monkeypatch, step) -> None:
    provider = run_main(monkeypatch, Stored(saved_rows()), step)
    # One request: the fund, the job's own timeframe, the nightly window of 125 days and the 5 the job adds.
    assert provider.asked == [("QQQ", "1h", 130)]


def test_a_result_older_than_that_one_request_is_left_with_no_index_price() -> None:
    from workers.stock_scanner.outcome_job import load_index

    class Recent:
        def fetch_ohlcv(self, symbol, timeframe, lookback_days):
            return [Candle(symbol=symbol, timeframe=timeframe, candle_time=at, open=c, high=c, low=c, close=c, adjusted_close=c, volume=1.0, source="test")
                    for at, c in BARS if at >= ny("2026-12-28", "09:30")]

    index = load_index(Recent(), "1h", ny("2026-12-28", "09:30"), NOW)
    recent = Yardsticks({f"N{n}": CloseSeries.build(BARS) for n in range(MIN_NAMES)}, index, HORIZON_DAYS)
    found, changes = fix.settle(fix.findings(saved_rows(), {"N0": BARS}), recent, {"N0": BARS})
    assert changes == {} and [f.kind for f in found if f.row["id"] == "late-day"] == [fix.NO_INDEX]


def test_the_report_step_writes_nothing_and_names_no_share(monkeypatch, capsys) -> None:
    stored = Stored(saved_rows())
    before = {row_id: dict(r) for row_id, r in stored.client.rows.items()}
    run_main(monkeypatch, stored, ["report"])
    assert stored.client.updates == 0 and stored.client.rows == before
    assert fix.BACKUP_COLUMN not in stored.selected  # it runs before migration 145 is applied
    said = capsys.readouterr().out
    assert "Of 1 results for the wrong day, the write would change 1 in 1 rows and leave 0.0% of them." in said
    assert "Report only: nothing was written. To write, pass --expect 1." in said
    assert "N0" not in said


def test_when_the_index_cannot_be_read_the_report_says_so_and_what_share_is_left(monkeypatch, capsys) -> None:
    stored = Stored(saved_rows())
    run_main(monkeypatch, stored, ["report"], index=False)
    said = capsys.readouterr().out
    assert "QQQ's prices were not read this run" in said
    assert "Of 1 results for the wrong day, the write would change 0 in 0 rows and leave 100.0% of them." in said
    # And the write, asked to change that 0, changes and keeps nothing.
    run_main(monkeypatch, stored, ["write", "--expect", "0"], index=False)
    assert stored.client.updates == 0


def test_the_write_step_stops_without_the_reports_number_or_the_backup_column(monkeypatch) -> None:
    stored = Stored(saved_rows())
    with pytest.raises(SystemExit, match="needs --expect"):
        run_main(monkeypatch, stored, ["write"])
    with pytest.raises(SystemExit, match="The report said 5 results and this run would change 1"):
        run_main(monkeypatch, stored, ["write", "--expect", "5"])
    assert stored.client.updates == 0

    unmigrated = Stored(saved_rows(), backup_column=False)
    with pytest.raises(SystemExit, match="migration 145"):
        run_main(monkeypatch, unmigrated, ["write", "--expect", "1"])
    assert unmigrated.client.updates == 0


def test_the_write_step_run_twice_ends_where_the_first_run_did(monkeypatch, capsys) -> None:
    stored = Stored(saved_rows())
    run_main(monkeypatch, stored, ["write", "--expect", "1"])
    assert "Kept the figures of 1 rows as they were. Changed 1 results in 1 rows." in capsys.readouterr().out
    once = {row_id: dict(r) for row_id, r in stored.client.rows.items()}
    # The number is now 0: the old number is refused, and 0 changes nothing.
    with pytest.raises(SystemExit, match="this run would change 0"):
        run_main(monkeypatch, stored, ["write", "--expect", "1"])
    run_main(monkeypatch, stored, ["write", "--expect", "0"])
    assert stored.client.rows == once
    assert "Kept the figures of 0 rows as they were. Changed 0 results in 0 rows." in capsys.readouterr().out


def test_a_failure_is_one_line_with_no_traceback(monkeypatch) -> None:
    def broken(_settings):
        raise RuntimeError("row 3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c refused")

    monkeypatch.setattr(fix, "load_settings", lambda: None)
    monkeypatch.setattr(fix, "SupabaseRepository", broken)
    monkeypatch.setattr("sys.argv", ["outcome_day_fix", "report"])
    with pytest.raises(SystemExit) as stopped:
        fix.run()
    # One line, through the same filter the nightly job's failures go through: an id is withheld.
    assert str(stopped.value) == "Outcome day fix failed: RuntimeError: row <id> refused"
