"""
Unit tests for market context regime classification (testable without network).
"""

from datetime import datetime, timezone
from zoneinfo import ZoneInfo

import pytest
from workers.stock_scanner.market_context import _classify_regime


class TestRegimeClassification:
    """Test deterministic regime classification logic."""

    def test_risk_off_high_vix(self):
        """Regime is risk_off when VIX > 25."""
        regime = _classify_regime(
            sp500_change=1.0,
            nasdaq_change=1.0,
            dow_change=1.0,
            vix_price=28.0,
            fear_greed=50,
        )
        assert regime == "risk_off"

    def test_a_low_crypto_fear_greed_does_not_make_a_stock_regime_risk_off(self):
        """The Fear & Greed index is the crypto one: it must not move the stock regime (row 412)."""
        regime = _classify_regime(
            sp500_change=1.0,
            nasdaq_change=1.0,
            dow_change=1.0,
            vix_price=15.0,
            fear_greed=5,
        )
        assert regime == "neutral"

    def test_risk_off_two_indices_down(self):
        """Regime is risk_off when 2+ indices are down."""
        regime = _classify_regime(
            sp500_change=-1.0,
            nasdaq_change=-1.0,
            dow_change=0.5,
            vix_price=15.0,
            fear_greed=50,
        )
        assert regime == "risk_off"

    def test_risk_on_all_conditions_met(self):
        """Regime is risk_on when VIX < 15 and no index is down, whatever the crypto index says."""
        regime = _classify_regime(
            sp500_change=1.5,
            nasdaq_change=2.0,
            dow_change=1.0,
            vix_price=12.0,
            fear_greed=80,
        )
        assert regime == "risk_on"

    def test_risk_on_fails_if_one_index_down(self):
        """Regime is not risk_on if any index is down."""
        regime = _classify_regime(
            sp500_change=1.5,
            nasdaq_change=-0.5,
            dow_change=1.0,
            vix_price=12.0,
            fear_greed=80,
        )
        assert regime == "neutral"

    def test_risk_on_fails_if_vix_too_high(self):
        """Regime is not risk_on if VIX >= 15."""
        regime = _classify_regime(
            sp500_change=1.5,
            nasdaq_change=2.0,
            dow_change=1.0,
            vix_price=15.0,
            fear_greed=80,
        )
        assert regime == "neutral"

    def test_risk_on_does_not_wait_for_the_crypto_index(self):
        """A calm stock market is risk_on even when the crypto Fear & Greed reads fear or is missing."""
        for crypto in (10, 70, None):
            regime = _classify_regime(
                sp500_change=1.5,
                nasdaq_change=2.0,
                dow_change=1.0,
                vix_price=12.0,
                fear_greed=crypto,
            )
            assert regime == "risk_on"

    def test_neutral_mixed_conditions(self):
        """Regime is neutral with mixed conditions."""
        regime = _classify_regime(
            sp500_change=1.0,
            nasdaq_change=-0.5,
            dow_change=0.5,
            vix_price=18.0,
            fear_greed=50,
        )
        assert regime == "neutral"

    def test_handles_none_values(self):
        """Regime classification handles None values gracefully."""
        # All None: should default to neutral
        regime = _classify_regime(
            sp500_change=None,
            nasdaq_change=None,
            dow_change=None,
            vix_price=None,
            fear_greed=None,
        )
        assert regime == "neutral"

        # Partial None: should still classify
        regime = _classify_regime(
            sp500_change=1.0,
            nasdaq_change=1.0,
            dow_change=None,
            vix_price=12.0,
            fear_greed=80,
        )
        assert regime == "risk_on"

    def test_zero_changes(self):
        """Regime classification handles zero changes."""
        regime = _classify_regime(
            sp500_change=0.0,
            nasdaq_change=0.0,
            dow_change=0.0,
            vix_price=15.0,
            fear_greed=50,
        )
        assert regime == "neutral"

    def test_vix_exactly_25(self):
        """VIX = 25 is at the boundary; should not trigger risk_off."""
        regime = _classify_regime(
            sp500_change=1.0,
            nasdaq_change=1.0,
            dow_change=1.0,
            vix_price=25.0,
            fear_greed=50,
        )
        # VIX > 25 is the trigger, so exactly 25 should be neutral
        assert regime == "neutral"

    def test_fear_greed_exactly_30(self):
        """Fear & Greed = 30 is at the boundary; should not trigger risk_off."""
        regime = _classify_regime(
            sp500_change=1.0,
            nasdaq_change=1.0,
            dow_change=1.0,
            vix_price=15.0,
            fear_greed=30,
        )
        # Fear & Greed < 30 is the trigger, so exactly 30 should be neutral
        assert regime == "neutral"


class TestSessionChange:
    """The one-session change comes from the daily bars, never from chartPreviousClose."""

    @staticmethod
    def _result(meta: dict, bars: list[tuple[str, float | None]]) -> dict:
        from datetime import datetime, timezone

        timestamps = [int(datetime.fromisoformat(stamp).replace(tzinfo=timezone.utc).timestamp()) for stamp, _ in bars]
        return {
            "meta": meta,
            "timestamp": timestamps,
            "indicators": {"quote": [{"close": [close for _, close in bars]}]},
        }

    def test_closed_market_uses_the_previous_session_not_the_range_start(self):
        """Recorded 2026-10-05 (Monday pre-market): chartPreviousClose was the Sep 30 close, so the
        old code reported +0.93% for a session that moved +0.73%."""
        from workers.stock_scanner.market_context import _session_change

        result = self._result(
            {"regularMarketPrice": 7722.72, "chartPreviousClose": 7651.54, "gmtoffset": -14400},
            [("2026-09-30T13:30", 7651.54), ("2026-10-01T13:30", 7666.4502), ("2026-10-02T13:30", 7722.7202)],
        )
        change = _session_change(result)
        assert change["price"] == 7722.72
        assert round(change["change_pct"], 3) == round((7722.72 / 7666.4502 - 1) * 100, 3)
        assert change["session_date"] == "2026-10-02"

    def test_in_session_measures_against_yesterday(self):
        from workers.stock_scanner.market_context import _session_change

        result = self._result(
            {"regularMarketPrice": 16.12, "gmtoffset": -14400},
            [("2026-10-01T07:00", 16.39), ("2026-10-02T07:00", 15.31), ("2026-10-05T07:00", 16.12)],
        )
        change = _session_change(result)
        assert round(change["change_pct"], 3) == round((16.12 / 15.31 - 1) * 100, 3)
        assert change["session_date"] == "2026-10-05"

    def test_null_and_duplicate_bars_for_today_are_not_mistaken_for_yesterday(self):
        """Recorded for ^AXJO: a null placeholder bar at the local open plus a live bar later the
        same local day. Both are 'today'; the previous session is the bar before them."""
        from workers.stock_scanner.market_context import _session_change

        result = self._result(
            {"regularMarketPrice": 8686.4, "gmtoffset": 39600},
            [("2026-10-01T00:00", 8614.4), ("2026-10-02T00:00", 8682.0996), ("2026-10-04T23:00", None), ("2026-10-05T05:50", 8686.4004)],
        )
        change = _session_change(result)
        assert change["session_date"] == "2026-10-05"
        assert round(change["change_pct"], 3) == round((8686.4 / 8682.0996 - 1) * 100, 3)

    def test_a_session_whose_daily_bar_is_still_null_is_dated_by_the_last_trade(self):
        """Recorded for GOOG on 2026-10-13: last trade Mon 12 Oct 16:00:02 at 348.97 while Monday's
        daily bar was still null. The session is Monday, measured against Friday's settled close,
        and it is marked unsettled - not Friday, measured against Thursday."""
        from datetime import datetime, timezone

        from workers.stock_scanner.market_context import _session_change

        monday_close = int(datetime(2026, 10, 12, 20, 0, 2, tzinfo=timezone.utc).timestamp())
        result = self._result(
            {"regularMarketPrice": 348.97, "regularMarketTime": monday_close, "gmtoffset": -14400},
            [("2026-10-08T13:30", 344.86), ("2026-10-09T13:30", 347.86), ("2026-10-12T13:30", None)],
        )
        change = _session_change(result)
        assert change["session_date"] == "2026-10-12" and change["settled"] is False
        assert round(change["change_pct"], 3) == round((348.97 / 347.86 - 1) * 100, 3)
        settled = self._result(
            {"regularMarketPrice": 348.97, "regularMarketTime": monday_close, "gmtoffset": -14400},
            [("2026-10-09T13:30", 347.86), ("2026-10-12T13:30", 348.97)],
        )
        assert _session_change(settled)["settled"] is True and _session_change(settled)["session_date"] == "2026-10-12"

    def test_missing_price_or_history_yields_no_change(self):
        from workers.stock_scanner.market_context import _session_change

        assert _session_change({"meta": {}, "timestamp": [], "indicators": {"quote": [{}]}})["change_pct"] is None
        only_today = self._result({"regularMarketPrice": 10.0, "gmtoffset": 0}, [("2026-10-05T13:30", 10.0)])
        assert _session_change(only_today)["change_pct"] is None
        assert _session_change(only_today)["session_date"] == "2026-10-05"


def test_the_snapshot_carries_the_nasdaq_100_beside_the_composite(monkeypatch):
    """Home's Markets tape names the Nasdaq 100, so the snapshot reads ^NDX itself; the Composite
    (^IXIC) stays, and the regime still reads it."""
    from workers.stock_scanner import market_context

    reads = {"^IXIC": (20000.0, 0.5), "^NDX": (22000.0, 0.7)}
    asked: list[str] = []

    def fake_yahoo(symbol: str) -> dict:
        asked.append(symbol)
        price, change = reads.get(symbol, (100.0, 0.1))
        return {"price": price, "change_pct": change}

    monkeypatch.setattr(market_context, "_fetch_yahoo", fake_yahoo)
    monkeypatch.setattr(market_context, "_fetch_crypto_btc", lambda: {})
    monkeypatch.setattr(market_context, "_fetch_fear_greed", lambda: (None, None))
    payload = market_context.build_market_context().to_dict()
    assert "^NDX" in asked
    assert payload["ndx_price"] == 22000.0 and payload["ndx_change_pct"] == 0.7
    assert payload["nasdaq_price"] == 20000.0 and payload["nasdaq_change_pct"] == 0.5


def test_each_figure_keeps_its_own_trading_day(monkeypatch):
    """Sydney can be a day ahead of New York, so the S&P 500's day is not everyone's."""
    from workers.stock_scanner import market_context

    days = {"^GSPC": "2026-12-23", "^DJI": "2026-12-23", "^AXJO": "2026-12-24", "GC=F": "2026-12-24"}
    monkeypatch.setattr(
        market_context, "_fetch_yahoo", lambda symbol: {"price": 100.0, "change_pct": 0.1, "session_date": days.get(symbol)}
    )
    monkeypatch.setattr(market_context, "_fetch_crypto_btc", lambda: {})
    monkeypatch.setattr(market_context, "_fetch_fear_greed", lambda: (None, None))
    payload = market_context.build_market_context().to_dict()
    # A figure whose day was not read is absent, never given another's.
    assert payload["session_dates"] == {"sp500": "2026-12-23", "dow": "2026-12-23", "gold": "2026-12-24", "axjo": "2026-12-24"}
    assert payload["us_session_date"] == "2026-12-23"


def _chart(symbol_zone: str, days: list[str], traded: str) -> dict:
    zone = ZoneInfo(symbol_zone)
    stamps = [int(datetime.fromisoformat(day).replace(tzinfo=zone).timestamp()) for day in days]
    return {
        "meta": {"regularMarketPrice": 3660.0, "regularMarketTime": int(datetime.fromisoformat(traded).timestamp()), "exchangeTimezoneName": symbol_zone,
                 "gmtoffset": int(datetime.fromisoformat(traded).astimezone(zone).utcoffset().total_seconds())},
        "timestamp": stamps,
        "indicators": {"quote": [{"close": [3607.3, 3618.6, 3660.0][-len(days):]}]},
    }


@pytest.mark.parametrize(
    ("symbol", "zone", "now", "finished"),
    [
        ("GC=F", "America/New_York", "2026-12-24T14:15:00+00:00", False),  # 9:15am in New York: gold is trading
        ("GC=F", "America/New_York", "2026-12-25T04:59:00+00:00", False),  # a minute before the day ends
        ("GC=F", "America/New_York", "2026-12-25T05:01:00+00:00", True),
        ("^AXJO", "Australia/Sydney", "2026-12-24T03:00:00+00:00", False),  # 2pm in Sydney
        ("^AXJO", "Australia/Sydney", "2026-12-24T14:15:00+00:00", True),
        ("^GSPC", "America/New_York", "2026-12-24T16:00:00+00:00", False),
        ("^GSPC", "America/New_York", "2026-12-24T22:00:00+00:00", True),
    ],
)
def test_a_price_is_still_moving_exactly_until_its_close_is_recorded(symbol, zone, now, finished):
    """The hourly job and the job that records closes must agree on what a close is."""
    from workers.stock_scanner.market_context import _moving_at, _session_change
    from workers.world_sessions.sessions import completed_sessions, load_contract

    contract = load_contract()
    exchange = next(row["exchange"] for row in contract["instruments"] if row["symbol"] == symbol)
    at = datetime.fromisoformat(now)
    chart = _chart(zone, ["2026-12-22", "2026-12-23", "2026-12-24"], "2026-12-24T02:55:00+00:00" if symbol == "^AXJO" else "2026-12-24T14:05:00+00:00")
    figure = _session_change(chart)
    assert figure["session_date"] == "2026-12-24"

    recorded, _ = completed_sessions(chart, contract["markets"].get(exchange), at, contract["settle_minutes"])
    assert (recorded[-1].session_date.isoformat() == "2026-12-24") is finished
    moving = _moving_at(symbol, chart, figure["session_date"], at)
    if finished:
        assert moving is None
        assert recorded[-1].close == figure["price"]
    else:
        assert datetime.fromisoformat(moving).timestamp() == chart["meta"]["regularMarketTime"]


def test_a_moving_price_with_no_trade_time_gives_the_time_it_was_read():
    from workers.stock_scanner.market_context import _moving_at

    now = datetime(2026, 12, 24, 14, 15, tzinfo=timezone.utc)
    assert _moving_at("GC=F", {"meta": {"exchangeTimezoneName": "America/New_York"}}, "2026-12-24", now) == now.isoformat()


def test_the_snapshot_times_only_the_markets_home_shows(monkeypatch):
    from workers.stock_scanner import market_context

    moving = {"GC=F": "2026-12-24T14:05:00+00:00", "CL=F": "2026-12-24T14:05:00+00:00"}
    monkeypatch.setattr(
        market_context, "_fetch_yahoo", lambda symbol: {"price": 100.0, "change_pct": 0.1, "session_date": "2026-12-24", "moving_at": moving.get(symbol)}
    )
    monkeypatch.setattr(market_context, "_fetch_crypto_btc", lambda: {})
    monkeypatch.setattr(market_context, "_fetch_fear_greed", lambda: (None, None))
    assert market_context.build_market_context().to_dict()["moving_at"] == {"gold": "2026-12-24T14:05:00+00:00"}
