"""Single-name moves and drawdowns, from the hourly candles the scanner already stores. Pure: no network.

Only the shared scanned universe is ever looked at, never a name a reader added by hand: market_events can
be read by anyone, so a row about a name that exists only because someone holds it would say who holds what.
A session counts only once its exchange has closed, and a name with too few bars that day has no session.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, time
from typing import Any
from zoneinfo import ZoneInfo

_ASIA = {"AX": "Australia/Sydney", "T": "Asia/Tokyo", "KS": "Asia/Seoul", "KQ": "Asia/Seoul", "TW": "Asia/Taipei", "HK": "Asia/Hong_Kong", "SI": "Asia/Singapore"}
_EUROPE = {"L": "Europe/London", "PA": "Europe/Paris", "DE": "Europe/Berlin", "AS": "Europe/Amsterdam", "MI": "Europe/Rome", "SW": "Europe/Zurich", "ST": "Europe/Stockholm"}
# Local clock time after which that day's bars are final, whatever the exchange's own close.
FINAL_AFTER = time(17, 0)


def suffix_of(symbol: str) -> str:
    return symbol.rsplit(".", 1)[1].upper() if "." in symbol else ""


def region_of(symbol: str) -> str:
    suffix = suffix_of(symbol)
    return "asia" if suffix in _ASIA else "europe" if suffix in _EUROPE else "us"


def zone_of(symbol: str) -> ZoneInfo:
    suffix = suffix_of(symbol)
    return ZoneInfo(_ASIA.get(suffix) or _EUROPE.get(suffix) or "America/New_York")


def daily_closes(symbol: str, candles: list[dict[str, Any]], now: datetime, min_bars: int) -> list[dict[str, Any]]:
    """One row per finished exchange date, oldest first: {date, close, bars, read_at, source}.

    `candles` are stored rows (candle_time, close, created_at, source). The close is that date's last bar.
    """
    zone = zone_of(symbol)
    local_now = now.astimezone(zone)
    by_day: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for candle in candles:
        if candle.get("close") is None:
            continue
        stamp = datetime.fromisoformat(str(candle["candle_time"]).replace("Z", "+00:00"))
        by_day[stamp.astimezone(zone).date().isoformat()].append({**candle, "_at": stamp})
    days = []
    for day in sorted(by_day):
        bars = sorted(by_day[day], key=lambda bar: bar["_at"])
        finished = day < local_now.date().isoformat() or (day == local_now.date().isoformat() and local_now.time() >= FINAL_AFTER)
        if not finished or len(bars) < min_bars:
            continue
        last = bars[-1]
        days.append({"date": day, "close": float(last["close"]), "bars": len(bars), "read_at": last.get("created_at") or last["candle_time"], "source": last.get("source")})
    return days


def _figure(symbol: str, previous: dict[str, Any], today: dict[str, Any]) -> dict[str, Any]:
    return {"symbol": symbol, "previous_close": previous["close"], "close": today["close"], "change": round((today["close"] / previous["close"] - 1) * 100, 2), "read_at": today["read_at"], "source": today["source"]}


def _event(kind: str, symbol: str, day: str, move: float, threshold: float, figure: dict[str, Any], **evidence: Any) -> dict[str, Any]:
    return {
        "id": f"{kind}:{symbol}:{day}",
        "kind": kind,
        "subject": symbol,
        "region": region_of(symbol),
        "session_date": day,
        "direction": "up" if move > 0 else "down",
        "move_pct": round(move, 2),
        "threshold_pct": threshold,
        "strength": round(abs(move) / threshold, 2),
        "tickers": [symbol],
        "themes": [],
        "evidence": {"names": [figure], "missing": [], **evidence},
        "thread_key": f"{symbol}:{'up' if move > 0 else 'down'}",
    }


def detect_name(symbol: str, closes: list[dict[str, Any]], rules: dict[str, Any], since: str) -> list[dict[str, Any]]:
    """Events for one name on finished sessions dated `since` or later.

    One-day move: close to close, either direction, at or past `one_day_pct`.
    Drawdown: the close is at least `drawdown_pct` under the highest close of the sessions up to and
    including it (`drawdown_window_sessions`), and the session before was not: it fires once, on the day
    the line is first crossed. A name with fewer sessions than the window has no drawdown, never a guess.
    """
    events: list[dict[str, Any]] = []
    window = int(rules["drawdown_window_sessions"])

    def under_high(index: int) -> float | None:
        if index + 1 < window:
            return None
        high = max(row["close"] for row in closes[index + 1 - window:index + 1])
        return (closes[index]["close"] / high - 1) * 100 if high > 0 else None

    for i in range(1, len(closes)):
        today, previous = closes[i], closes[i - 1]
        if today["date"] < since or previous["close"] <= 0:
            continue
        figure = _figure(symbol, previous, today)
        if abs(figure["change"]) >= float(rules["one_day_pct"]):
            events.append(_event("name_move", symbol, today["date"], figure["change"], float(rules["one_day_pct"]), figure))
        line = -float(rules["drawdown_pct"])
        now_under, before_under = under_high(i), under_high(i - 1)
        if now_under is not None and now_under <= line and (before_under is None or before_under > line):
            high = max(row["close"] for row in closes[i + 1 - window:i + 1])
            events.append(_event("drawdown", symbol, today["date"], now_under, float(rules["drawdown_pct"]), figure, high_close=high, window_sessions=window))
    return events
