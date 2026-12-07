"""Which daily bars are finished, and what each finished session moved. Pure: no network.

The rule that matters: a session is recorded only once its market has closed. Yahoo shows a
half-formed bar all day, so today's bar counts only after the close time in the shared contract
plus a settling margin. A market that trades round the clock (FX, futures, crypto) never closes,
so only its earlier days count.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

CONTRACT = Path(__file__).resolve().parents[2] / "contracts" / "world" / "instruments.json"
RESTATED = 0.02  # the smallest ordinary stock split is well above this; a late correction is below it


def load_contract(path: Path = CONTRACT) -> dict[str, Any]:
    return json.loads(path.read_text())


@dataclass(frozen=True)
class Session:
    session_date: date
    close: float
    source: str  # "bar" or "last_trade"


def _price(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value) if value > 0 and value != float("inf") else None


def closed_at(day: date, market: dict[str, str] | None, zone: ZoneInfo, settle_minutes: int) -> datetime:
    """The moment from which `day`'s bar may be recorded."""
    if market is None:
        return datetime.combine(day + timedelta(days=1), time(0), zone)
    hour, minute = (int(part) for part in market["close"].split(":"))
    return datetime.combine(day, time(hour, minute), zone) + timedelta(minutes=settle_minutes)


def completed_sessions(chart: dict[str, Any], market: dict[str, str] | None, now: datetime, settle_minutes: int) -> tuple[list[Session], str]:
    """Finished sessions from one Yahoo chart result, oldest first, and the zone they are dated in."""
    meta = chart.get("meta") or {}
    zone_name = (market or {}).get("timezone") or meta.get("exchangeTimezoneName") or "UTC"
    zone = ZoneInfo(zone_name)
    stamps = chart.get("timestamp") or []
    quotes = ((chart.get("indicators") or {}).get("quote") or [{}])[0].get("close") or []

    by_day: dict[date, Session] = {}
    for stamp, close in zip(stamps, quotes):
        price = _price(close)
        if price is None or not isinstance(stamp, (int, float)):
            continue
        day = datetime.fromtimestamp(stamp, zone).date()
        by_day[day] = Session(day, price, "bar")  # a repeated day: the later price wins

    # Just after a close Yahoo often has the last price before it has written the day's bar.
    trade, traded = _price(meta.get("regularMarketPrice")), meta.get("regularMarketTime")
    if market is not None and trade is not None and isinstance(traded, (int, float)) and by_day:
        day = datetime.fromtimestamp(traded, zone).date()
        if day > max(by_day):
            by_day[day] = Session(day, trade, "last_trade")

    finished = [s for day, s in sorted(by_day.items()) if now >= closed_at(day, market, zone, settle_minutes)]
    return finished, zone_name


def restated_days(stored: dict[date, float], sessions: list[Session]) -> list[date]:
    """Stored days whose close the source now gives differently: a split or another restatement.

    Yahoo's close is restated for splits and not for dividends, so a day that has already been
    stored does not otherwise move.
    """
    return [
        s.session_date for s in sessions
        if s.session_date in stored and abs(stored[s.session_date] / s.close - 1) > RESTATED
    ]


def rows_for(instrument: dict[str, Any], sessions: list[Session], zone_name: str, after: date | None, now: datetime) -> list[dict[str, Any]]:
    """Rows to upsert: every session from `after` on (all of them the first time)."""
    unit = "points" if instrument["kind"] == "rate" else "percent"
    rows: list[dict[str, Any]] = []
    previous: float | None = None
    for session in sessions:
        if after is None or session.session_date >= after:
            change = None
            if previous is not None:
                change = round(session.close - previous, 4) if unit == "points" else round((session.close / previous - 1) * 100, 4)
            rows.append({
                "symbol": instrument["symbol"],
                "session_date": session.session_date.isoformat(),
                "close": session.close,
                "previous_close": previous,
                "change": change,
                "unit": unit,
                "timezone": zone_name,
                "source": session.source,
                "read_at": now.astimezone(timezone.utc).isoformat(),
            })
        previous = session.close
    return rows
