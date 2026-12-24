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


US_MARKET_DAYS = CONTRACT.parents[1] / "us-market-days.json"
_us_days: dict[str, Any] | None = None


def us_sessions_between(earlier: date, later: date) -> list[date] | None:
    """The US trading days strictly between two dates, from the shared calendar (the NYSE full closes).

    None when either date is outside the years the calendar lists: past its end a holiday is not known,
    so nothing is claimed and the caller falls back to the bars the source returned.
    """
    global _us_days
    if _us_days is None:
        raw = json.loads(US_MARKET_DAYS.read_text())
        _us_days = {"start": date.fromisoformat(raw["start"]), "end": date.fromisoformat(raw["end"]), "closed": {date.fromisoformat(d) for d in raw["closed"]}}
    if earlier < _us_days["start"] or later > _us_days["end"]:
        return None
    days = (earlier + timedelta(days=n) for n in range(1, (later - earlier).days))
    return [day for day in days if day.weekday() < 5 and day not in _us_days["closed"]]


def skipped_between(earlier: date, later: date, empty: set[date] | list[date], us_calendar: bool) -> bool:
    """Was a session left out between two priced ones?

    A US-listed name is judged by the calendar, both ways: a holiday is never a gap, and a trading day
    with no priced bar is one whether the source returned it empty or not at all. Everything else is
    judged by what came back: a weekday bar with no close is a gap; a day that is simply absent is not,
    since without that market's calendar it cannot be told from a holiday.
    """
    if us_calendar:
        expected = us_sessions_between(earlier, later)
        if expected is not None:
            return bool(expected)
    return any(earlier < day < later for day in empty)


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


def completed_sessions(chart: dict[str, Any], market: dict[str, str] | None, now: datetime, settle_minutes: int, us_calendar: bool = False) -> tuple[list[Session], str]:
    """Finished sessions from one Yahoo chart result, oldest first, and the zone they are dated in.

    `us_calendar` says the instrument trades the US cash calendar, so a left-out session is found from it.
    """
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
        gap = earlier is not None and skipped_between(earlier, day, empty, us_calendar)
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
