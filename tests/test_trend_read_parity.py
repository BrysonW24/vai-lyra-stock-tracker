"""Worker half of the trend and plain-read parity contract.

contracts/trend-read-vectors.json holds daily bars and a fixed clock. The worker must give each case's trend
state, MACD state, band and plain read from those bars; the live daily engine is held to the same answers by
src/lib/__tests__/trend-read-parity.test.ts. If either engine drifts from the shared rule, its own test goes red.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import pytest

from workers.stock_scanner.config import load_settings
from workers.stock_scanner.indicators import calculate_indicators
from workers.stock_scanner.models import Candle
from workers.stock_scanner.plain_read import low_span, plain_read
from workers.stock_scanner.signal_engine import assign_signal_status, calculate_score, calculate_signal
from workers.stock_scanner.supabase_repo import SupabaseRepository

VECTORS = json.loads((Path(__file__).resolve().parents[1] / "contracts" / "trend-read-vectors.json").read_text())


def _candles(case: dict) -> list[Candle]:
    return [
        Candle(
            symbol=case["symbol"],
            timeframe=VECTORS["timeframe"],
            candle_time=datetime.fromtimestamp(stamp, timezone.utc),
            open=bar[0],
            high=bar[1],
            low=bar[2],
            close=bar[3],
            adjusted_close=bar[3],
            volume=bar[4],
            source="fixture",
        )
        for stamp, bar in zip(VECTORS["stamps"], case["bars"], strict=True)
    ]


def test_every_trend_state_is_in_the_contract() -> None:
    states = {case["expect"]["trend_state"] for case in VECTORS["cases"]}
    assert states == {"short_term_recovery", "above_long_trend", "near_long_trend", "below_long_trend", "broken_trend"}


def test_the_bars_end_before_the_fixed_clock() -> None:
    clock = datetime.fromisoformat(VECTORS["clock"].replace("Z", "+00:00"))
    last = datetime.fromtimestamp(VECTORS["stamps"][-1], timezone.utc)
    # The newest bar's session (6.5 hours from its open) has closed by the clock, so both engines score it.
    assert (clock - last).total_seconds() > 6.5 * 3600 + 600


@pytest.mark.parametrize("case", VECTORS["cases"], ids=lambda case: case["id"])
def test_worker_gives_the_shared_answers(case: dict) -> None:
    snapshots = calculate_indicators(_candles(case))
    latest, previous, two_ago = snapshots[-1], snapshots[-2], snapshots[-3]
    score = calculate_score(latest, previous)
    previous_score = calculate_score(previous, two_ago).final_score
    status = assign_signal_status(score.final_score, previous_score, load_settings())
    expect = case["expect"]
    assert latest.trend_state == expect["trend_state"]
    assert latest.macd_state == expect["macd_state"]
    assert status == expect["signal_status"]
    assert plain_read(status, latest.macd_state, latest.distance_from_60_period_low, latest.timeframe) == expect["plain_read"]


def test_the_signal_carries_its_read_and_the_stored_row_keeps_its_trend_state() -> None:
    case = VECTORS["cases"][0]
    snapshots = calculate_indicators(_candles(case))
    ticker = type("T", (), {"symbol": case["symbol"], "provider_symbol": None, "company_name": "Test", "category": "test"})()
    previous_signal = {"signal_score": calculate_score(snapshots[-2], snapshots[-3]).final_score, "signal_status": None}
    _, signal = calculate_signal(ticker, snapshots[-1], snapshots[-2], snapshots[-3], load_settings(), previous_signal)
    assert signal.explanation["plain_read"] == case["expect"]["plain_read"]
    assert signal.raw_payload["trend_state"] == case["expect"]["trend_state"]
    assert "trend_state" in SupabaseRepository._STORED_SIGNAL_METRICS


def test_read_says_60_bar_on_an_hourly_scan_and_60_day_on_daily_bars() -> None:
    assert low_span("1h") == "60-bar"
    assert low_span("1d") == "60-day"
    assert plain_read("watchlist_setup", "bearish_but_improving", 6.2, "1h") == [
        "Beaten down and starting to turn.",
        "Momentum is improving but has not confirmed.",
        "It sits 6% above its 60-bar low.",
    ]


def test_read_rounds_half_up_like_the_live_engine() -> None:
    # Python's round() would make 6.5 into 6; the live engine's Math.round makes 7.
    assert plain_read("no_signal", None, 6.5, "1d")[-1] == "It sits 7% above its 60-day low."
    assert plain_read("no_signal", None, 0.4, "1d")[-1] == "It sits at its 60-day low."


def test_read_leaves_out_what_it_does_not_hold() -> None:
    assert plain_read("no_signal", "neutral", None, "1d") == ["No setup here right now."]
    assert plain_read("overextended", "neutral", float("nan"), "1d") == []


def test_read_has_no_buy_or_sell_words() -> None:
    from workers.stock_scanner.plain_read import BAND_SENTENCE, MOMENTUM_SENTENCE

    words = " ".join([*BAND_SENTENCE.values(), *MOMENTUM_SENTENCE.values()]).lower()
    for banned in ("buy", "sell", "entry", "exit", "add ", "trim", "should"):
        assert banned not in words
