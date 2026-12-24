"""The price read asks Yahoo once a stock. The real yfinance runs here against a made-up Yahoo that counts."""
from datetime import datetime, timezone

import pytest

from workers.stock_scanner.market_data import YFinanceProvider, known_timezone

yf_cache = pytest.importorskip("yfinance.cache")
yf_data = pytest.importorskip("yfinance.data")

FIRST_BAR = int(datetime(2026, 12, 21, 14, 30, tzinfo=timezone.utc).timestamp())


class Answer:
    status_code = 200
    text = "{}"

    def __init__(self, symbol, zone):
        times = [FIRST_BAR + 3600 * n for n in range(5)]
        prices = [100.0 + n for n in range(5)]
        self._body = {"chart": {"error": None, "result": [{
            "meta": {
                "symbol": symbol, "currency": "USD", "exchangeTimezoneName": zone, "instrumentType": "EQUITY", "longName": "Made Up Inc.",
                "priceHint": 2, "dataGranularity": "1h", "validRanges": ["1d", "5d", "1mo", "max"], "regularMarketTime": times[-1],
                # Yahoo sends each day's trading hours with hourly bars (read from its real answers for AAPL and CBA.AX on
                # 24 December 2026). Without them yfinance asks once more, as it does for daily bars.
                "tradingPeriods": [[{"timezone": "EST", "start": times[0], "end": times[-1], "gmtoffset": -18000}]],
                "currentTradingPeriod": {part: {"start": times[0], "end": times[-1], "timezone": "EST", "gmtoffset": -18000} for part in ("pre", "regular", "post")},
            },
            "timestamp": times,
            "indicators": {"quote": [{"open": prices, "high": prices, "low": prices, "close": prices, "volume": [1000] * 5}]},
        }]}}

    def json(self):
        return self._body


class Store:
    """The timezone cache of a machine that has never run a scan."""

    def __init__(self):
        self.zones = {}

    def lookup(self, key):
        return self.zones.get(key)

    def store(self, key, value):
        self.zones[key] = value


@pytest.fixture
def yahoo(monkeypatch):
    asked = []
    store = Store()

    def answer(self, url, params=None, timeout=30):
        symbol = url.rsplit("/", 1)[-1]
        asked.append((symbol, dict(params or {})))
        return Answer(symbol, "Australia/Sydney" if symbol.endswith(".AX") else "America/New_York")

    monkeypatch.setattr(yf_data.YfData, "get", answer)
    monkeypatch.setattr(yf_data.YfData, "cache_get", answer)
    monkeypatch.setattr(yf_cache._TzCacheManager, "_tz_cache", store)
    return asked, store


@pytest.mark.parametrize("symbol", ["AAPL", "BRK-B", "CBA.AX", "360.AX"])
def test_a_us_or_asx_share_costs_one_request_and_its_bars_keep_yahoos_times(yahoo, symbol):
    asked, _ = yahoo
    candles = YFinanceProvider().fetch_ohlcv(symbol, "1h", 180)
    assert len(asked) == 1 and asked[0][0] == symbol and asked[0][1]["range"] == "180d"
    assert candles[0].candle_time == datetime(2026, 12, 21, 14, 30, tzinfo=timezone.utc)
    assert [candle.close for candle in candles][:2] == [100.0, 101.0]


def test_anything_else_is_still_asked_about_as_before(yahoo):
    asked, _ = yahoo
    assert YFinanceProvider().fetch_ohlcv("^GSPC", "1h", 180)
    assert len(asked) == 2


def test_a_timezone_already_kept_is_left_alone(yahoo):
    asked, store = yahoo
    store.zones["AAPL"] = "America/Chicago"
    assert YFinanceProvider().fetch_ohlcv("AAPL", "1h", 180)
    assert len(asked) == 1 and store.zones["AAPL"] == "America/Chicago"


def test_when_the_timezone_cannot_be_kept_the_prices_still_come(yahoo, monkeypatch):
    asked, store = yahoo
    monkeypatch.setattr(store, "store", lambda key, value: (_ for _ in ()).throw(OSError("read-only")) if len(asked) == 0 else None)
    assert YFinanceProvider().fetch_ohlcv("AAPL", "1h", 180)
    assert len(asked) == 2


@pytest.mark.parametrize(("symbol", "zone"), [
    ("AAPL", "America/New_York"), ("BRK-B", "America/New_York"), ("CBA.AX", "Australia/Sydney"), ("A2M.AX", "Australia/Sydney"),
    ("^GSPC", None), ("^AXJO", None), ("BTC-USD", None), ("AUDUSD=X", None), ("GC=F", None), ("SHEL.L", None), ("", None),
])
def test_only_plain_us_and_asx_shares_have_a_known_timezone(symbol, zone):
    assert known_timezone(symbol) == zone
