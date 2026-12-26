"""A setup's result is read at its own hour on the Nth day its exchange trades, never by counting hourly prices."""

from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest

from tests.test_signal_engine import settings
from tests.trading_bars import bar_times
from workers.stock_scanner.models import Candle
from workers.stock_scanner.outcome_baseline import MIN_NAMES, CloseSeries, Yardsticks
from workers.stock_scanner.outcome_days import HORIZON_DAYS, price_time_on_day
from workers.stock_scanner.outcome_job import HORIZONS_BARS, label_outcomes, older_yardstick_records, outcome_records, saved_by_key

NEW_YORK = ZoneInfo("America/New_York")
SYDNEY = ZoneInfo("Australia/Sydney")
# The two days since June that closed early, each with four hourly prices and not seven.
EARLY = {"2026-11-27": 4, "2026-12-24": 4}


def ny(day: str, clock: str) -> datetime:
    """A New York wall-clock time, as the UTC instant the candles are stored at."""
    return datetime.fromisoformat(f"{day}T{clock}").replace(tzinfo=NEW_YORK).astimezone(timezone.utc)


def december() -> list[datetime]:
    """Every hourly bar from Thursday 17 December 2026 to the year's end: 24 December closes early, the 25th is shut."""
    return bar_times(ny("2026-12-17", "09:30"), 400, bars_on=EARLY)[:60]


def november() -> list[datetime]:
    """From Friday 20 November 2026: Thanksgiving on the 26th is shut and the 27th closes early."""
    return bar_times(ny("2026-11-20", "09:30"), 400, bars_on=EARLY)[:46]


def test_the_sample_days_are_the_real_ones() -> None:
    days = sorted({at.astimezone(NEW_YORK).date().isoformat() for at in december()})
    assert days == ["2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-28", "2026-12-29", "2026-12-30"]
    assert [at.astimezone(NEW_YORK).strftime("%H:%M") for at in december() if at.astimezone(NEW_YORK).day == 24] == ["09:30", "10:30", "11:30", "12:30"]
    assert "2026-11-26" not in {at.astimezone(NEW_YORK).date().isoformat() for at in november()}


@pytest.mark.parametrize(
    ("flagged", "days", "read_from", "the_old_count_read"),
    [
        # Flagged late on the 23rd: a day on is the 24th, which closed at 1pm, so its last price. Seven prices on is the 28th.
        (ny("2026-12-23", "15:30"), 1, ny("2026-12-24", "12:30"), ny("2026-12-28", "11:30")),
        (ny("2026-12-23", "13:30"), 1, ny("2026-12-24", "12:30"), ny("2026-12-28", "09:30")),
        # Flagged before 1pm: the 24th has that hour, and the old count agreed.
        (ny("2026-12-23", "12:30"), 1, ny("2026-12-24", "12:30"), ny("2026-12-24", "12:30")),
        # Five days from the 17th is the 24th itself.
        (ny("2026-12-17", "15:30"), 5, ny("2026-12-24", "12:30"), ny("2026-12-28", "11:30")),
        # Five days across the early close: the right day either way, but the old count was three hours late.
        (ny("2026-12-22", "09:30"), 5, ny("2026-12-30", "09:30"), ny("2026-12-30", "12:30")),
    ],
)
def test_christmas_eve_2026_cannot_push_a_result_a_day_late(flagged, days, read_from, the_old_count_read) -> None:
    times = december()
    assert price_time_on_day(times, "NVDA", flagged, days) == read_from
    assert times[times.index(flagged) + 7 * days] == the_old_count_read


@pytest.mark.parametrize(
    ("flagged", "days", "read_from", "the_old_count_read"),
    [
        # A day on from Wednesday the 25th is Friday the 27th: Thanksgiving is not a trading day.
        (ny("2026-11-25", "14:30"), 1, ny("2026-11-27", "12:30"), ny("2026-11-30", "10:30")),
        (ny("2026-11-25", "10:30"), 1, ny("2026-11-27", "10:30"), ny("2026-11-27", "10:30")),
        (ny("2026-11-20", "09:30"), 5, ny("2026-11-30", "09:30"), ny("2026-11-30", "12:30")),
        (ny("2026-11-20", "15:30"), 5, ny("2026-11-30", "15:30"), ny("2026-12-01", "11:30")),
    ],
)
def test_the_friday_after_thanksgiving_2026_cannot_either(flagged, days, read_from, the_old_count_read) -> None:
    times = november()
    assert price_time_on_day(times, "NVDA", flagged, days) == read_from
    assert times[times.index(flagged) + 7 * days] == the_old_count_read


def test_nothing_is_read_until_that_hour_has_a_price_at_or_after_it() -> None:
    flagged = ny("2026-12-23", "15:30")
    times = december()
    # At 1pm on the 24th the day could still be trading: its 12:30 price is not yet taken for its close.
    assert price_time_on_day([at for at in times if at <= ny("2026-12-24", "12:30")], "NVDA", flagged, 1) is None
    # The first price of the 28th shows the 24th ended at 12:30.
    assert price_time_on_day([at for at in times if at <= ny("2026-12-28", "09:30")], "NVDA", flagged, 1) == ny("2026-12-24", "12:30")
    assert price_time_on_day([], "NVDA", flagged, 1) is None


def test_a_day_with_no_price_gives_no_result_never_another_days() -> None:
    without_the_24th = [at for at in december() if at.astimezone(NEW_YORK).day != 24]
    assert price_time_on_day(without_the_24th, "NVDA", ny("2026-12-23", "15:30"), 1) is None


def test_a_lost_hour_is_read_from_the_same_day() -> None:
    times = december()
    lost = [at for at in times if at != ny("2026-12-22", "11:30")]
    assert price_time_on_day(lost, "NVDA", ny("2026-12-21", "11:30"), 1) == ny("2026-12-22", "10:30")
    # The day's first hour is lost: its next price, not the day before's close.
    lost_first = [at for at in times if at != ny("2026-12-22", "09:30")]
    assert price_time_on_day(lost_first, "NVDA", ny("2026-12-21", "09:30"), 1) == ny("2026-12-22", "10:30")


def test_the_hour_is_the_exchanges_own_when_the_clocks_change() -> None:
    # New York's clocks went back on Sunday 1 November 2026: 3:30pm is 19:30 UTC on the Friday and 20:30 on the Monday.
    times = bar_times(ny("2026-10-30", "09:30"), 21)
    flagged = datetime(2026, 10, 30, 19, 30, tzinfo=timezone.utc)
    assert price_time_on_day(times, "NVDA", flagged, 1) == datetime(2026, 11, 2, 20, 30, tzinfo=timezone.utc)


def test_an_australian_share_goes_by_the_asx_calendar_and_sydneys_clock() -> None:
    # Friday 3 July 2026 is a holiday in New York and an ordinary day in Sydney.
    opened = datetime.fromisoformat("2026-07-02T10:00").replace(tzinfo=SYDNEY).astimezone(timezone.utc)
    times = bar_times(opened, 21, symbol="CBA.AX")
    assert price_time_on_day(times, "CBA.AX", opened, 1) == datetime.fromisoformat("2026-07-03T10:00").replace(tzinfo=SYDNEY)
    assert price_time_on_day(times, "CBA.AX", opened, 2) == datetime.fromisoformat("2026-07-06T10:00").replace(tzinfo=SYDNEY)


def test_a_day_outside_the_calendar_is_not_guessed() -> None:
    before = datetime(2025, 12, 30, 15, 0, tzinfo=timezone.utc)
    assert price_time_on_day([before + timedelta(hours=n) for n in range(200)], "NVDA", before, 1) is None


class Repo:
    def __init__(self, signals: list[dict], candles: list[Candle], saved: list[dict] | None = None) -> None:
        self.signals, self.candles, self.saved = signals, candles, saved or []

    def load_saved_outcomes(self, since):
        return self.saved

    def load_signals_for_outcomes(self, since, statuses, timeframe):
        return self.signals

    def load_candles_from(self, symbol, timeframe, start):
        return [c for c in self.candles if c.candle_time >= start]


def candles(times: list[datetime]) -> list[Candle]:
    """One a bar, each a dollar above the last from 100, so a result names the bar it was read from."""
    return [
        Candle(symbol="NVDA", timeframe="1h", candle_time=at, open=100.0 + n, high=100.0 + n, low=100.0 + n, close=100.0 + n,
               adjusted_close=100.0 + n, volume=1.0, source="test")
        for n, at in enumerate(times)
    ]


def signal(at: datetime) -> dict:
    return {"symbol": "NVDA", "candle_time": at.isoformat(), "signal_type": "t", "signal_status": "strong_setup", "signal_score": 80}


def test_the_nightly_job_saves_the_close_of_the_early_day_not_the_next_days_price() -> None:
    times = december()
    flagged = ny("2026-12-23", "15:30")
    entry, close_of_the_24th = 100.0 + times.index(flagged), 100.0 + times.index(ny("2026-12-24", "12:30"))
    outcomes, _ = label_outcomes(Repo([signal(flagged)], candles(times)), settings(), now=ny("2026-12-31", "09:00"))
    assert outcomes[0].return_1d == pytest.approx((close_of_the_24th - entry) / entry * 100)
    assert outcomes[0].return_5d is None  # five days on is 31 December, which has no price yet
    # The row names the results read by the calendar: the one-day one, and not those still to come.
    assert outcomes[0].sample_horizon_bars == {**HORIZONS_BARS, "by_day": ["1d"]}


def test_a_five_day_result_across_the_early_close_is_followed_up_from_the_right_hour() -> None:
    times = december()
    flagged = ny("2026-12-22", "09:30")
    entry, same_hour = 100.0 + times.index(flagged), 100.0 + times.index(ny("2026-12-30", "09:30"))
    outcomes, followups = label_outcomes(Repo([signal(flagged)], candles(times)), settings(), now=ny("2026-12-31", "09:00"))
    assert outcomes[0].return_5d == pytest.approx((same_hour - entry) / entry * 100)
    assert len(followups) == 1


def test_the_yardsticks_are_measured_to_the_same_hour_as_the_result() -> None:
    times = december()
    flagged = ny("2026-12-23", "15:30")
    at_start, at_close = times.index(flagged), times.index(ny("2026-12-24", "12:30"))
    # Every scanned name rose 4% by the close of the 24th and 30% by the 28th; the index 2% and 50%.
    def moved(by_close: float, later: float) -> CloseSeries:
        return CloseSeries.build((at, 100.0 if n <= at_start else 100.0 + by_close if n <= at_close else 100.0 + later) for n, at in enumerate(times))

    names = {f"N{n}": moved(4.0, 30.0) for n in range(MIN_NAMES)}
    fields = Yardsticks(names, moved(2.0, 50.0), HORIZON_DAYS).fields("N0", flagged)
    assert fields["scan_return_1d"] == pytest.approx(4.0)
    assert fields["index_return_1d"] == pytest.approx(2.0)
    # A name that is no longer scanned is still measured over its own hours, when its closes are handed in.
    assert Yardsticks(names, None, HORIZON_DAYS).fields("GONE", flagged)["scan_return_1d"] is None
    assert Yardsticks(names, None, HORIZON_DAYS).fields("GONE", flagged, moved(9.0, 9.0))["scan_return_1d"] == pytest.approx(4.0)


def stored(at: datetime, **figures) -> dict:
    """A row of signal_outcomes as saved before the day fix: no result in it is named as read by the calendar."""
    return {"symbol": "NVDA", "signal_candle_time": at.isoformat(), "signal_type": "t", "signal_status": "strong_setup",
            "sample_horizon_bars": dict(HORIZONS_BARS), **figures}


def test_a_figure_already_saved_is_written_back_exactly_and_only_an_empty_one_is_read() -> None:
    times = december()
    flagged = ny("2026-12-17", "15:30")
    entry = 100.0 + times.index(flagged)
    # Saved the old way: a one-day figure, and a five-day one that was read from the 28th, a day late.
    saved = [stored(flagged, return_1d=1.2345678901234, return_5d=66.6, return_20d=None, return_60d=None)]
    outcomes, _ = label_outcomes(Repo([signal(flagged)], candles(times), saved), settings(), now=ny("2026-12-31", "09:00"))
    record = outcomes[0].to_record()
    assert (record["return_1d"], record["return_5d"]) == (1.2345678901234, 66.6)
    # Neither is named as read by the calendar, and the marker is the saved one, unchanged.
    assert record["sample_horizon_bars"] == HORIZONS_BARS
    # With nothing saved, the same five days are read from the close of the 24th.
    fresh, _ = label_outcomes(Repo([signal(flagged)], candles(times)), settings(), now=ny("2026-12-31", "09:00"))
    assert fresh[0].return_5d == pytest.approx((100.0 + times.index(ny("2026-12-24", "12:30")) - entry) / entry * 100)
    assert fresh[0].sample_horizon_bars == {**HORIZONS_BARS, "by_day": ["1d", "5d"]}


def test_a_result_that_fills_in_later_is_read_by_the_calendar_beside_the_ones_that_stand() -> None:
    times = december()
    flagged = ny("2026-12-22", "09:30")
    entry = 100.0 + times.index(flagged)
    saved = [stored(flagged, return_1d=0.5, return_5d=None, return_20d=None, return_60d=None)]
    outcomes, _ = label_outcomes(Repo([signal(flagged)], candles(times), saved), settings(), now=ny("2026-12-31", "09:00"))
    assert outcomes[0].return_1d == 0.5
    assert outcomes[0].return_5d == pytest.approx((100.0 + times.index(ny("2026-12-30", "09:30")) - entry) / entry * 100)
    assert outcomes[0].sample_horizon_bars == {**HORIZONS_BARS, "by_day": ["5d"]}


def names_moving(at_start: int, times: list[datetime]) -> dict[str, CloseSeries]:
    """Thirty names that each gain 1% of their starting price every bar after the setup's, so a yardstick says how many bars it ran."""
    return {f"N{n}": CloseSeries.build((at, 100.0 + max(0, i - at_start)) for i, at in enumerate(times)) for n in range(MIN_NAMES)}


def test_a_saved_yardstick_is_never_changed_and_an_empty_one_is_measured_over_its_results_own_hours() -> None:
    times = december()
    flagged = ny("2026-12-17", "15:30")
    at_start = times.index(flagged)
    yardsticks = Yardsticks(names_moving(at_start, times), CloseSeries.build((at, 200.0 + 2 * max(0, i - at_start)) for i, at in enumerate(times)), HORIZON_DAYS)
    key = {"symbol": "N0", "signal_candle_time": flagged.isoformat(), "signal_type": "t", "signal_status": "strong_setup"}
    # Saved before the fix: one-day with both yardsticks, five-day with its scan average but no index price that night.
    row = {**key, "sample_horizon_bars": dict(HORIZONS_BARS), "return_1d": 1.0, "scan_return_1d": 9.99, "index_return_1d": 8.88,
           "return_5d": 2.0, "scan_return_5d": 7.77, "index_return_5d": None, "return_20d": None, "return_60d": None}
    from workers.stock_scanner.outcome_engine import OutcomeResult
    outcome = OutcomeResult(symbol="N0", signal_candle_time=flagged, signal_type="t", signal_status="strong_setup", signal_score=80,
                            return_1d=1.0, return_5d=2.0, return_20d=None, return_60d=None, max_upside_pct=0, max_drawdown_pct=0,
                            sample_horizon_bars=dict(HORIZONS_BARS), entry_price=100.0)
    record = outcome_records([outcome], yardsticks, saved_by_key([row]))[0]
    assert (record["scan_return_1d"], record["index_return_1d"], record["scan_return_5d"]) == (9.99, 8.88, 7.77)
    # The five-day result was read 35 bars on, so its missing index price is measured over those 35 bars, not to the 24th.
    assert record["index_return_5d"] == pytest.approx(35.0)
    assert times[at_start + 35] == ny("2026-12-28", "11:30")
    # The same result, named as read by the calendar, is measured to the close of the 24th.
    by_day = {**row, "sample_horizon_bars": {**HORIZONS_BARS, "by_day": ["5d"]}}
    outcome_by_day = OutcomeResult(**{**outcome.__dict__, "sample_horizon_bars": by_day["sample_horizon_bars"]})
    assert outcome_records([outcome_by_day], yardsticks, saved_by_key([by_day]))[0]["index_return_5d"] == pytest.approx(float(times.index(ny("2026-12-24", "12:30")) - at_start))
    # An outcome whose signal is pruned goes the same way: the saved ones stay, the empty one is added.
    older = older_yardstick_records([{**row, "signal_score": 80}], yardsticks)[0]
    assert (older["scan_return_1d"], older["index_return_1d"], older["scan_return_5d"], older["index_return_5d"]) == (9.99, 8.88, 7.77, pytest.approx(35.0))
    assert not [name for name in older if name.startswith("return_") or name == "sample_horizon_bars"]


# --- The merge alone changes nothing already saved -------------------------------------------------------------------

from types import SimpleNamespace  # noqa: E402

from workers.stock_scanner import outcome_job  # noqa: E402
from workers.stock_scanner.supabase_repo import SupabaseRepository  # noqa: E402

FIGURES = [f"{kind}_{h}" for h in HORIZON_DAYS for kind in ("return", "scan_return", "index_return")]


class Night:
    """The database behind one nightly run: signals, prices, what is saved, and every row the run writes."""

    enabled = True

    def __init__(self, flagged: list[datetime], saved: list[dict], read_fails: bool = False) -> None:
        self.times = december()
        self.signals = [signal(at) for at in flagged]
        self.saved, self.read_fails, self.written, self.status = saved, read_fails, [], ""

    def create_run(self, job_name, timeframe):
        return "run"

    def finish_run(self, run_id, **kwargs):
        self.status = kwargs["status"]

    def load_saved_outcomes(self, since):
        if self.read_fails:
            raise RuntimeError("database away")
        return self.saved

    def load_signals_for_outcomes(self, since, statuses, timeframe):
        return self.signals

    def load_candles_from(self, symbol, timeframe, start):
        return [c for c in candles(self.times) if c.candle_time >= start]

    def load_active_tickers(self):
        return [SimpleNamespace(symbol=f"N{n}") for n in range(MIN_NAMES)] + [SimpleNamespace(symbol="NVDA")]

    def load_closes_from(self, symbol, timeframe, start):
        return [(at, 100.0 + n) for n, at in enumerate(self.times) if at >= start]

    def save_signal_outcomes(self, records):
        self.written += records
        return len(records)

    def followup_already_sent(self, *_):
        return True


def run_night(monkeypatch, night: Night) -> None:
    index = [c for c in candles(night.times)]
    monkeypatch.delenv("OUTCOME_LOOKBACK_DAYS", raising=False)
    monkeypatch.setattr(outcome_job, "load_settings", lambda: settings())
    monkeypatch.setattr(outcome_job, "SupabaseRepository", lambda _settings: night)
    monkeypatch.setattr(outcome_job, "create_provider", lambda _name: SimpleNamespace(fetch_ohlcv=lambda *_args: index))
    for step in ("label_calls", "label_pretend_buys", "label_levels"):
        monkeypatch.setattr(outcome_job, step, lambda _client: 0)
    outcome_job.main()


# Three rows as the job saved them before the fix, each with a result the calendar reads differently:
# one a day late, one hours late, and one with no index price on the night it was saved.
A_DAY_LATE, HOURS_LATE, NO_INDEX_YET = ny("2026-12-17", "15:30"), ny("2026-12-22", "09:30"), ny("2026-12-23", "15:30")


def saved_before_the_fix(extra: dict | None = None) -> list[dict]:
    def row(at: datetime, **figures) -> dict:
        return {**stored(at, **{name: None for name in FIGURES}), **figures, **(extra or {})}

    return [
        row(A_DAY_LATE, return_1d=0.111111111111111, scan_return_1d=0.222, index_return_1d=0.333, return_5d=55.5, scan_return_5d=44.4, index_return_5d=33.3),
        row(HOURS_LATE, return_1d=1.5, scan_return_1d=1.25, index_return_1d=1.125, return_5d=7.7, scan_return_5d=6.6, index_return_5d=5.5),
        row(NO_INDEX_YET, return_1d=9.9, scan_return_1d=8.8, index_return_1d=None),
    ]


def changed_figures(night: Night) -> dict:
    """Every saved figure the run wrote back as anything else, by setup and figure."""
    before = {parse(row["signal_candle_time"]): row for row in night.saved}
    return {
        (written["signal_candle_time"], name): (before[parse(written["signal_candle_time"])][name], written[name])
        for written in night.written for name in FIGURES
        if before[parse(written["signal_candle_time"])][name] is not None and written[name] != before[parse(written["signal_candle_time"])][name]
    }


def parse(text: str) -> datetime:
    return datetime.fromisoformat(text)


@pytest.mark.parametrize("migration_145", [False, True])
def test_a_nightly_run_on_the_merged_code_changes_no_saved_figure_with_or_without_migration_145(monkeypatch, migration_145) -> None:
    # With 145 applied and no write, every row carries an empty before_day_fix: the job neither reads nor writes it.
    night = Night([A_DAY_LATE, HOURS_LATE, NO_INDEX_YET], saved_before_the_fix({"before_day_fix": None} if migration_145 else None))
    run_night(monkeypatch, night)
    assert night.status == "success" and len(night.written) == 3
    assert changed_figures(night) == {}
    assert not [name for written in night.written for name in written if name == "before_day_fix"]
    # The markers of the two rows with nothing new are written back as saved.
    by_time = {parse(written["signal_candle_time"]): written for written in night.written}
    assert by_time[A_DAY_LATE]["sample_horizon_bars"] == HORIZONS_BARS and by_time[HOURS_LATE]["sample_horizon_bars"] == HORIZONS_BARS
    # What it does add: the index price that was missing, over the seven bars that result was read over (to the 28th).
    start = night.times.index(NO_INDEX_YET)
    assert by_time[NO_INDEX_YET]["index_return_1d"] == pytest.approx(7 / (100.0 + start) * 100, abs=0.001)
    # Every row in the batch has the same columns, so the upsert cannot blank one a row leaves out.
    assert len({tuple(sorted(written)) for written in night.written}) == 1


def test_a_failed_read_of_the_saved_rows_fails_the_run_before_anything_is_written(monkeypatch) -> None:
    night = Night([A_DAY_LATE, HOURS_LATE], saved_before_the_fix(), read_fails=True)
    with pytest.raises(SystemExit):
        run_night(monkeypatch, night)
    assert night.status == "failed" and night.written == []


def test_the_read_of_saved_rows_never_names_the_backup_column() -> None:
    asked: list[str] = []

    class Table:
        def select(self, columns):
            asked.append(columns)
            return self

        def __getattr__(self, name):
            return lambda *args, **kwargs: self

        def execute(self):
            return SimpleNamespace(data=[])

    repo = SupabaseRepository.__new__(SupabaseRepository)
    repo.client = SimpleNamespace(table=lambda name: Table())
    assert repo.load_saved_outcomes(ny("2026-12-01", "09:30")) == []
    assert asked and "before_day_fix" not in asked[0] and "return_60d" in asked[0] and "index_return_60d" in asked[0]


def test_a_result_read_by_the_calendar_is_put_right_when_its_prices_are_corrected_and_an_old_one_is_not(monkeypatch) -> None:
    """Two nights around a 10-for-1 split whose older prices are adjusted a night late."""
    flagged = ny("2026-12-21", "09:30")

    class SplitNight(Night):
        adjusted = False

        def load_candles_from(self, symbol, timeframe, start):
            # Night one: prices before the 22nd still ten times too high. Night two: adjusted.
            high = 1.0 if self.adjusted else 10.0
            return [
                Candle(symbol="NVDA", timeframe="1h", candle_time=at, open=c, high=c, low=c, close=c, adjusted_close=c, volume=1.0, source="test")
                for at in self.times if at >= start
                for c in [100.0 * (high if at < ny("2026-12-22", "09:30") else 1.0)]
            ]

    first = SplitNight([flagged], [])
    run_night(monkeypatch, first)
    assert first.written[0]["return_1d"] == pytest.approx(-90.0)
    assert first.written[0]["sample_horizon_bars"]["by_day"] == ["1d", "5d"]

    # Night two reads what night one saved, and the prices are now adjusted: the result is read again.
    second = SplitNight([flagged], [dict(first.written[0])])
    second.adjusted = True
    run_night(monkeypatch, second)
    assert second.written[0]["return_1d"] == pytest.approx(0.0)
    assert (second.written[0]["entry_price"], second.written[0]["max_drawdown_pct"]) == (pytest.approx(100.0), pytest.approx(0.0))

    # The same figure saved the old way, before the fix, is not named in the marker and stands.
    old_way = SplitNight([flagged], [{**first.written[0], "sample_horizon_bars": dict(HORIZONS_BARS)}])
    old_way.adjusted = True
    run_night(monkeypatch, old_way)
    assert old_way.written[0]["return_1d"] == pytest.approx(-90.0)
    assert old_way.written[0]["sample_horizon_bars"] == HORIZONS_BARS


def test_a_yardstick_moves_with_a_result_read_by_the_calendar_and_a_read_that_finds_nothing_blanks_nothing() -> None:
    times = december()
    flagged = ny("2026-12-17", "15:30")
    at_start = times.index(flagged)
    scanned = names_moving(at_start, times)
    by_day = {"symbol": "N0", "signal_candle_time": flagged.isoformat(), "signal_type": "t", "signal_status": "strong_setup",
              "sample_horizon_bars": {**HORIZONS_BARS, "by_day": ["1d"]}, "return_1d": 1.0, "scan_return_1d": 9.99, "index_return_1d": 8.88}
    with_index = Yardsticks(scanned, CloseSeries.build((at, 200.0 + 2 * max(0, i - at_start)) for i, at in enumerate(times)), HORIZON_DAYS)
    measured = outcome_job.standing_yardsticks(with_index, "N0", flagged, by_day["sample_horizon_bars"], by_day)
    # Both are measured again, to the same hour on the 18th: 7 bars on.
    assert (measured["scan_return_1d"], measured["index_return_1d"]) == (pytest.approx(7.0), pytest.approx(7.0))
    # An index that has no price for those hours leaves the saved figure where it is.
    short = Yardsticks(scanned, CloseSeries.build([(ny("2026-11-02", "09:30"), 200.0)]), HORIZON_DAYS)
    assert outcome_job.standing_yardsticks(short, "N0", flagged, by_day["sample_horizon_bars"], by_day)["index_return_1d"] == 8.88


# --- A stock that has left the scan ---------------------------------------------------------------------------------

YARDSTICKS = [name for name in FIGURES if not name.startswith("return_")]


class LeftTheScan(Night):
    """NVDA was flagged and is no longer scanned. Its stored prices are still there."""

    def load_active_tickers(self):
        return [ticker for ticker in super().load_active_tickers() if ticker.symbol != "NVDA"]


def test_a_new_result_of_a_stock_that_left_the_scan_gets_the_yardsticks_it_would_have_had_on_it(monkeypatch) -> None:
    scanned, left = Night([HOURS_LATE], []), LeftTheScan([HOURS_LATE], [])
    run_night(monkeypatch, scanned)
    run_night(monkeypatch, left)
    row = left.written[0]
    assert all(row[name] is not None for name in ("scan_return_1d", "index_return_1d", "scan_return_5d", "index_return_5d"))
    # The index by hand: from the setup's own price, 100 + its place in the list, to the 23rd at the same hour, seven prices on.
    start = left.times.index(HOURS_LATE)
    assert row["index_return_1d"] == pytest.approx(7 / (100.0 + start) * 100, abs=0.001)
    assert {name: row[name] for name in FIGURES} == {name: scanned.written[0][name] for name in FIGURES}
    # Its 20 and 60 days are not up, so neither has a yardstick.
    assert row["index_return_20d"] is None and row["index_return_60d"] is None


@pytest.mark.parametrize("marker", [dict(HORIZONS_BARS), {**HORIZONS_BARS, "by_day": ["1d"]}])
def test_a_result_saved_with_no_yardstick_keeps_none_once_its_stock_has_left_the_scan(monkeypatch, marker) -> None:
    saved = {**stored(HOURS_LATE, **{name: None for name in FIGURES}), "return_1d": 1.5, "sample_horizon_bars": marker}
    night = LeftTheScan([HOURS_LATE], [saved])
    run_night(monkeypatch, night)
    row = night.written[0]
    assert row["scan_return_1d"] is None and row["index_return_1d"] is None
    # The five-day result came in tonight, on the same row, and has both.
    assert row["return_5d"] is not None and row["scan_return_5d"] is not None and row["index_return_5d"] is not None


def test_the_yardsticks_a_stock_got_after_leaving_the_scan_stand_the_next_night(monkeypatch) -> None:
    first = LeftTheScan([HOURS_LATE], [])
    run_night(monkeypatch, first)
    second = LeftTheScan([HOURS_LATE], [dict(first.written[0])])
    run_night(monkeypatch, second)
    assert {name: second.written[0][name] for name in YARDSTICKS} == {name: first.written[0][name] for name in YARDSTICKS}


def test_prices_that_cannot_be_read_for_a_stock_that_left_cost_its_yardsticks_and_not_its_result(monkeypatch) -> None:
    class Unread(LeftTheScan):
        def load_closes_from(self, symbol, timeframe, start):
            if symbol == "NVDA":
                raise RuntimeError("database away")
            return super().load_closes_from(symbol, timeframe, start)

    night = Unread([HOURS_LATE], [])
    run_night(monkeypatch, night)
    assert night.status == "success" and night.written[0]["return_1d"] is not None
    assert night.written[0]["index_return_1d"] is None
