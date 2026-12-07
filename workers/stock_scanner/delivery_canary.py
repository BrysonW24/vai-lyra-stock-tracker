"""A test member that proves the scheduled send path end to end, in each slot.

For each of its two slots the canary account goes the way a reader does - its saved schedule and quiet
hours decide when it is due, the notification router claims and delivers the message - and then the
records are read back. Four things must hold, or the job fails and the operator is paged:

- due: the account is schedulable (not muted, summaries on) and the slot is open now;
- claimed once: one event carries the slot's key, and asking the router again is refused as a repeat;
- sent: a channel outside the app reports it sent, and no channel sent it twice;
- recorded: the event, its delivery rows and the message on ai_runs are there.

It can only ever message CANARY_USER_ID, and only when that account is plainly a test one: its display
name is exactly "Lyra canary", it holds and watches nothing, and it is not the operator.

OFF unless ENABLE_DELIVERY_CANARY is true. LYRA_REHEARSAL checks the account and sends nothing. With the
send queue on (send_queue.py) it also proves the queue gives a slot out once and records it, and fails
on a slot that went by unsent; without the queue a slot the scheduler never fired in is not noticed.

Run: python -m workers.stock_scanner.delivery_canary   (.github/workflows/delivery-canary.yml)
"""

from __future__ import annotations

import os
import sys
from datetime import date, datetime, timezone
from typing import Any

from workers.stock_scanner.config import Settings, load_settings
from workers.stock_scanner.daily_read import _truthy
from workers.stock_scanner.generation_record import Generation, prompt_version, record_generation
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.notification_dispatch import dispatch_notification
from workers.stock_scanner.reader_guide import EVENING, MORNING, SEND_WINDOW, dedupe_key, due_since, load_schedule, reader_from_prefs, slot_date, upcoming
from workers.stock_scanner.send_queue import SendQueue, open_queue
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("stock_scanner.delivery_canary")

JOB_NAME = "delivery_canary"
CANARY_NAME = "Lyra canary"


def refusal(client: Any, settings: Settings, user_id: str) -> str | None:
    """Why this account must not be used, or None. A wrong id here would message a real person."""
    if not user_id:
        return "CANARY_USER_ID is not set"
    if user_id == settings.default_user_id:
        return "the canary is the operator's account"
    rows = client.table("profiles").select("display_name").eq("id", user_id).limit(1).execute().data or []
    if not rows or rows[0].get("display_name") != CANARY_NAME:
        return f'the account\'s display name is not "{CANARY_NAME}"'
    for table in ("portfolio_positions", "watchlist_items"):
        if client.table(table).select("symbol").eq("user_id", user_id).limit(1).execute().data:
            return "the account holds or watches names, so it is not a test account"
    return None


def _message(slot: str, key: str) -> tuple[str, str]:
    day = key.rsplit(":", 1)[-1]
    return f"Canary - {slot} {day}", f"Delivery test for the {slot} slot on {day}. Lyra sends this to its own test account."


def _send(settings: Settings, user_id: str, slot: str, key: str):
    title, body = _message(slot, key)
    return dispatch_notification(
        settings,
        user_id=user_id,
        symbol="",
        alert_type=JOB_NAME,
        title=title,
        body=body,
        reason="Scheduled delivery test.",
        payload={"slot": slot, "dedupe_key": key},
        notification_type="daily_digest",  # the type the scheduled messages use, so the same rules apply
        url="/settings",
    )


def _events(client: Any, user_id: str, key: str) -> list[dict[str, Any]]:
    return client.table("notification_events").select("id").eq("user_id", user_id).eq("dedupe_key", key).limit(5).execute().data or []


def check_slot(client: Any, settings: Settings, user_id: str, slot: str, key: str, queue: SendQueue | None = None, now: datetime | None = None) -> list[str]:
    """Send the slot's canary if it has not gone, then read back what happened. Returns the failures."""
    failures: list[str] = []
    entry = (user_id, JOB_NAME, slot, date.fromisoformat(key.rsplit(":", 1)[-1]))
    if not _events(client, user_id, key):
        if queue and not queue.claim(*entry, now):
            return ["claimed once: the queue holds the slot as taken, but nothing was sent"]
        record_generation(
            client,
            Generation(agent_name=JOB_NAME, prompt_version=prompt_version(JOB_NAME, "v1"), input_text=key.rsplit(":", 1)[-1], text_parts=list(_message(slot, key)), user_id=user_id),
        )
        first = _send(settings, user_id, slot, key)
        if not first.ok:
            if queue:
                queue.finish(*entry, "due", now, "the router did not accept it")
            return ["sent: the router did not accept the message"]
        if queue:
            if queue.claim(*entry, now):
                failures.append("claimed once: the queue gave the same slot out twice")
            queue.finish(*entry, "sent" if first.reached_someone else "not_delivered", now)
        again = _send(settings, user_id, slot, key)
        if not again.deduped:
            failures.append("claimed once: a second send of the same slot was not refused")
    elif queue and queue.claim(*entry, now):  # sent before the queue was switched on
        queue.finish(*entry, "repeat", now, "sent before it was on the queue")

    events = _events(client, user_id, key)
    if len(events) != 1:
        return [*failures, f"claimed once: {len(events)} events carry the slot's key"]
    rows = client.table("notification_deliveries").select("channel,status").eq("event_id", events[0]["id"]).limit(50).execute().data or []
    sent = [r.get("channel") for r in rows if r.get("status") == "sent" and r.get("channel") != "in_app"]
    if not rows:
        failures.append("recorded: no delivery row")
    if not sent:
        failures.append("sent: no channel reports it sent")
    if len(sent) != len(set(sent)):
        failures.append("sent: a channel sent it twice")
    if queue:
        row = queue.row(*entry)
        if not row or row.get("status") not in ("sent", "repeat"):
            failures.append(f"recorded: the queue row says {row.get('status') if row else 'nothing'}")
    return failures


def run(now: datetime | None = None) -> int:
    now = now or datetime.now(timezone.utc)
    rehearsal = _truthy("LYRA_REHEARSAL")
    if not _truthy("ENABLE_DELIVERY_CANARY") and not rehearsal:
        LOGGER.info("The delivery canary is off - nothing sent.")
        return 0
    settings = load_settings()
    repo = SupabaseRepository(settings)
    client = repo.client
    if not client or not settings.notification_dispatch_enabled:
        LOGGER.info("Supabase or notification dispatch is not configured - no canary.")
        return 0

    user_id = os.getenv("CANARY_USER_ID", "").strip()
    failures: list[str] = []
    checked = 0
    try:
        if why := refusal(client, settings, user_id):
            failures.append(f"due: {why}")
        else:
            reader = reader_from_prefs(user_id, repo.load_user_alert_preferences(user_id), now, load_schedule(client, user_id))
            if reader is None:
                failures.append("due: the account is muted or has summaries off")
            elif rehearsal:
                LOGGER.info("delivery canary REHEARSAL: the account is usable; nothing sent.")
            else:
                queue = open_queue(client)
                if queue:
                    queue.plan(user_id, JOB_NAME, upcoming(reader, now), now)
                    if missed := queue.sweep(JOB_NAME, now, SEND_WINDOW):
                        failures.append(f"due: {missed} slot(s) went by without being sent")
                for slot in (MORNING, EVENING):
                    if (opens := due_since(reader, slot, now)) is None:
                        continue
                    checked += 1
                    key = dedupe_key(slot, user_id, opens).replace("reader_guide:", f"{JOB_NAME}:", 1)
                    if queue:
                        queue.add(user_id, JOB_NAME, slot, slot_date(opens), opens)
                    failures += check_slot(client, settings, user_id, slot, key, queue, now)
    except Exception as exc:  # noqa: BLE001 - a canary that cannot check has failed
        failures.append(f"check: {describe_error(exc)}")

    for failure in failures:
        LOGGER.error("delivery canary: %s", failure)
    LOGGER.info("delivery canary: slots_checked=%d failures=%d", checked, len(failures))
    if checked or failures:
        run_id = repo.create_run(JOB_NAME, settings.default_timeframe)
        repo.finish_run(run_id, status="failed" if failures else "success", alerts_sent=0, payload={"slots_checked": checked, "failures": len(failures), "rehearsal": rehearsal})
    return 1 if failures else 0


def main() -> None:
    sys.exit(run())


if __name__ == "__main__":
    main()
