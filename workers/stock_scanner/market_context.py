"""
Market context snapshot module - fetches free market data and derives regime classification.

Sources:
- Indices (S&P 500, Nasdaq, Dow), Volatility (VIX), Bonds (10Y yield): Yahoo Finance v8 chart endpoint (no key required)
- FX (USD index via EURUSD proxy): Yahoo Finance
- Commodities (Gold, Oil): Yahoo Finance
- Crypto (BTC): CoinGecko API (free tier, no key required)
- Fear & Greed Index: alternative.me API (free, no key required)

Regime classification: deterministic rules over index momentum, volatility, and sentiment.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timezone, timedelta
import logging
from typing import Any, Optional
from zoneinfo import ZoneInfo

import requests

from workers.world_sessions.sessions import closed_at, load_contract, skipped_between

logger = logging.getLogger(__name__)

# Five daily bars, not two: the change is computed from the bars (see _session_change), and a
# holiday or a null forming bar must still leave two real sessions in the window.
YAHOO_URL = "https://query1.finance.yahoo.com/v8/finance/chart/{}?interval=1d&range=5d"
YAHOO_HEADERS = {"User-Agent": "Mozilla/5.0"}
COINGECKO_URL = "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true"
FEAR_GREED_URL = "https://api.alternative.me/fng/?limit=1"

TIMEOUT = 10


@dataclass(frozen=True)
class MarketSnapshot:
    """Clean market context with % changes and regime classification."""
    captured_at: datetime
    sp500_price: Optional[float]
    sp500_change_pct: Optional[float]
    nasdaq_price: Optional[float]
    nasdaq_change_pct: Optional[float]
    dow_price: Optional[float]
    dow_change_pct: Optional[float]
    vix_price: Optional[float]
    vix_change_pct: Optional[float]
    yield_10y: Optional[float]
    yield_10y_change_pct: Optional[float]
    gold_price: Optional[float]
    gold_change_pct: Optional[float]
    oil_price: Optional[float]
    oil_change_pct: Optional[float]
    btc_price: Optional[float]
    btc_change_pct: Optional[float]
    # AUD/USD matters uniquely here: the audience is Australian holding US stocks, so
    # this pair converts every USD return into what the user actually banks. Feeds the
    # macro companions and the weekly report's AUD-terms line.
    audusd_price: Optional[float]
    audusd_change_pct: Optional[float]
    # ASX 200: the user's local market backdrop (feeds the macro strip's live overlay).
    axjo_price: Optional[float]
    axjo_change_pct: Optional[float]
    fear_greed_index: Optional[int]
    fear_greed_label: Optional[str]
    regime: str  # 'risk_on', 'neutral', 'risk_off'
    # The US session the index changes belong to (exchange-local date of the S&P 500's latest
    # daily bar). Lets a reader pair this snapshot with the right trading day instead of guessing
    # from captured_at - after the close, and all weekend, the changes describe the last session.
    us_session_date: Optional[str] = None
    # The Nasdaq 100, which Home's Markets tape names; nasdaq_* above is the Composite (^IXIC),
    # which the regime reads. Defaulted so a snapshot built without it is still whole.
    ndx_price: Optional[float] = None
    ndx_change_pct: Optional[float] = None
    # The exchange's own trading day of each Yahoo figure, by the name its price is stored under. The
    # ASX, the US indices and gold futures are often on different days, so one day cannot stand for all.
    # A figure whose day was not read is left out.
    session_dates: Optional[dict[str, str]] = None
    # When each figure whose session has not finished last traded (UTC). Gold futures trade almost round the
    # clock, so their price here is hours past the close the Commodities page shows. A figure with a day and
    # no entry here is that day's finished price.
    moving_at: Optional[dict[str, str]] = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "captured_at": self.captured_at.isoformat(),
            "us_session_date": self.us_session_date,
            "session_dates": self.session_dates or {},
            "moving_at": self.moving_at or {},
            "sp500_price": self.sp500_price,
            "sp500_change_pct": self.sp500_change_pct,
            "nasdaq_price": self.nasdaq_price,
            "nasdaq_change_pct": self.nasdaq_change_pct,
            "ndx_price": self.ndx_price,
            "ndx_change_pct": self.ndx_change_pct,
            "dow_price": self.dow_price,
            "dow_change_pct": self.dow_change_pct,
            "vix_price": self.vix_price,
            "vix_change_pct": self.vix_change_pct,
            "yield_10y": self.yield_10y,
            "yield_10y_change_pct": self.yield_10y_change_pct,
            "gold_price": self.gold_price,
            "gold_change_pct": self.gold_change_pct,
            "oil_price": self.oil_price,
            "oil_change_pct": self.oil_change_pct,
            "btc_price": self.btc_price,
            "btc_change_pct": self.btc_change_pct,
            "audusd_price": self.audusd_price,
            "audusd_change_pct": self.audusd_change_pct,
            "axjo_price": self.axjo_price,
            "axjo_change_pct": self.axjo_change_pct,
            "fear_greed_index": self.fear_greed_index,
            "fear_greed_label": self.fear_greed_label,
            "regime": self.regime,
        }


# The Yahoo figures that trade the US cash calendar. The 10-year yield, gold and oil futures, the
# Australian dollar and the ASX 200 keep other hours and holidays, so they are judged by the bars returned.
US_CALENDAR_SYMBOLS = frozenset({"^GSPC", "^IXIC", "^NDX", "^DJI", "^VIX"})


# The markets Home can show, the only ones whose last trade time is stored: this row is written every hour.
HOME_MARKETS = ("sp500", "nasdaq", "ndx", "dow", "axjo", "gold")


def us_listed(meta: dict[str, Any]) -> bool:
    """A stock or fund on a US exchange, from the chart's own description of itself."""
    kind = str(meta.get("instrumentType") or "").upper()
    return meta.get("exchangeTimezoneName") == "America/New_York" and kind in ("EQUITY", "ETF", "MUTUALFUND")


def _session_change(result: dict[str, Any], us_calendar: bool = False) -> dict[str, Any]:
    """Price, one-session % change and the session's date from a Yahoo v8 chart result.

    The change is the latest session's close (or live price) against the close of the session
    before it, read from the daily bars. It is NOT taken from `meta.chartPreviousClose`: with a
    multi-day range that field is the close before the whole range, so outside market hours the
    "daily" change was really a two-session change (measured 2026-10-05: S&P 500 stored +0.93%
    against a true +0.73%) - wrong for the entire Australian day, every day. Bars with a null
    close (a forming bar, a holiday placeholder) are skipped, and the previous session is found
    by exchange-local date so a duplicated live bar for today is never mistaken for yesterday.

    A change is a one-session change only when no session was skipped between the session and the
    close it would be measured from. When one was, the move spans more than one session, so the
    change is not known (None, never zero) and `measured_from` names the day of that earlier close.
    What counts as skipped is `skipped_between`: with `us_calendar` the US market calendar decides
    (a holiday never blanks the next move; a trading day left out always does), otherwise a weekday
    bar returned with no close does, and a weekend or an absent day does not.
    """
    meta = result.get("meta") or {}
    price = meta.get("regularMarketPrice")
    offset = timedelta(seconds=int(meta.get("gmtoffset") or 0))
    timestamps = result.get("timestamp") or []
    quote = ((result.get("indicators") or {}).get("quote") or [{}])[0]
    closes = quote.get("close") or []
    dated = [
        ((datetime.fromtimestamp(ts, tz=timezone.utc) + offset).date(), close)
        for ts, close in zip(timestamps, closes)
        if ts is not None
    ]
    bars = [(day, close) for day, close in dated if close is not None]
    priced = {day for day, _ in bars}
    # Weekday sessions the source returned with no close at all.
    empty = {day for day, close in dated if close is None and day not in priced and day.weekday() < 5}
    if price is None or not bars:
        return {"price": price, "change_pct": None, "session_date": None, "settled": False}
    # Right after a close Yahoo often has the session's daily bar with a null close while the price
    # (regularMarketPrice at regularMarketTime) is already that session's - measured for GOOG on
    # 2026-10-13: last trade Mon 12 Oct 16:00:02, Monday's bar null. The session is the trading day
    # of the price, and the change is against the last settled close before it; the reading is
    # marked unsettled. Taking the last non-null bar instead dated the price to Friday and measured
    # it against Thursday - a two-session change under the wrong date.
    traded = meta.get("regularMarketTime")
    trade_day = (datetime.fromtimestamp(int(traded), tz=timezone.utc) + offset).date() if traded else None
    if trade_day is not None and trade_day > bars[-1][0]:
        session_date, (previous_day, previous), settled = trade_day, bars[-1], False
    else:
        session_date, settled = bars[-1][0], True
        previous_day, previous = next(((day, close) for day, close in reversed(bars) if day < session_date), (None, None))
    if not previous:
        return {"price": price, "change_pct": None, "session_date": session_date.isoformat(), "settled": settled}
    if skipped_between(previous_day, session_date, empty, us_calendar):
        return {
            "price": price,
            "change_pct": None,
            "session_date": session_date.isoformat(),
            "settled": settled,
            "measured_from": previous_day.isoformat(),
        }
    return {
        "price": price,
        "change_pct": ((price - previous) / previous) * 100,
        "session_date": session_date.isoformat(),
        "settled": settled,
    }


def _moving_at(symbol: str, result: dict[str, Any], session_date: Optional[str], now: datetime) -> Optional[str]:
    """When the figure last traded, if its session has not finished; None once it has.

    Finished is `closed_at`, the rule the recorded closes use, so a figure called a close here is one the
    Commodities page and the World board would call a close too.
    """
    if not session_date:
        return None
    contract = load_contract()
    # The Composite is not in the contract; it keeps the Nasdaq 100's hours.
    listed = "^NDX" if symbol == "^IXIC" else symbol
    exchange = next((row["exchange"] for row in contract["instruments"] if row["symbol"] == listed), None)
    market = contract["markets"].get(exchange) if exchange else None
    meta = result.get("meta") or {}
    zone = ZoneInfo((market or {}).get("timezone") or meta.get("exchangeTimezoneName") or "UTC")
    if now >= closed_at(date.fromisoformat(session_date), market, zone, contract["settle_minutes"]):
        return None
    traded = meta.get("regularMarketTime")
    return (datetime.fromtimestamp(int(traded), tz=timezone.utc) if traded else now).isoformat()


def _fetch_yahoo(symbol: str) -> dict[str, Any]:
    """Fetch price, one-session % change and session date for a Yahoo Finance symbol.
    Returns None values on failure."""
    try:
        resp = requests.get(
            YAHOO_URL.format(symbol),
            headers=YAHOO_HEADERS,
            timeout=TIMEOUT,
        )
        resp.raise_for_status()
        data = resp.json()
        result = data["chart"]["result"][0]
        figure = _session_change(result, us_calendar=symbol in US_CALENDAR_SYMBOLS)
        return {**figure, "moving_at": _moving_at(symbol, result, figure["session_date"], datetime.now(timezone.utc))}
    except Exception as e:
        logger.warning(f"Failed to fetch {symbol}: {e}")
        return {"price": None, "change_pct": None, "session_date": None}


def _fetch_crypto_btc() -> dict[str, Optional[float]]:
    """Fetch BTC price and 24h % change from CoinGecko."""
    try:
        resp = requests.get(COINGECKO_URL, timeout=TIMEOUT)
        resp.raise_for_status()
        data = resp.json()
        btc_data = data.get("bitcoin", {})
        price = btc_data.get("usd")
        change_pct = btc_data.get("usd_24h_change")
        if price is None:
            return {"price": None, "change_pct": None}
        # No 24-hour change in the reply is not known, which is never a zero.
        return {"price": price, "change_pct": change_pct}
    except Exception as e:
        logger.warning(f"Failed to fetch BTC: {e}")
        return {"price": None, "change_pct": None}


def _fetch_fear_greed() -> tuple[Optional[int], Optional[str]]:
    """Fetch Fear & Greed Index from alternative.me."""
    try:
        resp = requests.get(FEAR_GREED_URL, timeout=TIMEOUT)
        resp.raise_for_status()
        data = resp.json()
        entry = data["data"][0]
        value = int(entry["value"])
        label = entry["value_classification"]
        return value, label
    except Exception as e:
        logger.warning(f"Failed to fetch Fear & Greed: {e}")
        return None, None


def _classify_regime(
    sp500_change: Optional[float],
    nasdaq_change: Optional[float],
    dow_change: Optional[float],
    vix_price: Optional[float],
    fear_greed: Optional[int],
) -> str:
    """
    Deterministic regime classification.

    Rules:
    - risk_off: VIX > 25 OR 2+ indices down
    - risk_on: VIX < 15 AND no index down
    - neutral: otherwise

    The Fear & Greed figure is the CRYPTO index (alternative.me), so it plays no part here: a stock
    regime is read from stock measures only (board row 412). It is still recorded and shown as its own
    figure. `fear_greed` is accepted and ignored so existing callers keep working.
    """
    indices = [sp500_change, nasdaq_change, dow_change]
    indices_valid = [c for c in indices if c is not None]

    # Count down days
    down_count = sum(1 for c in indices_valid if c < 0)

    # Risk-off signals
    if vix_price is not None and vix_price > 25:
        return "risk_off"
    if len(indices_valid) >= 2 and down_count >= 2:
        return "risk_off"

    # Risk-on signals
    if (vix_price is not None and vix_price < 15 and
        down_count == 0):
        return "risk_on"

    return "neutral"


def build_market_context() -> MarketSnapshot:
    """
    Fetch all market data and return a clean snapshot with regime classification.
    Failures per source are caught and that value becomes None; missing data does not break the snapshot.
    """
    captured_at = datetime.now(timezone.utc)

    # Fetch indices
    sp500 = _fetch_yahoo("^GSPC")
    nasdaq = _fetch_yahoo("^IXIC")
    ndx = _fetch_yahoo("^NDX")
    dow = _fetch_yahoo("^DJI")

    # Fetch volatility and bonds
    vix = _fetch_yahoo("^VIX")
    yield_10y = _fetch_yahoo("^TNX")

    # Fetch commodities
    gold = _fetch_yahoo("GC=F")
    oil = _fetch_yahoo("CL=F")

    # FX: the AUD lens on USD holdings (same free Yahoo endpoint as the indices)
    audusd = _fetch_yahoo("AUDUSD=X")
    axjo = _fetch_yahoo("^AXJO")

    # Fetch crypto and sentiment
    btc = _fetch_crypto_btc()
    fear_greed, fear_label = _fetch_fear_greed()

    # Classify regime
    regime = _classify_regime(
        sp500.get("change_pct"),
        nasdaq.get("change_pct"),
        dow.get("change_pct"),
        vix.get("price"),
        fear_greed,
    )

    read = {
        "sp500": sp500, "nasdaq": nasdaq, "ndx": ndx, "dow": dow, "vix": vix, "yield_10y": yield_10y,
        "gold": gold, "oil": oil, "audusd": audusd, "axjo": axjo,
    }

    return MarketSnapshot(
        captured_at=captured_at,
        sp500_price=sp500.get("price"),
        sp500_change_pct=sp500.get("change_pct"),
        nasdaq_price=nasdaq.get("price"),
        nasdaq_change_pct=nasdaq.get("change_pct"),
        dow_price=dow.get("price"),
        dow_change_pct=dow.get("change_pct"),
        vix_price=vix.get("price"),
        vix_change_pct=vix.get("change_pct"),
        yield_10y=yield_10y.get("price"),
        yield_10y_change_pct=yield_10y.get("change_pct"),
        gold_price=gold.get("price"),
        gold_change_pct=gold.get("change_pct"),
        oil_price=oil.get("price"),
        oil_change_pct=oil.get("change_pct"),
        btc_price=btc.get("price"),
        btc_change_pct=btc.get("change_pct"),
        audusd_price=audusd.get("price"),
        audusd_change_pct=audusd.get("change_pct"),
        axjo_price=axjo.get("price"),
        axjo_change_pct=axjo.get("change_pct"),
        fear_greed_index=fear_greed,
        fear_greed_label=fear_label,
        regime=regime,
        us_session_date=sp500.get("session_date"),
        ndx_price=ndx.get("price"),
        ndx_change_pct=ndx.get("change_pct"),
        session_dates={name: str(figure["session_date"]) for name, figure in read.items() if figure.get("session_date")},
        moving_at={name: str(read[name]["moving_at"]) for name in HOME_MARKETS if read[name].get("moving_at")},
    )
