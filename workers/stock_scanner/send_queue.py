"""The per-person send queue: a row per person, kind, slot and date.

A worker claims the row before it sends and records what happened, so a retry or a second runner finds
the slot taken. Rows are written a day ahead, so a slot the scheduler never reached is left behind and
marked missed. The router's dedupe key still stands behind it.

OFF unless ENABLE_SEND_QUEUE is true. Switched off, or with migration 077 not applied, `open_queue`
gives None and the workers send exactly as they did without it.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any, Callable

from workers.stock_scanner.daily_read import _parse_time, _truthy
from workers.stock_scanner.logger import get_logger

LOGGER = get_logger("stock_scanner.send_queue")

TABLE = "send_queue"
STALE_CLAIM = timedelta(minutes=30)  # longer than any job may run: its holder is gone
KEEP = timedelta(days=60)
_NO_TABLE = {"PGRST205", "42P01"}
_KEY = "user_id,kind,slot,slot_date"
# The two values the table allows (migration 077: check (slot in ('morning', 'evening'))).
SLOTS = ("morning", "evening")


def open_queue(client: Any) -> "SendQueue | None":
    if not _truthy("ENABLE_SEND_QUEUE"):
        return None
    try:
        client.table(TABLE).select("user_id").limit(1).execute()
    except Exception as exc:  # noqa: BLE001
        if getattr(exc, "code", None) in _NO_TABLE:
            LOGGER.warning("the send queue is switched on but its table is not there - sending without it")
            return None
        raise
    return SendQueue(client)


class SendQueue:
    def __init__(self, client: Any) -> None:
        self.client = client

    def _row(self, query: Any, user_id: str, kind: str, slot: str, day: date) -> Any:
        return query.eq("user_id", user_id).eq("kind", kind).eq("slot", slot).eq("slot_date", day.isoformat())

    def row(self, user_id: str, kind: str, slot: str, day: date) -> dict[str, Any] | None:
        rows = self._row(self.client.table(TABLE).select("status,attempts,claimed_at"), user_id, kind, slot, day).execute().data or []
        return rows[0] if rows else None

    def add(self, user_id: str, kind: str, slot: str, day: date, due_at: datetime) -> None:
        """Put the slot on the queue; a slot already there keeps what it says."""
        if slot not in SLOTS:
            # The table refuses anything else (migration 077's check), and a send that cannot be queued is a send
            # that does not happen. Say so here, where a test with no database can see it.
            raise ValueError(f"send_queue slot must be one of {SLOTS}, not {slot!r}: put what the message is in `kind`")
        self.client.table(TABLE).upsert(
            {"user_id": user_id, "kind": kind, "slot": slot, "slot_date": day.isoformat(), "due_at": due_at.isoformat(), "status": "due", "attempts": 0},
            on_conflict=_KEY,
            ignore_duplicates=True,
        ).execute()

    def plan(self, user_id: str, kind: str, wanted: dict[tuple[str, date], datetime], now: datetime, *, off: bool = False) -> None:
        """Make the waiting rows match the reader's schedule: add what is coming, move what moved, drop
        what they no longer want. `off` (muted, summaries off) drops every waiting row. A slot already
        past and still waiting stays, so that it shows as missed."""
        waiting = self.client.table(TABLE).select("slot,slot_date,due_at").eq("user_id", user_id).eq("kind", kind).eq("status", "due").execute().data or []
        for row in waiting:
            key = (str(row["slot"]), date.fromisoformat(str(row["slot_date"])[:10]))
            due_at = _parse_time(row.get("due_at"))
            if off or (key not in wanted and due_at and due_at > now):
                self._row(self.client.table(TABLE).delete(), user_id, kind, *key).eq("status", "due").execute()
            elif key in wanted and due_at != wanted[key]:
                self._row(self.client.table(TABLE).update({"due_at": wanted[key].isoformat()}), user_id, kind, *key).eq("status", "due").execute()
        for (slot, day), due_at in wanted.items():
            self.add(user_id, kind, slot, day, due_at)

    def claim(self, user_id: str, kind: str, slot: str, day: date, now: datetime) -> bool:
        """True for one caller only. The update names the state it read, so of two runners one changes
        the row and the other changes nothing."""
        row = self.row(user_id, kind, slot, day)
        if row is None:
            return False
        status, attempts = str(row.get("status")), int(row.get("attempts") or 0)
        claimed_at = _parse_time(row.get("claimed_at"))
        stale = status == "claimed" and claimed_at is not None and now - claimed_at > STALE_CLAIM
        if status not in ("due", "nothing") and not stale:
            return False
        update = self.client.table(TABLE).update({"status": "claimed", "attempts": attempts + 1, "claimed_at": now.isoformat()})
        return bool(self._row(update, user_id, kind, slot, day).eq("status", status).eq("attempts", attempts).execute().data)

    def finish(self, user_id: str, kind: str, slot: str, day: date, status: str, now: datetime, detail: str | None = None) -> None:
        """Record what happened to a claimed slot. status "due" hands it back for the next firing."""
        update = self.client.table(TABLE).update({"status": status, "finished_at": now.isoformat(), "detail": detail})
        self._row(update, user_id, kind, slot, day).eq("status", "claimed").execute()

    def nothing(self, user_id: str, kind: str, slot: str, day: date) -> None:
        """There was nothing to say at this firing. A later one may still claim the slot."""
        self._row(self.client.table(TABLE).update({"status": "nothing"}), user_id, kind, slot, day).eq("status", "due").execute()

    def sweep(self, kind: str, now: datetime, window: timedelta) -> int:
        """Mark the slots whose window closed with nothing recorded, and drop old rows."""
        cutoff = (now - window).isoformat()
        missed = 0
        for status, detail in (("due", "the window closed before it was sent"), ("claimed", "claimed and never finished")):
            rows = (
                self.client.table(TABLE).update({"status": "missed", "finished_at": now.isoformat(), "detail": detail})
                .eq("kind", kind).eq("status", status).lt("due_at", cutoff).execute().data
                or []
            )
            missed += len(rows)
        self.client.table(TABLE).delete().eq("kind", kind).lt("slot_date", (now - KEEP).date().isoformat()).execute()
        return missed


def queued_send(
    queue: "SendQueue | None",
    user_id: str,
    kind: str,
    slot: str,
    day: date,
    now: datetime,
    send: Callable[[], Any],
) -> Any:
    """Run `send()` (it returns a DispatchResult) through the queue when it is on, or just run it.

    With the queue: the slot goes on it, one caller claims it, and what happened is recorded. Returns
    None when another run holds or has finished the slot - the caller sends nothing and records nothing.
    A dispatch that errored hands the slot back ("due") for the next firing. The router's dedupe key
    still stands behind all of it. With no queue (the flag off, or migration 077 not applied) this is
    exactly `send()`.
    """
    if queue is None:
        return send()
    queue.add(user_id, kind, slot, day, now)
    if not queue.claim(user_id, kind, slot, day, now):
        return None
    try:
        result = send()
    except Exception:
        queue.finish(user_id, kind, slot, day, "due", now, "the send raised")
        raise
    if not result.ok:
        queue.finish(user_id, kind, slot, day, "due", now, "the router did not accept it")
    elif result.deduped:
        queue.finish(user_id, kind, slot, day, "repeat", now, "the router had already sent it")
    else:
        queue.finish(user_id, kind, slot, day, "sent" if result.reached_someone else "not_delivered", now)
    return result
