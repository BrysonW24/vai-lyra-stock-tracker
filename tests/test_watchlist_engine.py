from tests.test_signal_engine import settings, snapshot
from workers.stock_scanner.models import Ticker, WatchlistItem
from workers.stock_scanner.signal_engine import calculate_signal
from workers.stock_scanner.watchlist_engine import calculate_watchlist_overlays


def test_watchlist_overlay_marks_triggered_when_rules_match() -> None:
    current = snapshot(rsi=46.0, histogram=-0.45, volume=1300.0, volume_ratio=1.3, close=164.0)
    previous = snapshot(rsi=42.0, histogram=-0.8, volume=1100.0, volume_ratio=1.1, close=166.0)
    _, signal = calculate_signal(Ticker("AMD", "AMD", "Advanced Micro Devices"), current, previous, previous, settings())

    overlays = calculate_watchlist_overlays(
        [WatchlistItem(id="watch-1", symbol="AMD", target_price=170.0, target_signal_score=75)],
        {"AMD": current},
        {"AMD": signal},
    )

    assert len(overlays) == 1
    assert overlays[0].watchlist_trigger_state == "triggered"
    assert overlays[0].distance_to_target_price_pct is not None


def _state(close: float, score: int = 40, **item) -> str:
    from workers.stock_scanner.models import SignalResult
    from workers.stock_scanner.watchlist_engine import watchlist_trigger_state

    current = snapshot(rsi=46.0, histogram=-0.45, volume=1300.0, volume_ratio=1.3, close=close)
    _, signal = calculate_signal(Ticker("AMD", "AMD", "Advanced Micro Devices"), current, current, current, settings())
    signal = SignalResult(**{**signal.__dict__, "signal_score": score})
    return watchlist_trigger_state(WatchlistItem(id="w", symbol="AMD", target_price=100.0, target_signal_score=75, **item), current, signal)


def test_approaching_is_price_within_five_percent_above_the_level() -> None:
    assert _state(104.0) == "approaching"
    assert _state(105.0) == "approaching"
    assert _state(106.0) == "not_ready"


def test_a_score_near_the_target_alone_is_not_approaching() -> None:
    # The old rule: score within 10 of the target. Price 30% above the level is not approaching.
    assert _state(130.0, score=70) != "approaching"


def test_a_level_that_could_not_be_checked_is_never_approaching() -> None:
    assert _state(103.0, target_unchecked=True) == "not_ready"
