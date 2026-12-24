"""The one counted path for a worker's scheduled read (board row 324).

The morning guide, the evening read and the operator's copy of the AI briefing go to the owner's chat
without passing the router, so the router's two-a-day summary budget never saw them. Founder ruling,
10 Dec: they stay outside the alert limit but get their own cap, one of each a day, and every send goes
through here so the cap and the counts cannot be skipped. A send is counted (message_ledger) and logged
(message_log) only here; the callers no longer do either.

The cap reads message_log: only a send Telegram accepted is a row, so a failed send can be retried. If
the log cannot be read the send goes ahead - a cap that cannot be checked never costs the reader their read.

One failed send does count: a read whose outcome is unknown (no clear answer came back, so it may have
arrived). It is on the record as a not-delivered row with an `unknown` event, and it uses up the day's one,
so a later firing never sends it a second time. A refused read does not count and can still be retried.
A not-delivered row whose kind cannot be read (no event, as before migration 126) counts as unknown.
"""

from __future__ import annotations

import logging
import os
from datetime import datetime, time, timezone
from typing import Any, Callable, Sequence
from zoneinfo import ZoneInfo

from workers.stock_scanner.config import Settings
from workers.stock_scanner.message_ledger import count_send
from workers.stock_scanner.message_log import NOT_DELIVERED, log_not_delivered, log_send
from workers.stock_scanner.telegram import TelegramResult, send_telegram_message

LOGGER = logging.getLogger(__name__)

# One of each a day. A type not listed is not a scheduled read and has no cap here.
SCHEDULED_READ_PER_DAY: dict[str, int] = {"morning_guide": 1, "daily_read": 1, "ai_briefing": 1}
DEFAULT_ZONE = "Australia/Sydney"
CAPPED = "capped"


def _local_day_start(now: datetime, zone: str) -> datetime:
    tz = ZoneInfo(zone)
    local = now.astimezone(tz)
    return datetime.combine(local.date(), time.min, tzinfo=tz).astimezone(timezone.utc)


def sent_today(client: Any, user_id: str | None, message_type: str, *, now: datetime | None = None, zone: str | None = None) -> int | None:
    """How many of this type the account has been sent on its own calendar day; None when that cannot be read."""
    if client is None or not user_id:
        return None
    moment = now or datetime.now(timezone.utc)
    start = _local_day_start(moment, zone or os.getenv("SUMMARY_TIMEZONE", "").strip() or DEFAULT_ZONE)
    try:
        rows = (
            client.table("message_log")
            .select("id")
            .eq("user_id", user_id)
            .eq("type", message_type)
            .gte("sent_at", start.isoformat())
            .execute()
            .data
        )
    except Exception:  # noqa: BLE001 - an unreadable log never blocks a read
        return None
    return len(rows or []) + _may_have_arrived(client, user_id, message_type, start)


def _may_have_arrived(client: Any, user_id: str, message_type: str, start: datetime) -> int:
    """How many of today's failed tries of this type may have arrived: every not-delivered row that an
    event does not say was refused. Never raises; with no such rows it is 0."""
    try:
        tries = (
            client.table("message_log")
            .select("id")
            .eq("user_id", user_id)
            .eq("type", f"{message_type}{NOT_DELIVERED}")
            .gte("sent_at", start.isoformat())
            .execute()
            .data
        ) or []
    except Exception:  # noqa: BLE001 - an unreadable log never blocks a read
        return 0
    ids = [row["id"] for row in tries if isinstance(row, dict) and row.get("id")]
    if not ids:
        return len(tries)
    try:
        events = client.table("message_events").select("message_id,value").eq("kind", "not_delivered").in_("message_id", ids).execute().data or []
    except Exception:  # noqa: BLE001 - a kind that cannot be read is unknown: never send it twice
        return len(tries)
    refused = {event.get("message_id") for event in events if event.get("value") in ("refused_retry", "refused_final")}
    return len(tries) - len(refused & set(ids))


def send_counted(
    client: Any,
    settings: Settings,
    *,
    user_id: str | None,
    message_type: str,
    messages: Sequence[str],
    chat_id: str | None,
    silent: bool = False,
    parse_mode: str | None = "HTML",
    markup_for: Callable[[int, int], dict[str, object] | None] | None = None,
    count_as: str | None = None,
    force: bool = False,
    now: datetime | None = None,
) -> TelegramResult:
    """Send `messages` (one or more parts of one read) to the chat, within the type's daily cap, and count and log the result.

    A forced run (the operator re-running a read on purpose) skips the cap but is still counted and logged. A
    "no read tonight" note is its own type (`daily_read_note`, `ai_briefing_note`): it has no cap and does not use up the read's.

    Returns the last part's result; sent_status is "capped" when the day's read has already gone (nothing is sent).
    All parts must be accepted for the read to count as sent."""
    cap = SCHEDULED_READ_PER_DAY.get(message_type)
    if cap is not None and not force:
        done = sent_today(client, user_id, message_type, now=now)
        if done is not None and done >= cap:
            LOGGER.info("%s not sent: %d already sent today (cap %d)", message_type, done, cap)
            return TelegramResult(sent_status=CAPPED, error_message=f"one {message_type} a day: already sent")
    result = TelegramResult(sent_status="skipped", error_message="nothing to send")
    accepted = 0
    for index, text in enumerate(messages):
        result = send_telegram_message(
            text, settings, chat_id=chat_id, silent=silent, parse_mode=parse_mode,
            reply_markup=markup_for(index, len(messages)) if markup_for else None,
        )
        if result.sent_status != "sent":
            break
        accepted += 1
    # count_send and log_send each ignore a status that is not a send (skipped), so the result goes in as it is.
    if accepted and result.sent_status != "sent":
        # A multi-part read that failed part-way: the parts that went are logged (not under the capped type, so the
        # retry can still send the whole read) rather than left as a retry that resends them unrecorded.
        log_send(client, user_id, f"{message_type}_part", "telegram", "sent")
    count_send(count_as or message_type, "telegram", result.sent_status)
    log_send(client, user_id, message_type, "telegram", result.sent_status)
    # A read that did not go is on the record as that, under a type of its own, so the cap still lets a retry send.
    log_not_delivered(client, user_id, message_type, "telegram", result.sent_status, result.error_message)
    return result
