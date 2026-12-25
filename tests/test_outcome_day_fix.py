"""The one-off correction of results read a trading day late: what it calls wrong, what it changes, what it keeps."""

from datetime import datetime, timezone

import pytest

from tests.test_outcome_days import december, ny
from workers.stock_scanner import outcome_day_fix as fix
from workers.stock_scanner.outcome_baseline import MIN_NAMES, CloseSeries, Yardsticks
from workers.stock_scanner.outcome_days import HORIZON_DAYS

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
    without_the_24th = [bar for bar in BARS if fix.exchange_day("N0", bar[0]).day != 24]
    saved = row("gap", LATE_DAY, return_1d=(without_the_24th[[at for at, _ in without_the_24th].index(LATE_DAY) + 7][1] - at_bar(LATE_DAY)) / at_bar(LATE_DAY) * 100)
    found = fix.findings([saved], {"N0": without_the_24th})
    assert [f.kind for f in found] == [fix.NO_PRICE]
    assert fix.corrections(found, yardsticks(), {"N0": without_the_24th}) == {}


def test_the_correction_is_the_result_and_its_two_yardsticks_and_nothing_else() -> None:
    found = fix.findings(saved_rows(), {"N0": BARS})
    changes = fix.corrections(found, yardsticks(), {"N0": BARS})
    to_the_close = moved(LATE_DAY, ny("2026-12-24", "12:30"))
    assert set(changes) == {"late-day"}
    assert set(changes["late-day"]) == {"return_1d", "scan_return_1d", "index_return_1d"}
    assert changes["late-day"]["return_1d"] == pytest.approx(to_the_close)
    # Every scanned name and the index moved as the share did, over the same hours.
    assert changes["late-day"]["scan_return_1d"] == pytest.approx(to_the_close, abs=0.001)
    assert changes["late-day"]["index_return_1d"] == pytest.approx(to_the_close, abs=0.001)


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
    found = fix.findings(rows, {"N0": BARS})
    return fix.apply(repo, rows, found, fix.corrections(found, yardsticks(), {"N0": BARS}), NOW)


def test_the_write_keeps_the_old_figures_first_and_changes_only_the_late_day() -> None:
    before = {r["id"]: dict(r) for r in saved_rows()}
    repo = Repo(saved_rows())
    assert run_write(repo) == (3, 1)
    after = repo.client.rows

    # The late day: corrected, with what it was kept beside it.
    assert after["late-day"]["return_1d"] == pytest.approx(moved(LATE_DAY, ny("2026-12-24", "12:30")))
    kept = after["late-day"][fix.BACKUP_COLUMN]
    assert kept["kept_at"] == NOW.isoformat()
    assert kept["figures"] == {**{name: before["late-day"][name] for name in fix.FIGURES}, "sample_horizon_bars": before["late-day"]["sample_horizon_bars"]}
    assert (kept["figures"]["return_1d"], kept["figures"]["scan_return_1d"], kept["figures"]["index_return_1d"]) == (before["late-day"]["return_1d"], 7.0, 8.0)

    # The right day at another hour, and the one nothing explains: kept, and not one figure changed.
    for row_id in ("late-hours", "odd"):
        assert after[row_id][fix.BACKUP_COLUMN]["figures"]["return_1d"] == before[row_id]["return_1d"]
        assert {name: after[row_id][name] for name in fix.FIGURES} == {name: before[row_id][name] for name in fix.FIGURES}
    # The one that was right all along is not touched at all.
    assert after["on-time"] == before["on-time"]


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
    found = fix.findings(rows, {"N0": BARS})
    changes = fix.corrections(found, yardsticks(), {"N0": BARS})
    run_write(repo)
    first = dict(repo.client.rows["late-day"][fix.BACKUP_COLUMN])
    fix.apply(repo, rows, found, changes, datetime(2027, 1, 1, tzinfo=timezone.utc))
    assert repo.client.rows["late-day"][fix.BACKUP_COLUMN] == first


def test_the_report_counts_each_kind_for_each_result_length() -> None:
    rows = saved_rows()
    lines = fix.totals(rows, fix.findings(rows, {"N0": BARS}))
    assert lines[0].startswith("1d: 4 saved. Wrong day, to be corrected: 1 (25.0%), typical error ")
    assert "Not reproduced, left: 1." in lines[0]
    assert lines[1].startswith("5d: 1 saved. Wrong day, to be corrected: 0 (0.0%). Right day, other hour, kept and left: 1.")
    assert lines[3].startswith("60d: 0 saved. Wrong day, to be corrected: 0 (n/a).")


def test_the_report_file_has_a_line_for_each_result_found(tmp_path) -> None:
    rows = saved_rows()
    found = fix.findings(rows, {"N0": BARS})
    path = tmp_path / "rows.csv"
    fix.write_rows(str(path), found, fix.corrections(found, yardsticks(), {"N0": BARS}))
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


def run_main(monkeypatch, stored: Stored, step: list[str], index: bool = True) -> None:
    monkeypatch.setattr(fix, "load_settings", lambda: type("S", (), {"default_timeframe": "1h", "market_data_provider": "test"})())
    monkeypatch.setattr(fix, "SupabaseRepository", lambda _settings: stored)
    monkeypatch.setattr(fix, "create_provider", lambda _name: None)
    monkeypatch.setattr(fix, "load_yardsticks", lambda *_args: yardsticks(index))
    fix.main(step)


def test_the_report_step_writes_nothing(monkeypatch, capsys, tmp_path) -> None:
    stored = Stored(saved_rows())
    before = {row_id: dict(r) for row_id, r in stored.client.rows.items()}
    run_main(monkeypatch, stored, ["report", "--out", str(tmp_path / "rows.csv")])
    assert stored.client.updates == 0 and stored.client.rows == before
    assert fix.BACKUP_COLUMN not in stored.selected  # it runs before migration 145 is applied
    said = capsys.readouterr().out
    assert "Report only: nothing was written. The write step would change 1 results in 1 rows." in said


def test_the_write_step_stops_without_the_index_or_the_backup_column(monkeypatch) -> None:
    stored = Stored(saved_rows())
    with pytest.raises(SystemExit, match="index was not read"):
        run_main(monkeypatch, stored, ["write"], index=False)
    assert stored.client.updates == 0

    unmigrated = Stored(saved_rows(), backup_column=False)
    with pytest.raises(SystemExit, match="migration 145"):
        run_main(monkeypatch, unmigrated, ["write"])
    assert unmigrated.client.updates == 0


def test_the_write_step_run_twice_ends_where_the_first_run_did(monkeypatch, capsys) -> None:
    stored = Stored(saved_rows())
    run_main(monkeypatch, stored, ["write"])
    assert "Kept the figures of 3 rows as they were. Changed 1 results in 1 rows." in capsys.readouterr().out
    once = {row_id: dict(r) for row_id, r in stored.client.rows.items()}
    run_main(monkeypatch, stored, ["write"])
    assert stored.client.rows == once
    assert "Kept the figures of 0 rows as they were. Changed 0 results in 0 rows." in capsys.readouterr().out
