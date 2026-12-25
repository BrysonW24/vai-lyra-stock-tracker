"""The price read asks Yahoo once a stock. The real yfinance runs here against a made-up Yahoo that counts."""
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest

from workers.stock_scanner.call_outcomes import YahooHistory
from workers.stock_scanner.market_data import YFinanceProvider, known_timezone
from workers.stock_scanner.same_company import AnotherCompany

yf_cache = pytest.importorskip("yfinance.cache")
yf_data = pytest.importorskip("yfinance.data")

FIRST_BAR = int(datetime(2026, 12, 21, 14, 30, tzinfo=timezone.utc).timestamp())

# A symbol named here is answered with these trading days instead of the five bars above: see `sessions`.
SESSIONS: dict[str, list[dict]] = {}


def sessions(zone, days, opens, bars):
    """Hourly bars for whole trading days, as the exchange's own clock has them: each day opens at `opens`
    (hour, minute) local time and has `bars` hourly bars. Yahoo sends plain seconds since 1970 and each day's hours."""
    local = ZoneInfo(zone)
    out = []
    for year, month, day in days:
        opened = datetime(year, month, day, *opens, tzinfo=local)
        start = int(opened.timestamp())
        out.append({
            "times": [start + 3600 * n for n in range(bars)],
            "period": {"timezone": opened.tzname(), "start": start, "end": start + 3600 * bars, "gmtoffset": int(opened.utcoffset().total_seconds())},
        })
    return out


class Answer:
    status_code = 200
    text = "{}"

    def __init__(self, symbol, zone):
        if symbol in SESSIONS:
            self._body = self._days(symbol, zone, SESSIONS[symbol])
            return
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

    @staticmethod
    def _days(symbol, zone, days):
        times = [moment for day in days for moment in day["times"]]
        prices = [100.0 + n for n in range(len(times))]
        last = days[-1]["period"]
        return {"chart": {"error": None, "result": [{
            "meta": {
                "symbol": symbol, "currency": "AUD" if symbol.endswith(".AX") else "USD", "exchangeTimezoneName": zone,
                "instrumentType": "EQUITY", "longName": "Made Up Ltd", "priceHint": 2, "dataGranularity": "1h",
                "validRanges": ["1d", "5d", "1mo", "max"], "regularMarketTime": times[-1],
                # One entry a trading day, each with that day's own offset: the offset changes with the clocks.
                "tradingPeriods": [[day["period"]] for day in days],
                "currentTradingPeriod": {part: dict(last) for part in ("pre", "regular", "post")},
            },
            "timestamp": times,
            "indicators": {"quote": [{"open": prices, "high": prices, "low": prices, "close": prices, "volume": [1000] * len(times)}]},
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


def test_the_company_check_on_daily_prices_costs_no_request(yahoo, monkeypatch):
    """Daily bars come without each day's trading hours, and yfinance's own way to the name then asks Yahoo once more."""
    asked, _ = yahoo
    days = sessions("America/New_York", [(2026, 12, 21), (2026, 12, 22), (2026, 12, 23)], (9, 30), 1)
    for symbol in ("AAPL", "MSFT"):
        monkeypatch.setitem(SESSIONS, symbol, days)
    whole = Answer.json

    def daily(self):
        body = whole(self)
        body["chart"]["result"][0]["meta"].pop("tradingPeriods", None)
        return body

    monkeypatch.setattr(Answer, "json", daily)
    assert YahooHistory().daily_closes("MSFT", "2026-12-18")
    unchecked = len(asked)
    asked.clear()
    history = YahooHistory({"AAPL": "Kestrel Launch"})  # the made-up Yahoo calls it Made Up Ltd
    for _ in range(2):
        with pytest.raises(AnotherCompany):
            history.daily_closes("AAPL", "2026-12-18")
    assert len(asked) == unchecked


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


# The scan reads 180 days of hourly bars, so every scan from October to March spans a clock change. Sydney put its
# clocks forward on Sunday 4 October 2026: the ASX opens at 10am local on both sides, which is midnight UTC on the
# Friday before and 11pm UTC on the Sunday. New York put its clocks back on Sunday 1 November 2026.
CLOCK_CHANGES = [
    ("CBA.AX", "Australia/Sydney", [(2026, 10, 2), (2026, 10, 5)], (10, 0), 6,
     [datetime(2026, 10, 2, 0, tzinfo=timezone.utc), datetime(2026, 10, 4, 23, tzinfo=timezone.utc)]),
    ("AAPL", "America/New_York", [(2026, 10, 30), (2026, 11, 2)], (9, 30), 7,
     [datetime(2026, 10, 30, 13, 30, tzinfo=timezone.utc), datetime(2026, 11, 2, 14, 30, tzinfo=timezone.utc)]),
]


@pytest.mark.parametrize(("symbol", "zone", "days", "opens", "bars", "opened_utc"), CLOCK_CHANGES, ids=["asx", "us"])
def test_bars_either_side_of_a_clock_change_are_the_same_with_one_request_as_with_two(yahoo, monkeypatch, symbol, zone, days, opens, bars, opened_utc):
    asked, store = yahoo
    monkeypatch.setitem(SESSIONS, symbol, sessions(zone, days, opens, bars))

    # Today's way: the timezone cannot be kept, so yfinance asks Yahoo for it first. Two requests.
    with monkeypatch.context() as today:
        today.setattr(store, "store", lambda key, value: (_ for _ in ()).throw(OSError("read-only")) if len(asked) == 0 else None)
        before = YFinanceProvider().fetch_ohlcv(symbol, "1h", 180)
    assert len(asked) == 2 and symbol not in store.zones

    # The new way, on a machine that has never run a scan: Lyra supplies the timezone. One request.
    asked.clear()
    after = YFinanceProvider().fetch_ohlcv(symbol, "1h", 180)
    assert len(asked) == 1 and store.zones[symbol] == zone

    assert after == before
    assert len(after) == bars * 2
    hour = timedelta(hours=1)
    assert [candle.candle_time for candle in after] == [opened + hour * n for opened in opened_utc for n in range(bars)]
    # On the exchange's own clock each day opens at the same time, though an hour apart in UTC.
    local = ZoneInfo(zone)
    assert {(candle.candle_time.astimezone(local).hour, candle.candle_time.astimezone(local).minute) for candle in after[::bars]} == {opens}


def test_a_wrong_timezone_already_kept_does_not_move_an_asx_bar_across_the_clock_change(yahoo, monkeypatch):
    asked, store = yahoo
    monkeypatch.setitem(SESSIONS, "CBA.AX", sessions("Australia/Sydney", [(2026, 10, 2), (2026, 10, 5)], (10, 0), 6))
    store.zones["CBA.AX"] = "America/Chicago"
    candles = YFinanceProvider().fetch_ohlcv("CBA.AX", "1h", 180)
    assert len(asked) == 1 and len(candles) == 12
    assert [candle.candle_time for candle in candles[::6]] == [datetime(2026, 10, 2, 0, tzinfo=timezone.utc), datetime(2026, 10, 4, 23, tzinfo=timezone.utc)]
