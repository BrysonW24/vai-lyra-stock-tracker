"""The per-person message log, for what a worker sends itself (board row 105, migrations 081 + 082).

Messages that go through the app's notification router are logged there (src/lib/messaging/log.ts).
A row says that a message went and why in a few words, never its text. Logging never changes a send:
every failure is swallowed, and with the tables not applied nothing is written.

A send the channel did not accept is on the record too, once DELIVERY_RECOVERY is on: a row of its own
under the type `<type>_not_delivered` (so it is never counted as that type's send, and never uses up the
one-a-day cap), with one `not_delivered` event whose value is the kind of failure (migration 126). Before
126 is applied the event is refused and swallowed; the row's type still says what happened.
"""

from __future__ import annotations

import uuid
from typing import Any

from workers.stock_scanner.delivery_kind import kind_of, recovery_on

NOT_DELIVERED = "_not_delivered"
_OUTCOME = {
    "refused_retry": "was refused for now",
    "refused_final": "could not be delivered",
    "unknown": "may not have arrived",
}

_SCHEDULES = {
    "daily_read": "the evening read of the US session",
    "morning_guide": "your morning guide",
    "ai_briefing": "the evening AI briefing",
    "daily_read_note": "a note that tonight's read could not be written",
    "ai_briefing_note": "a note that tonight's briefing could not be written",
}
_RULES = {
    "portfolio_risk": "a risk check on your holdings",
    "portfolio_price_move": "a price move in a name you hold",
    "watchlist_price_move": "a price move on a name you watch",
}


def log_send(client: Any, user_id: str | None, message_type: str, channel: str, status: str, *, symbol: str | None = None) -> bool:
    """Log one account's copy. A send with no account, or one not accepted, is not logged."""
    if client is None or not user_id or status != "sent":
        return False
    # The first parts of a read whose later part failed: on the record, so a retry that resends them is no secret.
    partial = message_type.endswith("_part")
    schedule = _SCHEDULES.get(message_type.removesuffix("_part"))
    if schedule and partial:
        schedule = f"{schedule} (the first part only; a later part did not go)"
    reason = schedule or _RULES.get(message_type, "a scanner rule matched your alert settings")
    message_id = str(uuid.uuid4())
    try:
        client.table("message_log").insert({
            "id": message_id,
            "user_id": user_id,
            "type": message_type,
            "channel": channel,
            "cause": f"{'schedule' if schedule else 'rule'}:{message_type}",
            "reason": f"{reason} ({symbol})" if symbol and not schedule else reason,
        }).execute()
        client.table("message_events").insert({"message_id": message_id, "user_id": user_id, "kind": "delivered"}).execute()
    except Exception:  # noqa: BLE001 - the log is never worth failing a delivery
        return False
    return True


def log_not_delivered(client: Any, user_id: str | None, message_type: str, channel: str, status: str, error: str | None, *, symbol: str | None = None) -> bool:
    """Put a send the channel did not accept on the record: one row under the type's not-delivered twin
    and one event with the kind of failure, read from `error`. Never the provider's words. Only a real
    failure is logged (not a skipped or capped send), and only with DELIVERY_RECOVERY on."""
    if client is None or not user_id or status != "failed" or not recovery_on():
        return False
    kind = kind_of(error)
    base = message_type.removesuffix("_part")
    schedule = _SCHEDULES.get(base)
    what = schedule or _RULES.get(base, "a Lyra alert")
    if symbol and not schedule:
        what = f"{what} ({symbol})"
    message_id = str(uuid.uuid4())
    try:
        client.table("message_log").insert({
            "id": message_id,
            "user_id": user_id,
            "type": f"{base}{NOT_DELIVERED}",
            "channel": channel,
            "cause": f"{'schedule' if schedule else 'rule'}:{base}{NOT_DELIVERED}",
            "reason": f"{what} {_OUTCOME[kind]}"[:160],
        }).execute()
    except Exception:  # noqa: BLE001 - the log is never worth failing a job
        return False
    try:
        client.table("message_events").insert({"message_id": message_id, "user_id": user_id, "kind": "not_delivered", "value": kind}).execute()
    except Exception:  # noqa: BLE001 - before migration 126 the event is refused; the row's type still says it
        pass
    return True
