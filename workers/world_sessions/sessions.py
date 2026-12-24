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


def load_contract(path: Path = CONTRACT) -> dict[str, Any]:
    return json.loads(path.read_text())


@dataclass(frozen=True)
class Session:
    session_date: date
    close: float
    source: str  # "bar" or "last_trade"
    # A weekday the source returned with no close sits between this session and the one before it,
    # so the close before is not the previous session's.
    after_gap: bool = False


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
    unpriced: set[date] = set()
    for stamp, close in zip(stamps, quotes):
        if not isinstance(stamp, (int, float)):
            continue
        price = _price(close)
        day = datetime.fromtimestamp(stamp, zone).date()
        if price is None:
            unpriced.add(day)
            continue
        by_day[day] = Session(day, price, "bar")  # a repeated day: the later price wins

    # Just after a close Yahoo often has the last price before it has written the day's bar.
    trade, traded = _price(meta.get("regularMarketPrice")), meta.get("regularMarketTime")
    if market is not None and trade is not None and isinstance(traded, (int, float)) and by_day:
        day = datetime.fromtimestamp(traded, zone).date()
        if day > max(by_day):
            by_day[day] = Session(day, trade, "last_trade")

    # A weekend or a holiday the source did not return is not a gap; a returned weekday with no price is.
    empty = sorted(day for day in unpriced if day not in by_day and day.weekday() < 5)
    finished: list[Session] = []
    earlier: date | None = None
    for day, session in sorted(by_day.items()):
        if now < closed_at(day, market, zone, settle_minutes):
            continue
        gap = earlier is not None and any(earlier < missing < day for missing in empty)
        finished.append(Session(session.session_date, session.close, session.source, gap))
        earlier = day
    return finished, zone_name


def rows_for(instrument: dict[str, Any], sessions: list[Session], zone_name: str, after: date | None, now: datetime, restated: set[date] = frozenset()) -> list[dict[str, Any]]:
    """Rows to upsert: every session from `after` on (all of them the first time), and any restated one.

    A session that follows a skipped one carries no previous close and no change: the close before it
    belongs to an older session, and a two-session move must not be stored as one session's.
    """
    unit = "points" if instrument["kind"] == "rate" else "percent"
    rows: list[dict[str, Any]] = []
    previous: float | None = None
    for session in sessions:
        if session.after_gap:
            previous = None
        if after is None or session.session_date >= after or session.session_date in restated:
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
