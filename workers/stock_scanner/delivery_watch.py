"""Was each message delivered, and if not, what kind of failure was it?

The delivery log (notification_deliveries) holds one row per try. This reads it and says, in counts only,
which messages never reached anyone and why (lyra-architecture/2026-12-24-delivery-recovery.md):

  refused_retry   the provider said "not now", or was never reached; one more try is safe
  refused_final   the provider said no and will again (blocked, chat gone, too long)
  unknown         no clear answer came back, so the message may have arrived; never sent again

Anything that cannot be proven never to have left is unknown. A retry row left unfinished counts as
not delivered. The sorter is workers/stock_scanner/delivery_kind.py.

Two ways to run it. Both only read, and both print counts, kinds and slot names: never a message, a
name, an account id or a chat id.

  python -m workers.stock_scanner.delivery_watch
      The hourly check (.github/workflows/delivery-watch.yml, off unless DELIVERY_RECOVERY is on). Looks
      at the whole Sydney hour before this one. Silent and green when every message in it was delivered;
      otherwise it writes one summary line for the pager and exits 1, so at most one page an hour.

  python -m workers.stock_scanner.delivery_watch --rehearsal --days 14
      Replays that many days through the recovery rule and prints what it would have done. Sends
      nothing, writes nothing, and runs whether or not the switch is on. A manual start of the
      workflow runs this, so it needs no secret on anyone's machine.
"""

from __future__ import annotations

import argparse
import os
import sys
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Iterable

from workers.stock_scanner.config import load_settings
from workers.stock_scanner.delivery_kind import KINDS, kind_of, recovery_on, tagged_kind
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.supabase_repo import SupabaseRepository

LOGGER = get_logger("stock_scanner.delivery_watch")

CHAT_CHANNELS = ("telegram", "whatsapp", "slack")
READ_PREFIX = "sydney-read/"
# src/lib/notifications/dispatch.ts SCHEDULED_TYPES: a digest keeps a day, an alert is news for an hour.
DIGEST_TYPES = {"daily_digest", "ai_briefing", "weekly_report", "monthly_review", "quarterly_review", "yearly_review"}
ALERT_RETRY_WINDOW = timedelta(hours=1)
PAGE = 1000


@dataclass(frozen=True)
class Undelivered:
    """One message on one channel that has no delivered row."""

    event_id: str
    channel: str
    kind: str
    first_failed: datetime
    retried: bool
    tagged: bool


def _parse(value: object) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def undelivered(rows: Iterable[dict[str, Any]]) -> list[Undelivered]:
    """Every (message, channel) with a failed or unfinished try and no delivered one. The kind is the
    newest try's; an unfinished retry ("retrying") is unknown whatever its row says."""
    groups: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for row in rows:
        if row.get("channel") in CHAT_CHANNELS and row.get("event_id"):
            groups.setdefault((str(row["event_id"]), str(row["channel"])), []).append(row)
    out: list[Undelivered] = []
    for (event_id, channel), tries in groups.items():
        if any(t.get("status") == "sent" for t in tries):
            continue
        bad = [t for t in tries if t.get("status") in ("failed", "retrying")]
        if not bad:
            continue  # held back by the reader's own settings: not a failure
        bad.sort(key=lambda t: _parse(t.get("created_at")) or datetime.min.replace(tzinfo=timezone.utc))
        newest = bad[-1]
        kind = "unknown" if newest.get("status") == "retrying" else kind_of(newest.get("error_message"))
        out.append(
            Undelivered(
                event_id=event_id,
                channel=channel,
                kind=kind,
                first_failed=_parse(bad[0].get("created_at")) or datetime.min.replace(tzinfo=timezone.utc),
                retried=any(str(t.get("idempotency_key") or "").endswith(":retry1") for t in tries),
                tagged=tagged_kind(newest.get("error_message")) is not None,
            )
        )
    return out


def slot_of(dedupe_key: str | None) -> str | None:
    """`2026-12-21/morning` for a scheduled read's key, else None."""
    key = dedupe_key or ""
    return key[len(READ_PREFIX) :] if key.startswith(READ_PREFIX) else None


def hour_window(now: datetime) -> tuple[datetime, datetime]:
    """The whole clock hour before the one `now` is in. Fixed edges, so two runs never count a failure
    twice and a late run never skips one."""
    end = now.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
    return end - timedelta(hours=1), end


def summary(items: list[Undelivered], slots: list[str]) -> str:
    """One line for the pager: counts by kind and which read slots. No account, chat or message."""
    counts = Counter(item.kind for item in items)
    parts = [f"{kind}={counts.get(kind, 0)}" for kind in KINDS]
    return f"not delivered: {' '.join(parts)} slots={','.join(sorted(slots)) or 'none'}"


def would_do(kind: str, bucket: str, age_at_next_pass: timedelta) -> str:
    """What the recovery rule does with one undelivered message."""
    if kind == "unknown":
        return "held_may_have_arrived"
    if kind == "refused_final":
        return "held_refused_for_good"
    if bucket == "read":
        return "retried_at_ten_past"
    if bucket == "digest":
        return "retried_within_the_day"
    return "retried_within_the_hour" if age_at_next_pass <= ALERT_RETRY_WINDOW else "held_too_old"


def _fetch(client: Any, table: str, columns: str, apply: Any) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for page in range(200):
        batch = apply(client.table(table).select(columns)).order("created_at").range(page * PAGE, page * PAGE + PAGE - 1).execute().data or []
        rows.extend(batch)
        if len(batch) < PAGE:
            break
    return rows


def _events(client: Any, ids: list[str]) -> dict[str, dict[str, Any]]:
    found: dict[str, dict[str, Any]] = {}
    for at in range(0, len(ids), 100):
        chunk = ids[at : at + 100]
        for row in client.table("notification_events").select("id,type,dedupe_key,created_at").in_("id", chunk).execute().data or []:
            found[str(row["id"])] = row
    return found


def _bucket(event: dict[str, Any] | None) -> str:
    if event and slot_of(event.get("dedupe_key")):
        return "read"
    return "digest" if event and event.get("type") in DIGEST_TYPES else "alert"


def run_hourly(client: Any, now: datetime) -> int:
    start, end = hour_window(now)
    # A message that failed in the window may have been delivered by a retry after it: read to now.
    rows = _fetch(client, "notification_deliveries", "event_id,channel,status,error_message,idempotency_key,created_at", lambda q: q.gte("created_at", start.isoformat()))
    items = [item for item in undelivered(rows) if start <= item.first_failed < end]
    if not items:
        LOGGER.info("delivery watch: every message in the hour was delivered")
        return 0
    events = _events(client, sorted({item.event_id for item in items}))
    slots = [slot for item in items if (slot := slot_of((events.get(item.event_id) or {}).get("dedupe_key")))]
    line = summary(items, slots)
    LOGGER.error("delivery watch: %s", line)
    output = os.environ.get("GITHUB_OUTPUT")
    if output:
        with open(output, "a", encoding="utf-8") as handle:
            handle.write(f"detail={line}\n")
    return 1


def run_rehearsal(client: Any, now: datetime, days: int) -> int:
    since = now - timedelta(days=days)
    rows = _fetch(client, "notification_deliveries", "event_id,channel,status,error_message,idempotency_key,created_at", lambda q: q.gte("created_at", since.isoformat()))
    chat = [row for row in rows if row.get("channel") in CHAT_CHANNELS]
    by_channel = Counter((row.get("channel"), row.get("status")) for row in chat if row.get("status") in ("sent", "failed"))
    for channel in CHAT_CHANNELS:
        print(f"rehearsal: {channel} rows sent={by_channel.get((channel, 'sent'), 0)} failed={by_channel.get((channel, 'failed'), 0)}")
    items = undelivered(chat)
    events = _events(client, sorted({item.event_id for item in items}))
    plan: Counter[str] = Counter()
    kinds: Counter[str] = Counter()
    resent_unknown = 0
    slots: list[str] = []
    for item in items:
        event = events.get(item.event_id)
        bucket = _bucket(event)
        made = _parse((event or {}).get("created_at")) or item.first_failed
        # The hourly pass runs at the top of the next hour.
        next_pass = item.first_failed.replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
        kinds[item.kind] += 1
        plan[f"{bucket}:{would_do(item.kind, bucket, next_pass - made)}"] += 1
        if item.retried and item.kind == "unknown":
            resent_unknown += 1
        if slot := slot_of((event or {}).get("dedupe_key")):
            slots.append(slot)
    print(f"rehearsal: days={days} never delivered={len(items)} " + " ".join(f"{kind}={kinds.get(kind, 0)}" for kind in KINDS))
    print(f"rehearsal: kinds read from the stored words (rows before the switch carry no tag): {sum(1 for item in items if not item.tagged)}")
    for key in sorted(plan):
        print(f"rehearsal: would {key} = {plan[key]}")
    # The dates only: which of a day's reads it was stays out of a public log.
    print(f"rehearsal: dates with a read never delivered: {','.join(sorted({slot.split('/', 1)[0] for slot in slots})) or 'none'}")
    print(f"rehearsal: pages the operator would have had (one an hour at most): {len({item.first_failed.replace(minute=0, second=0, microsecond=0) for item in items})}")
    print(f"rehearsal: today's rule sent again after an unknown outcome (possible second copy): {resent_unknown}")
    print("rehearsal: the recovery rule sends again after an unknown outcome: 0")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--rehearsal", action="store_true")
    parser.add_argument("--days", type=int, default=14)
    args = parser.parse_args(argv)
    client = SupabaseRepository(load_settings()).client
    if client is None:
        LOGGER.info("Supabase is not configured - nothing to read.")
        return 0
    now = datetime.now(timezone.utc)
    if args.rehearsal:
        return run_rehearsal(client, now, max(1, min(args.days, 90)))
    if not recovery_on():
        LOGGER.info("delivery watch: DELIVERY_RECOVERY is not on - nothing checked.")
        return 0
    return run_hourly(client, now)


if __name__ == "__main__":
    sys.exit(main())
