from datetime import datetime, timedelta, timezone

import pytest

from workers.stock_scanner.models import Candle
from workers.stock_scanner.supabase_repo import SupabaseRepository
from workers.stock_scanner.outcome_engine import (
    OutcomeDistribution,
    OutcomeResult,
    aggregate_outcomes,
    compute_outcome,
)


@pytest.fixture
def base_time():
    return datetime(2026, 6, 1, 10, 0, 0, tzinfo=timezone.utc)


@pytest.fixture
def entry_candle(base_time):
    """Signal entry point at $100."""
    return Candle(
        symbol="NVDA",
        timeframe="1h",
        candle_time=base_time,
        open=99.5,
        high=101.0,
        low=99.0,
        close=100.0,
        adjusted_close=100.0,
        volume=5000000,
        source="yfinance",
    )


def test_compute_outcome_flat_price(base_time, entry_candle):
    """Test outcome when price stays flat (no return)."""
    candles_after = [
        Candle(
            symbol="NVDA",
            timeframe="1h",
            candle_time=base_time + timedelta(hours=1),
            open=100.0,
            high=100.5,
            low=99.5,
            close=100.0,
            adjusted_close=100.0,
            volume=4500000,
            source="yfinance",
        ),
        Candle(
            symbol="NVDA",
            timeframe="1h",
            candle_time=base_time + timedelta(hours=2),
            open=100.0,
            high=100.5,
            low=99.5,
            close=100.0,
            adjusted_close=100.0,
            volume=4500000,
            source="yfinance",
        ),
    ]

    result = compute_outcome(
        symbol="NVDA",
        signal_candle_time=base_time,
        signal_type="momentum_recovery_v1",
        signal_status="strong_setup",
        signal_score=85.0,
        entry_price=100.0,
        candles_after=candles_after,
        horizons_bars={"1d": 2, "5d": 35, "20d": 140, "60d": 420},
    )

    assert result.symbol == "NVDA"
    assert result.return_1d == 0.0
    assert result.return_5d is None  # 35 bars have not happened yet
    assert result.max_upside_pct == 0.0
    assert result.max_drawdown_pct == 0.0


def test_compute_outcome_uptrend(base_time):
    """Test outcome with consistent price appreciation over many bars."""
    candles_after = [
        Candle(
            symbol="AMD",
            timeframe="1h",
            candle_time=base_time + timedelta(hours=i),
            open=100.0 + (i * 0.5),
            high=100.5 + (i * 0.5),
            low=99.5 + (i * 0.5),
            close=100.0 + (i * 0.5),
            adjusted_close=100.0 + (i * 0.5),
            volume=5000000,
            source="yfinance",
        )
        for i in range(1, 450)  # 450 bars to cover all horizons
    ]

    result = compute_outcome(
        symbol="AMD",
        signal_candle_time=base_time,
        signal_type="momentum_recovery_v1",
        signal_status="strong_setup",
        signal_score=80.0,
        entry_price=100.0,
        candles_after=candles_after,
    )

    # Price increases consistently, so all horizons should be positive
    assert result.return_1d is not None
    assert result.return_1d > 0.0
    assert result.return_5d is not None
    assert result.return_5d > result.return_1d  # 5d should have more time
    assert result.return_20d is not None
    assert result.return_20d > result.return_5d
    assert result.max_upside_pct > 0.0
    assert result.max_drawdown_pct == 0.0


def test_compute_outcome_downtrend_then_recovery(base_time):
    """Test outcome with initial drawdown, then recovery."""
    prices = [
        100.0,
        98.0,   # -2%
        96.0,   # -4% (worst drawdown)
        98.0,   # -2%
        100.0,  # 0%
        102.0,  # +2% (best upside)
        101.0,  # +1%
    ]

    candles_after = [
        Candle(
            symbol="CRM",
            timeframe="1h",
            candle_time=base_time + timedelta(hours=i),
            open=prices[i],
            high=prices[i] + 0.5,
            low=prices[i] - 0.5,
            close=prices[i],
            adjusted_close=prices[i],
            volume=5000000,
            source="yfinance",
        )
        for i in range(1, len(prices))
    ]

    result = compute_outcome(
        symbol="CRM",
        signal_candle_time=base_time,
        signal_type="momentum_recovery_v1",
        signal_status="strong_setup",
        signal_score=75.0,
        entry_price=100.0,
        candles_after=candles_after,
        horizons_bars={"1d": 6, "5d": 35, "20d": 140, "60d": 420},
    )

    assert result.max_drawdown_pct == pytest.approx(-4.0, abs=0.1)
    assert result.max_upside_pct == pytest.approx(2.0, abs=0.1)
    # 1d horizon (7 bars) captures final available candle at +1%
    assert result.return_1d == pytest.approx(1.0, abs=0.1)


def test_compute_outcome_with_none_closes(base_time):
    """Test outcome when some candles have None close prices."""
    candles_after = [
        Candle(
            symbol="MSFT",
            timeframe="1h",
            candle_time=base_time + timedelta(hours=1),
            open=100.0,
            high=101.0,
            low=99.0,
            close=None,  # Missing data
            adjusted_close=None,
            volume=5000000,
            source="yfinance",
        ),
        Candle(
            symbol="MSFT",
            timeframe="1h",
            candle_time=base_time + timedelta(hours=2),
            open=102.0,
            high=103.0,
            low=101.0,
            close=102.0,
            adjusted_close=102.0,
            volume=5000000,
            source="yfinance",
        ),
    ]

    result = compute_outcome(
        symbol="MSFT",
        signal_candle_time=base_time,
        signal_type="momentum_recovery_v1",
        signal_status="strong_setup",
        signal_score=78.0,
        entry_price=100.0,
        candles_after=candles_after,
        horizons_bars={"1d": 2, "5d": 35, "20d": 140, "60d": 420},
    )

    # First bar is skipped (no close), 2nd bar (index 1) gets captured at 1d horizon
    assert result.return_1d == pytest.approx(2.0, abs=0.1)
    assert result.return_5d is None  # not enough bars yet: no stand-in from the final bar


def test_compute_outcome_with_custom_horizons(base_time):
    """Test outcome with custom horizon bar counts."""
    candles_after = [
        Candle(
            symbol="AAPL",
            timeframe="1h",
            candle_time=base_time + timedelta(hours=i),
            open=100.0 + (i * 0.1),
            high=100.5 + (i * 0.1),
            low=99.5 + (i * 0.1),
            close=100.0 + (i * 0.1),
            adjusted_close=100.0 + (i * 0.1),
            volume=5000000,
            source="yfinance",
        )
        for i in range(1, 21)
    ]

    horizons = {"1d": 3, "5d": 10, "20d": 15, "60d": 30}
    result = compute_outcome(
        symbol="AAPL",
        signal_candle_time=base_time,
        signal_type="momentum_recovery_v1",
        signal_status="strong_setup",
        signal_score=82.0,
        entry_price=100.0,
        candles_after=candles_after,
        horizons_bars=horizons,
    )

    assert result.sample_horizon_bars == horizons
    assert result.return_1d is not None
    assert result.return_5d is not None
    assert result.return_20d is not None
    # 60d horizon needs 30 bars and only 20 were provided: it stays None, never filled from the last bar
    assert result.return_60d is None


def test_aggregate_outcomes_single_group(base_time):
    """Test aggregation with single signal type/status group."""
    outcomes = [
        OutcomeResult(
            symbol="NVDA",
            signal_candle_time=base_time,
            signal_type="momentum_recovery_v1",
            signal_status="strong_setup",
            signal_score=80.0,
            return_1d=1.0,
            return_5d=3.5,
            return_20d=7.2,
            return_60d=12.1,
            max_upside_pct=15.0,
            max_drawdown_pct=-2.0,
            sample_horizon_bars={"1d": 7, "5d": 35, "20d": 140, "60d": 420},
        ),
        OutcomeResult(
            symbol="AMD",
            signal_candle_time=base_time + timedelta(hours=24),
            signal_type="momentum_recovery_v1",
            signal_status="strong_setup",
            signal_score=85.0,
            return_1d=0.5,
            return_5d=2.8,
            return_20d=6.4,
            return_60d=11.5,
            max_upside_pct=13.0,
            max_drawdown_pct=-3.0,
            sample_horizon_bars={"1d": 7, "5d": 35, "20d": 140, "60d": 420},
        ),
        OutcomeResult(
            symbol="CRM",
            signal_candle_time=base_time + timedelta(hours=48),
            signal_type="momentum_recovery_v1",
            signal_status="strong_setup",
            signal_score=75.0,
            return_1d=1.5,
            return_5d=4.2,
            return_20d=8.1,
            return_60d=13.0,
            max_upside_pct=16.0,
            max_drawdown_pct=-1.5,
            sample_horizon_bars={"1d": 7, "5d": 35, "20d": 140, "60d": 420},
        ),
    ]

    distributions = aggregate_outcomes(outcomes)

    assert "momentum_recovery_v1|strong_setup" in distributions
    dist = distributions["momentum_recovery_v1|strong_setup"]

    assert dist.sample_size == 3
    assert dist.return_1d_median == pytest.approx(1.0, abs=0.1)
    assert dist.return_5d_median == pytest.approx(3.5, abs=0.1)
    assert dist.return_20d_median == pytest.approx(7.2, abs=0.1)
    assert dist.return_60d_median == pytest.approx(12.1, abs=0.1)
    assert dist.return_1d_win_rate == 100.0  # all positive
    assert dist.return_5d_win_rate == 100.0
    assert dist.max_upside_median == pytest.approx(15.0, abs=0.1)
    assert dist.worst_drawdown_min == pytest.approx(-3.0, abs=0.1)


def test_aggregate_outcomes_mixed_groups(base_time):
    """Test aggregation with multiple signal type/status groups."""
    outcomes = [
        OutcomeResult(
            symbol="NVDA",
            signal_candle_time=base_time,
            signal_type="momentum_recovery_v1",
            signal_status="strong_setup",
            signal_score=80.0,
            return_1d=1.0,
            return_5d=3.5,
            return_20d=7.2,
            return_60d=12.0,
            max_upside_pct=15.0,
            max_drawdown_pct=-2.0,
            sample_horizon_bars={"1d": 7, "5d": 35, "20d": 140, "60d": 420},
        ),
        OutcomeResult(
            symbol="AMD",
            signal_candle_time=base_time + timedelta(hours=24),
            signal_type="momentum_recovery_v1",
            signal_status="watchlist_setup",
            signal_score=65.0,
            return_1d=-0.5,
            return_5d=1.2,
            return_20d=3.1,
            return_60d=6.5,
            max_upside_pct=8.0,
            max_drawdown_pct=-4.0,
            sample_horizon_bars={"1d": 7, "5d": 35, "20d": 140, "60d": 420},
        ),
        OutcomeResult(
            symbol="CRM",
            signal_candle_time=base_time + timedelta(hours=48),
            signal_type="momentum_recovery_v1",
            signal_status="watchlist_setup",
            signal_score=62.0,
            return_1d=0.2,
            return_5d=1.8,
            return_20d=4.5,
            return_60d=7.2,
            max_upside_pct=9.5,
            max_drawdown_pct=-2.5,
            sample_horizon_bars={"1d": 7, "5d": 35, "20d": 140, "60d": 420},
        ),
    ]

    distributions = aggregate_outcomes(outcomes)

    assert len(distributions) == 2

    strong = distributions["momentum_recovery_v1|strong_setup"]
    assert strong.sample_size == 1
    assert strong.return_1d_median == 1.0

    watchlist = distributions["momentum_recovery_v1|watchlist_setup"]
    assert watchlist.sample_size == 2
    assert watchlist.return_1d_median == pytest.approx(-0.15, abs=0.1)  # median(-0.5, 0.2)
    assert watchlist.return_1d_win_rate == pytest.approx(0.0, abs=1)  # -0.5 and +0.2: the 0.2% gain is under the 0.3% floor


def test_aggregate_outcomes_win_rate_calculation(base_time):
    """Test win rate calculation with mixed positive/negative returns."""
    outcomes = [
        OutcomeResult(
            symbol="A",
            signal_candle_time=base_time,
            signal_type="momentum_recovery_v1",
            signal_status="strong_setup",
            signal_score=80.0,
            return_1d=2.0,
            return_5d=5.0,
            return_20d=10.0,
            return_60d=15.0,
            max_upside_pct=20.0,
            max_drawdown_pct=0.0,
            sample_horizon_bars={"1d": 7, "5d": 35, "20d": 140, "60d": 420},
        ),
        OutcomeResult(
            symbol="B",
            signal_candle_time=base_time + timedelta(hours=24),
            signal_type="momentum_recovery_v1",
            signal_status="strong_setup",
            signal_score=75.0,
            return_1d=-1.5,
            return_5d=0.5,
            return_20d=3.0,
            return_60d=8.0,
            max_upside_pct=10.0,
            max_drawdown_pct=-3.0,
            sample_horizon_bars={"1d": 7, "5d": 35, "20d": 140, "60d": 420},
        ),
        OutcomeResult(
            symbol="C",
            signal_candle_time=base_time + timedelta(hours=48),
            signal_type="momentum_recovery_v1",
            signal_status="strong_setup",
            signal_score=82.0,
            return_1d=0.0,
            return_5d=2.0,
            return_20d=5.5,
            return_60d=11.0,
            max_upside_pct=12.0,
            max_drawdown_pct=-1.0,
            sample_horizon_bars={"1d": 7, "5d": 35, "20d": 140, "60d": 420},
        ),
        OutcomeResult(
            symbol="D",
            signal_candle_time=base_time + timedelta(hours=72),
            signal_type="momentum_recovery_v1",
            signal_status="strong_setup",
            signal_score=78.0,
            return_1d=1.2,
            return_5d=3.5,
            return_20d=7.2,
            return_60d=12.5,
            max_upside_pct=14.0,
            max_drawdown_pct=-2.0,
            sample_horizon_bars={"1d": 7, "5d": 35, "20d": 140, "60d": 420},
        ),
    ]

    distributions = aggregate_outcomes(outcomes)
    dist = distributions["momentum_recovery_v1|strong_setup"]

    assert dist.sample_size == 4
    # 1d: 2.0, -1.5, 0.0, 1.2 -> wins: 2 out of 4 (0.0 is a break-even, not a win) = 50%
    assert dist.return_1d_win_rate == pytest.approx(50.0, abs=1)
    # 5d: all positive -> wins: 4 out of 4 = 100%
    assert dist.return_5d_win_rate == 100.0


def test_aggregate_outcomes_empty():
    """Test aggregation with empty outcomes list."""
    distributions = aggregate_outcomes([])
    assert len(distributions) == 0


def test_aggregate_outcomes_with_none_values(base_time):
    """Test aggregation when some returns are None."""
    outcomes = [
        OutcomeResult(
            symbol="NVDA",
            signal_candle_time=base_time,
            signal_type="momentum_recovery_v1",
            signal_status="strong_setup",
            signal_score=80.0,
            return_1d=None,
            return_5d=3.5,
            return_20d=7.2,
            return_60d=12.0,
            max_upside_pct=15.0,
            max_drawdown_pct=-2.0,
            sample_horizon_bars={"1d": 7, "5d": 35, "20d": 140, "60d": 420},
        ),
        OutcomeResult(
            symbol="AMD",
            signal_candle_time=base_time + timedelta(hours=24),
            signal_type="momentum_recovery_v1",
            signal_status="strong_setup",
            signal_score=85.0,
            return_1d=0.5,
            return_5d=None,
            return_20d=6.4,
            return_60d=11.5,
            max_upside_pct=13.0,
            max_drawdown_pct=-3.0,
            sample_horizon_bars={"1d": 7, "5d": 35, "20d": 140, "60d": 420},
        ),
    ]

    distributions = aggregate_outcomes(outcomes)
    dist = distributions["momentum_recovery_v1|strong_setup"]

    assert dist.sample_size == 2
    assert dist.return_1d_median == 0.5  # only one value
    assert dist.return_5d_median == 3.5  # only one value
    assert dist.return_1d_win_rate == 100.0
    assert dist.return_5d_win_rate == 100.0


def test_a_young_setup_has_no_20_or_60_day_return(base_time):
    """Default horizons: 10 hourly bars is about a day and a half. 5, 20 and 60 days are not known yet."""
    candles_after = [
        Candle(
            symbol="AMD", timeframe="1h", candle_time=base_time + timedelta(hours=i + 1),
            open=100.0, high=103.0, low=99.0, close=100.0 + i, adjusted_close=100.0 + i, volume=1, source="yfinance",
        )
        for i in range(10)
    ]
    result = compute_outcome(
        symbol="AMD", signal_candle_time=base_time, signal_type="momentum_recovery_v1",
        signal_status="strong_setup", signal_score=80.0, entry_price=100.0, candles_after=candles_after,
    )
    assert result.return_1d == pytest.approx(6.0)  # the 7th bar
    assert result.return_5d is None
    assert result.return_20d is None
    assert result.return_60d is None


def test_the_entry_price_travels_with_the_result_and_into_the_record(base_time):
    """The per-signal list shows what each signal was measured from: compute_outcome keeps it and to_record writes it."""
    candles = [Candle(symbol="A", timeframe="1h", candle_time=base_time + timedelta(hours=i + 1), open=100.0, high=101.0, low=99.0, close=100.0 + i, adjusted_close=100.0 + i, volume=1000.0, source="yfinance") for i in range(8)]
    result = compute_outcome(
        symbol="A", signal_candle_time=base_time, signal_type="momentum_recovery_v1", signal_status="strong_setup",
        signal_score=80.0, entry_price=98.5, candles_after=candles, horizons_bars={"1d": 7, "5d": 35, "20d": 140, "60d": 420},
    )
    assert result.entry_price == 98.5
    assert result.to_record()["entry_price"] == 98.5


class _Upsert:
    def __init__(self, table, batch):
        self.table, self.batch = table, batch

    def execute(self):
        self.table.writes.append(self.batch)
        if self.table.error and any("entry_price" in row for row in self.batch):
            raise self.table.error


class _Table:
    def __init__(self, error=None):
        self.error, self.writes = error, []

    def upsert(self, batch, **_kwargs):
        return _Upsert(self, batch)


class _Client:
    def __init__(self, table):
        self._table = table

    def table(self, _name):
        return self._table


class _ApiError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def _repo(table):
    repo = SupabaseRepository.__new__(SupabaseRepository)
    repo.client = _Client(table)
    return repo


def test_outcomes_are_written_without_entry_price_until_migration_121_is_applied():
    table = _Table(_ApiError("PGRST204", "Could not find the 'entry_price' column of 'signal_outcomes' in the schema cache"))
    assert _repo(table).save_signal_outcomes([{"symbol": "A", "entry_price": 1.0}]) == 1
    assert table.writes[-1] == [{"symbol": "A"}]


def test_any_other_failed_outcome_write_is_not_retried():
    table = _Table(_ApiError("57014", "canceling statement due to statement timeout"))
    with pytest.raises(_ApiError):
        _repo(table).save_signal_outcomes([{"symbol": "A", "entry_price": 1.0}])
    assert len(table.writes) == 1


def test_a_point_one_percent_return_is_not_a_win(base_time):
    """The 0.3% rule the track record page uses: +0.1% is under round-trip friction, so it is not a win; +0.4% is."""
    def outcome(symbol, ret):
        return OutcomeResult(
            symbol=symbol, signal_candle_time=base_time, signal_type="momentum_recovery_v1",
            signal_status="strong_setup", signal_score=80.0,
            return_1d=ret, return_5d=ret, return_20d=ret, return_60d=ret,
            max_upside_pct=1.0, max_drawdown_pct=0.0,
            sample_horizon_bars={"1d": 7, "5d": 35, "20d": 140, "60d": 420},
        )

    dist = aggregate_outcomes([outcome("A", 0.1)])["momentum_recovery_v1|strong_setup"]
    assert dist.return_1d_win_rate == 0.0
    assert dist.return_60d_win_rate == 0.0
    # Exactly 0.3% is not above the floor either (the page counts only returns above it); 0.4% is.
    assert aggregate_outcomes([outcome("B", 0.3)])["momentum_recovery_v1|strong_setup"].return_5d_win_rate == 0.0
    assert aggregate_outcomes([outcome("C", 0.4)])["momentum_recovery_v1|strong_setup"].return_5d_win_rate == 100.0
