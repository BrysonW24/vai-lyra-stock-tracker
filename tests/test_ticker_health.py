"""A symbol that has stopped being the company, or stopped trading, is not scored."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest

from workers.stock_scanner.models import Candle, Ticker
from workers.stock_scanner.ticker_health import unhealthy_reason

NOW = datetime(2026, 12, 7, 15, tzinfo=timezone.utc)  # a Monday


def _bar(day: str) -> Candle:
    return Candle(symbol="X", timeframe="1h", candle_time=datetime.fromisoformat(f"{day}T20:00:00+00:00"),
                  open=1, high=1, low=1, close=1, adjusted_close=1, volume=1, source="yfinance")


def _reason(symbol: str, company: str, name: str | None, kind: str = "EQUITY", last: str = "2026-12-04"):
    ticker = Ticker(symbol=symbol, provider_symbol=symbol, company_name=company)
    return unhealthy_reason(ticker, [_bar(last)], {"name": name, "type": kind}, NOW)


def test_a_symbol_reused_by_a_fund_is_caught() -> None:
    reason = _reason("ANSS", "Ansys", "Leverage Shares 1X Short Anthropic Daily ETF", "ETF")

    assert reason and "fund" in reason


def test_a_symbol_reused_by_another_company_is_caught() -> None:
    assert _reason("XYZ", "Confluent", "Harbor Mining Limited")


@pytest.mark.parametrize(
    "symbol, company, name",
    [
        ("GOOGL", "Alphabet Class A", "Alphabet Inc."),
        ("MSTR", "MicroStrategy", "Strategy Inc"),
        ("AMD", "AMD", "Advanced Micro Devices, Inc."),
        ("TSM", "TSMC", "Taiwan Semiconductor Manufacturing Company Limited"),
        ("P", "Everpure", "Everpure, Inc."),
        ("NVDA", "NVDA", "NVIDIA Corporation"),
        ("ZZZ", "Zed", None),
    ],
)
def test_ordinary_name_differences_are_not_flagged(symbol, company, name) -> None:
    assert _reason(symbol, company, name) is None


def test_bars_that_stopped_arriving_are_stale_but_a_holiday_week_is_not() -> None:
    assert "trading days" in _reason("QRVO", "Qorvo", "Qorvo, Inc.", last="2026-10-02")
    assert _reason("QRVO", "Qorvo", "Qorvo, Inc.", last="2026-11-30") is None  # five weekdays ago
