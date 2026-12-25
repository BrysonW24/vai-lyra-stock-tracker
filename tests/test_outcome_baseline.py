from datetime import datetime, timedelta, timezone

import pytest

from workers.stock_scanner.models import Candle, Ticker
from workers.stock_scanner.outcome_baseline import MIN_NAMES, CloseSeries, Yardsticks, is_us_name
from workers.stock_scanner.outcome_engine import OutcomeResult
from workers.stock_scanner.outcome_days import HORIZON_DAYS
from workers.stock_scanner.outcome_job import HORIZONS_BARS, load_yardsticks, older_yardstick_records, outcome_records
from workers.stock_scanner.supabase_repo import SupabaseRepository
from tests.test_signal_engine import settings
from tests.trading_bars import bar_times

START = datetime(2026, 7, 1, 14, 0, tzinfo=timezone.utc)


def series(closes: list[float | None], start: datetime = START) -> CloseSeries:
    """Closes at the hours an exchange trades, seven to a day: the 8th is the first one's hour, a trading day on."""
    return CloseSeries.build(zip(bar_times(start, len(closes)), closes))


def outcome(symbol: str = "N0", at: datetime = START) -> OutcomeResult:
    return OutcomeResult(
        symbol=symbol, signal_candle_time=at, signal_type="t", signal_status="strong_setup", signal_score=80,
        return_1d=1.0, return_5d=None, return_20d=None, return_60d=None, max_upside_pct=0, max_drawdown_pct=0,
        sample_horizon_bars=HORIZONS_BARS, entry_price=100.0,
    )


def scan(moves: list[float]) -> dict[str, CloseSeries]:
    """One name per move: 100 at the start, 100 + move at the same hour a trading day on, and eight bars in all."""
    return {f"N{i}": series([100.0] * 7 + [100.0 + move]) for i, move in enumerate(moves)}


def baseline_records(outcomes, names, index, horizons):
    return outcome_records(outcomes, Yardsticks(names, index, horizons))


def test_the_yardstick_is_the_average_scanned_name_over_the_setups_own_bars() -> None:
    names = scan([10.0] * (MIN_NAMES // 2) + [-4.0] * (MIN_NAMES // 2))
    index = series([200.0] * 7 + [204.0])

    record = baseline_records([outcome()], names, index, HORIZON_DAYS)[0]

    assert record["scan_return_1d"] == pytest.approx(3.0)
    assert record["index_return_1d"] == pytest.approx(2.0)
    # The 5-day bar has not happened, so it has no yardstick either: never one from a shorter window.
    assert record["scan_return_5d"] is None
    assert record["index_return_5d"] is None
    assert record["return_1d"] == 1.0  # the label itself is untouched


def test_too_few_names_is_not_an_average() -> None:
    record = baseline_records([outcome()], scan([5.0] * (MIN_NAMES - 1)), None, HORIZON_DAYS)[0]
    assert record["scan_return_1d"] is None


def test_without_an_index_its_fields_are_left_out_so_an_upsert_cannot_wipe_them() -> None:
    record = baseline_records([outcome()], scan([5.0] * MIN_NAMES), None, HORIZON_DAYS)[0]
    assert record["scan_return_1d"] == pytest.approx(5.0)
    assert not [key for key in record if key.startswith("index_return_")]


def test_a_split_is_left_out_of_the_average_not_read_as_a_crash() -> None:
    names = scan([5.0] * (MIN_NAMES + 1))
    names["N1"] = series([100.0] * 7 + [10.0])  # 10 for 1
    record = baseline_records([outcome()], names, None, HORIZON_DAYS)[0]
    assert record["scan_return_1d"] == pytest.approx(5.0)


def test_a_setup_that_split_is_compared_with_nothing() -> None:
    names = scan([5.0] * (MIN_NAMES + 1))
    names["N0"] = series([100.0] * 7 + [10.0])
    record = baseline_records([outcome()], names, series([1.0] * 8), HORIZON_DAYS)[0]
    assert record["scan_return_1d"] is None
    assert record["index_return_1d"] is None


def test_a_real_fall_still_counts() -> None:
    names = scan([0.0] * MIN_NAMES)
    names["N1"] = series([100.0] * 7 + [70.0])
    record = baseline_records([outcome()], names, None, HORIZON_DAYS)[0]
    assert record["scan_return_1d"] == pytest.approx(-30.0 / MIN_NAMES, abs=0.001)


def test_names_from_other_markets_are_neither_averaged_nor_compared() -> None:
    assert is_us_name("NVDA") and not is_us_name("CBA.AX")
    names = {**scan([5.0] * MIN_NAMES), "CBA.AX": series([100.0] * 7 + [900.0])}
    records = baseline_records([outcome(), outcome("CBA.AX")], names, None, HORIZON_DAYS)
    assert records[0]["scan_return_1d"] == pytest.approx(5.0)
    assert records[1]["scan_return_1d"] is None


def test_a_missing_bar_uses_the_last_close_but_a_long_gap_has_no_price() -> None:
    gap = series([100.0, None, 104.0])
    assert gap.close_at(START + timedelta(hours=1)) == 100.0
    assert gap.close_at(START + timedelta(days=10)) is None
    assert gap.close_at(START - timedelta(hours=1)) is None


class Repo:
    def __init__(self, names: dict[str, list[float]], broken: bool = False) -> None:
        self.names, self.broken = names, broken

    def load_active_tickers(self):
        if self.broken:
            raise RuntimeError("database away")
        return [Ticker(symbol=symbol) for symbol in self.names]

    def load_closes_from(self, symbol, timeframe, start):
        closes = self.names.get(symbol, [])
        return list(zip(bar_times(START, len(closes)), closes))


class Provider:
    def __init__(self, closes: list[float] | None) -> None:
        self.closes, self.asked = closes, []

    def fetch_ohlcv(self, symbol, timeframe, lookback_days):
        self.asked.append((symbol, timeframe, lookback_days))
        if self.closes is None:
            raise RuntimeError("no prices")
        return [
            Candle(symbol=symbol, timeframe=timeframe, candle_time=at, open=c, high=c, low=c,
                   close=c, adjusted_close=c, volume=1.0, source="test")
            for at, c in zip(bar_times(START, len(self.closes)), self.closes)
        ]


NAMES = {f"N{i}": [100.0] * 7 + [103.0] for i in range(MIN_NAMES)}


def records_from(repo, provider, now=START):
    return outcome_records([outcome()], load_yardsticks(repo, settings(), provider, START, now=now))


def test_the_job_asks_for_an_index_long_enough_to_cover_the_oldest_setup() -> None:
    provider = Provider([50.0] * 7 + [51.0])
    records = records_from(Repo(NAMES), provider, now=START + timedelta(days=30))
    assert records[0]["scan_return_1d"] == pytest.approx(3.0)
    assert records[0]["index_return_1d"] == pytest.approx(2.0)
    assert provider.asked == [("QQQ", settings().default_timeframe, 35)]


@pytest.mark.parametrize("closes", [None, []])
def test_no_index_prices_still_saves_labels_and_the_scan_average(closes) -> None:
    records = records_from(Repo(NAMES), Provider(closes))
    assert records[0]["scan_return_1d"] == pytest.approx(3.0)
    assert "index_return_1d" not in records[0]


def test_a_failed_read_never_costs_the_labels() -> None:
    assert records_from(Repo({}, broken=True), Provider([1.0])) == [outcome().to_record()]


def test_an_outcome_whose_signal_is_pruned_gets_yardsticks_and_keeps_its_returns() -> None:
    row = {"symbol": "N0", "signal_candle_time": START.isoformat(), "signal_type": "t", "signal_status": "strong_setup", "signal_score": 80}
    record = older_yardstick_records([row], Yardsticks(scan([5.0] * MIN_NAMES), None, HORIZON_DAYS))[0]
    assert record["scan_return_1d"] == pytest.approx(5.0)
    # An upsert writes only the columns it is given: no return field may be among them.
    assert not [key for key in record if key.startswith(("return_", "max_", "entry_"))]


class Table:
    """Refuses any column the database does not have, one at a time, as PostgREST does."""

    def __init__(self, missing: tuple[str, ...]) -> None:
        self.missing, self.saved, self.rows = missing, [], []

    def table(self, _name):
        return self

    def upsert(self, rows, **_kwargs):
        self.rows = rows
        return self

    def execute(self):
        for row in self.rows:
            for key in row:
                if key in self.missing:
                    raise RuntimeError(f"Could not find the '{key}' column of 'signal_outcomes' in the schema cache")
        self.saved.extend(self.rows)


YARDSTICKS = tuple(f"{kind}_{h}" for kind in ("scan_return", "index_return") for h in HORIZON_DAYS)


@pytest.mark.parametrize("missing", [(), YARDSTICKS, ("entry_price",), ("entry_price", *YARDSTICKS)])
def test_the_write_leaves_out_only_the_columns_that_are_not_there(missing) -> None:
    repo = SupabaseRepository.__new__(SupabaseRepository)
    repo.client = Table(missing)
    records = baseline_records([outcome()], scan([5.0] * MIN_NAMES), series([1.0] * 8), HORIZON_DAYS)
    assert repo.save_signal_outcomes(records) == 1
    saved = repo.client.saved
    assert len(saved) == 1
    assert set(records[0]) - set(saved[0]) == set(missing)


def test_any_other_write_failure_is_raised() -> None:
    repo = SupabaseRepository.__new__(SupabaseRepository)
    repo.client = Table(("symbol",))
    with pytest.raises(RuntimeError):
        repo.save_signal_outcomes([outcome().to_record()])
