"""Row 413: "approaching" is price within 5% above the reader's level - the same rule as Solo
(src/lib/local-dashboard.ts) - and the score plays no part in it."""
from __future__ import annotations

from datetime import datetime, timezone

from tests.test_signal_engine import snapshot
from workers.stock_scanner.models import SignalResult, WatchlistItem
from workers.stock_scanner.watchlist_engine import watchlist_trigger_state


def _signal(score: float) -> SignalResult:
    return SignalResult(
        symbol="AMD", timeframe="1h", candle_time=datetime(2026, 12, 10, 14, 0, tzinfo=timezone.utc),
        signal_type="oversold_recovery", signal_status="no_signal", signal_score=score,
        previous_signal_score=None, signal_score_delta=None, action_state="hold",
        lifecycle_state="unchanged", explanation={}, raw_payload={},
    )


def _state(close: float, level: float | None, score: float, unchecked: bool = False) -> str:
    indicator = snapshot(rsi=46.0, histogram=-0.45, volume=1300.0, volume_ratio=1.3, close=close)
    item = WatchlistItem(id="w", symbol="AMD", target_price=level, target_signal_score=60.0, target_unchecked=unchecked)
    return watchlist_trigger_state(item, indicator, _signal(score))


def test_price_within_five_percent_above_the_level_is_approaching_whatever_the_score() -> None:
    assert _state(104.0, 100.0, score=10.0) == "approaching"
    assert _state(105.0, 100.0, score=10.0) == "approaching"


def test_a_score_near_the_target_is_not_approaching_when_the_price_is_far_from_the_level() -> None:
    # Old rule: score 55 is within 10 of 60, so this read "approaching" 12% above the level.
    assert _state(112.0, 100.0, score=55.0) == "not_ready"


def test_price_just_past_five_percent_is_not_approaching() -> None:
    assert _state(105.5, 100.0, score=55.0) == "not_ready"


def test_no_level_or_an_unchecked_level_is_never_approaching() -> None:
    assert _state(100.0, None, score=55.0) == "not_ready"
    assert _state(104.0, 100.0, score=55.0, unchecked=True) == "not_ready"


def test_an_unchecked_level_is_never_missed() -> None:
    # Price far above a level nobody could check (set before a share split): not "missed".
    assert _state(150.0, 100.0, score=55.0, unchecked=True) == "not_ready"
    assert _state(150.0, 100.0, score=55.0) == "missed"
