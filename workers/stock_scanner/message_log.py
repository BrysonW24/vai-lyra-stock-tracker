"""The per-person message log, for what a worker sends itself (board row 105, migrations 081 + 082).

Messages that go through the app's notification router are logged there (src/lib/messaging/log.ts).
A row says that a message went and why in a few words, never its text. Logging never changes a send:
every failure is swallowed, and with the tables not applied nothing is written.
"""

from __future__ import annotations

import uuid
from typing import Any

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
