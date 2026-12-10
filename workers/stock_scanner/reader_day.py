"""The reader's own calendar day (board row 529: times are the reader's, never UTC).

An account saves a timezone with its alert preferences (default Australia/Sydney, the product's
default). Anything a reader sees or is affected by - the date on a message, a dedupe day, the end of
a period - is decided on that zone's calendar, not on the UTC day, which for a Sydney reader is
still yesterday until about 10-11am.

`load_user_alert_preferences` calls `remember_zone`, so any job that has read a reader's
preferences can ask `reader_zone(user_id)` without another read.
"""

from __future__ import annotations

from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

DEFAULT_ZONE = "Australia/Sydney"

_known: dict[str, str] = {}


def zone_of(name: object) -> ZoneInfo:
    """A valid zone for `name`, else the default - a bad string never breaks a send."""
    try:
        if name:
            return ZoneInfo(str(name))
    except Exception:  # noqa: BLE001 - unknown zone falls back, as the router does
        pass
    return ZoneInfo(DEFAULT_ZONE)


def remember_zone(user_id: str, name: object) -> None:
    if user_id and name:
        _known[user_id] = str(name)


def reader_zone(user_id: str | None) -> ZoneInfo:
    return zone_of(_known.get(user_id or ""))


def reader_date(now: datetime | None = None, user_id: str | None = None, zone: ZoneInfo | None = None) -> date:
    """The calendar date at `now` for this reader."""
    moment = now or datetime.now(timezone.utc)
    return moment.astimezone(zone or reader_zone(user_id)).date()
