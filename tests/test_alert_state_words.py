"""Alert messages carry what was measured, never a state name that reads as a step to take."""

import re
from dataclasses import replace
from datetime import datetime, timezone

import pytest

from workers.stock_scanner.main import _signal_dispatch_body
from workers.stock_scanner.models import SignalResult, Ticker
from workers.stock_scanner.score_label import SCORE_FROM_HOURLY, SCORE_UNTESTED
from workers.stock_scanner.telegram import build_invalidation_message, build_telegram_message


def _signal(action_state: str) -> SignalResult:
    return SignalResult(
        symbol="NVDA",
        timeframe="1h",
        candle_time=datetime(2026, 12, 7, tzinfo=timezone.utc),
        signal_type="momentum_recovery",
        signal_status="no_signal",
        signal_score=40,
        previous_signal_score=55,
        signal_score_delta=-15,
        action_state=action_state,
        lifecycle_state="invalidated",
        explanation={},
        raw_payload={},
    )


@pytest.mark.parametrize(
    "state, measured",
    [
        ("buy_review", "setup open"),  # a strong setup is described, never called a reason to buy
        ("do_not_add", "weakening"),
        ("hold", "no signal"),
        ("trim_review", "extended"),
        ("sell_review", "setup broken"),
    ],
)
def test_every_alert_body_says_what_was_measured(state: str, measured: str) -> None:
    signal = _signal(state)
    ticker = Ticker(symbol="NVDA", company_name="NVIDIA")
    for body in (
        _signal_dispatch_body(signal),
        build_telegram_message(signal, ticker, 55),
        build_invalidation_message(signal, ticker, 55),
    ):
        assert measured in body
        assert not re.search(rf"\b{state.replace('_', ' ')}\b", body.lower())
        assert not re.search(r"\bbuy\b", body.lower())


def test_an_alert_with_a_score_says_once_which_prices_it_is_from() -> None:
    ticker = Ticker(symbol="NVDA", company_name="NVIDIA")
    hourly = _signal("hold")
    for build in (build_telegram_message, build_invalidation_message):
        assert build(hourly, ticker, 55).count(SCORE_FROM_HOURLY) == 1
        # A name scanned on daily bars is never called hourly.
        assert SCORE_FROM_HOURLY not in build(replace(hourly, timeframe="1d"), ticker, 55)


@pytest.mark.parametrize("timeframe", ["1h", "1d"])
def test_an_alert_with_a_score_says_once_that_it_is_a_reading_list(timeframe: str) -> None:
    ticker = Ticker(symbol="NVDA", company_name="NVIDIA")
    for build in (build_telegram_message, build_invalidation_message):
        assert build(replace(_signal("hold"), timeframe=timeframe), ticker, 55).count(SCORE_UNTESTED) == 1
