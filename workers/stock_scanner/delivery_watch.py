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
      at the whole clock hour before this one. Silent and green when every message in it was delivered;
      otherwise it writes one summary line for the pager and exits 1, so at most one page an hour.
      A read whose slot was claimed and has no try recorded at all (the firing died in between) is
      reported as unknown. A chat that refuses for good (the bot was blocked) is paged on its first
      refusal of the Sydney day and not again that day, so it never pages every hour. Nothing here
      disconnects anyone: that is their setting.
      A read slot that fell in the hour and has no claim at all is reported as `no_claim`: the firing
      never happened, stopped before it claimed the slot, or could not put a read together. It is not
      reported when the app itself would have sent nothing at that slot's time (nobody on scheduled
      reads, a mute, Telegram off, the reader's quiet hours): that silence is theirs.
      Two readers on scheduled reads is different: the app refuses to choose between them and sends to
      nobody. That is a fault, reported as `two_readers` at the first slot it costs each Sydney day.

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
from zoneinfo import ZoneInfo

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
SYDNEY = ZoneInfo("Australia/Sydney")
# src/lib/circle/briefing-edition.ts: the three reads, Sydney time. The midday one is for weekdays.
READ_SLOTS = ((8, "morning"), (12, "noon"), (18, "evening"))
COLUMNS = "event_id,user_id,channel,status,error_message,idempotency_key,created_at"


@dataclass(frozen=True)
class Undelivered:
    """One message on one channel that has no delivered row."""

    event_id: str
    channel: str
    kind: str
    first_failed: datetime
    retried: bool
    tagged: bool
    user_id: str = ""


def _parse(value: object) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _part(row: dict[str, Any]) -> str:
    """Which message of a read this row is for: "part2" for the second. Empty for the first, for its
    retry and for anything sent as one message. The keys are written by src/lib/circle/send-edition.ts."""
    tail = str(row.get("idempotency_key") or "").rpartition(":")[2]
    return tail if tail.startswith("part") and tail[4:].isdigit() else ""


def undelivered(rows: Iterable[dict[str, Any]]) -> list[Undelivered]:
    """Every (message, channel) with a failed or unfinished try and no delivered one. The kind is the
    newest try's; an unfinished retry ("retrying") is unknown whatever its row says. The morning read
    is sent in parts, and each part has to arrive: the first one does not stand for the second."""
    groups: dict[tuple[str, str, str], list[dict[str, Any]]] = {}
    for row in rows:
        if row.get("channel") in CHAT_CHANNELS and row.get("event_id"):
            groups.setdefault((str(row["event_id"]), str(row["channel"]), _part(row)), []).append(row)
    out: list[Undelivered] = []
    for (event_id, channel, _), tries in groups.items():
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
                user_id=str(newest.get("user_id") or ""),
            )
        )
    return out


def never_tried(events: Iterable[dict[str, Any]], rows: Iterable[dict[str, Any]]) -> list[Undelivered]:
    """Scheduled reads whose slot was claimed and that have no delivery row of any kind: the firing
    stopped between the claim and the record. The message may have gone, so the outcome is unknown."""
    seen = {str(row.get("event_id")) for row in rows}
    out: list[Undelivered] = []
    for event in events:
        made = _parse(event.get("created_at"))
        if slot_of(event.get("dedupe_key")) and made and str(event.get("id")) not in seen:
            out.append(Undelivered(event_id=str(event["id"]), channel="telegram", kind="unknown", first_failed=made, retried=False, tagged=False, user_id=str(event.get("user_id") or "")))
    return out


def sydney_day_start(moment: datetime) -> datetime:
    local = moment.astimezone(SYDNEY)
    return local.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(timezone.utc)


def worth_a_page(items: list[Undelivered], earlier: Iterable[dict[str, Any]], start: datetime) -> list[Undelivered]:
    """Drop a refusal-for-good from a chat that already refused for good earlier the same Sydney day.
    A blocked chat is news once; after that it is paged at most once a day while it stays blocked.
    `earlier` is the day's delivery rows before the hour being checked."""
    told = {
        (str(row.get("user_id") or ""), str(row.get("channel")))
        for row in earlier
        if row.get("status") == "failed" and kind_of(row.get("error_message")) == "refused_final" and (_parse(row.get("created_at")) or start) < start
    }
    kept: list[Undelivered] = []
    for item in sorted(items, key=lambda i: i.first_failed):
        if item.kind != "refused_final":
            kept.append(item)
        elif (item.user_id, item.channel) not in told:
            told.add((item.user_id, item.channel))  # two in the same hour from one chat are one page
            kept.append(item)
    return kept


def refusing_chats(rows: Iterable[dict[str, Any]]) -> int:
    """How many chats ended the period refusing for good: their newest try on that channel is such a refusal."""
    newest: dict[tuple[str, str], dict[str, Any]] = {}
    for row in rows:
        if row.get("channel") not in CHAT_CHANNELS or row.get("status") not in ("sent", "failed"):
            continue
        key = (str(row.get("user_id") or ""), str(row.get("channel")))
        if key not in newest or str(row.get("created_at") or "") >= str(newest[key].get("created_at") or ""):
            newest[key] = row
    return sum(1 for row in newest.values() if row.get("status") == "failed" and kind_of(row.get("error_message")) == "refused_final")


def slot_of(dedupe_key: str | None) -> str | None:
    """`2026-12-21/morning` for a scheduled read's key, else None."""
    key = dedupe_key or ""
    return key[len(READ_PREFIX) :] if key.startswith(READ_PREFIX) else None


def hour_window(now: datetime) -> tuple[datetime, datetime]:
    """The whole clock hour before the one `now` is in. Fixed edges, so two runs never count a failure
    twice and a late run never skips one."""
    end = now.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0)
    return end - timedelta(hours=1), end


def due_slots(start: datetime, end: datetime) -> list[str]:
    """The read slots (`2026-12-24/noon`) whose Sydney time falls in [start, end). Built in Sydney time,
    so a clock change moves them with the clock."""
    out: list[str] = []
    day = start.astimezone(SYDNEY).date() - timedelta(days=1)
    last = end.astimezone(SYDNEY).date()
    while day <= last:
        for hour, name in READ_SLOTS:
            if name == "noon" and day.weekday() >= 5:
                continue
            if start <= datetime(day.year, day.month, day.day, hour, tzinfo=SYDNEY) < end:
                out.append(f"{day.isoformat()}/{name}")
        day += timedelta(days=1)
    return out


def unclaimed(due: Iterable[str], events: Iterable[dict[str, Any]]) -> list[str]:
    """The due slots nobody claimed: no read was recorded for them at all."""
    claimed = {slot_of(event.get("dedupe_key")) for event in events}
    return [slot for slot in due if slot not in claimed]


def slot_time(slot: str) -> datetime:
    """The instant of a slot such as `2026-12-24/noon`, on the Sydney clock."""
    day, name = slot.split("/", 1)
    hour = next(h for h, n in READ_SLOTS if n == name)
    return datetime.combine(datetime.fromisoformat(day).date(), datetime.min.time(), SYDNEY).replace(hour=hour)


def _minutes(text: Any) -> int | None:
    parts = str(text or "")[:5].split(":")
    if len(parts) != 2 or not all(part.isdigit() for part in parts):
        return None
    hours, minutes = int(parts[0]), int(parts[1])
    return hours * 60 + minutes if hours < 24 and minutes < 60 else None


def _quiet(pref: dict[str, Any], at: datetime) -> bool:
    """isWithinQuietHours in src/lib/notifications/router.ts, on the Sydney clock."""
    start, end = _minutes(pref.get("quiet_start")), _minutes(pref.get("quiet_end"))
    if not pref.get("quiet_hours_enabled") or start is None or end is None or start == end:
        return False
    local = at.astimezone(SYDNEY)
    now = local.hour * 60 + local.minute
    return start <= now < end if start < end else now >= start or now < end


def reads_wanted(prefs: Iterable[dict[str, Any]], at: datetime) -> bool:
    """Whether the app would have sent a scheduled read at `at`. The same tests as `optedIn` in
    src/lib/circle/send-edition.ts, so a read the app rightly skipped is never reported: exactly one
    reader on scheduled reads, nothing muted, Telegram on, any timed mute over, and outside their quiet
    hours. `prefs` are already the Sydney readers on scheduled reads."""
    found = list(prefs)
    if len(found) != 1:
        return False
    pref = found[0]
    muted_until = pref.get("muted_until")
    still_muted = bool(muted_until) and not ((parsed := _parse(muted_until)) and parsed <= at)
    return (
        pref.get("mute_all") is False
        and pref.get("alert_mode") != "muted"
        and pref.get("telegram_enabled") is True
        and not still_muted
        and not _quiet(pref, at)
    )


def owed(slots: Iterable[str], prefs: list[dict[str, Any]]) -> list[str]:
    """The slots a read was owed for, each judged at its own time."""
    return [slot for slot in slots if reads_wanted(prefs, slot_time(slot))]


def first_missed_today(slots: Iterable[str], claimed_keys: set[str]) -> list[str]:
    """Of the unclaimed slots, those that are the first miss of their Sydney day: every earlier slot
    that day was claimed. `claimed_keys` are the slots (`2026-12-24/morning`) claimed that day. This is
    what makes a standing fault page once a day and not at every slot."""
    out: list[str] = []
    for slot in slots:
        day, name = slot.split("/", 1)
        names = [n for _, n in READ_SLOTS]
        earlier = [f"{day}/{n}" for n in names[: names.index(name)] if not (n == "noon" and datetime.fromisoformat(day).weekday() >= 5)]
        if all(key in claimed_keys for key in earlier):
            out.append(slot)
    return out


def summary(items: list[Undelivered], slots: list[str], no_claim: int = 0, two_readers: int = 0) -> str:
    """One line for the pager: counts by kind and which read slots. No account, chat or message."""
    counts = Counter(item.kind for item in items)
    parts = [f"{kind}={counts.get(kind, 0)}" for kind in KINDS]
    if no_claim:
        parts.append(f"no_claim={no_claim}")
    if two_readers:
        parts.append(f"two_readers={two_readers}")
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
        for row in client.table("notification_events").select("id,user_id,type,dedupe_key,created_at").in_("id", chunk).execute().data or []:
            found[str(row["id"])] = row
    return found


def _reads(client: Any, since: datetime, until: datetime | None = None) -> list[dict[str, Any]]:
    """Scheduled reads claimed in the period, with whether any try was recorded for each."""
    def apply(query: Any) -> Any:
        query = query.like("dedupe_key", f"{READ_PREFIX}%").gte("created_at", since.isoformat())
        return query.lt("created_at", until.isoformat()) if until else query

    return _fetch(client, "notification_events", "id,user_id,type,dedupe_key,created_at", apply)


def _tries_for(client: Any, ids: list[str]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for at in range(0, len(ids), 100):
        rows.extend(client.table("notification_deliveries").select("event_id").in_("event_id", ids[at : at + 100]).execute().data or [])
    return rows


def _prefs(client: Any) -> list[dict[str, Any]]:
    columns = "mute_all,alert_mode,telegram_enabled,muted_until,quiet_hours_enabled,quiet_start,quiet_end"
    return client.table("user_alert_preferences").select(columns).eq("frequency", "briefings_only").eq("timezone", "Australia/Sydney").limit(2).execute().data or []


def _bucket(event: dict[str, Any] | None) -> str:
    if event and slot_of(event.get("dedupe_key")):
        return "read"
    return "digest" if event and event.get("type") in DIGEST_TYPES else "alert"


def run_hourly(client: Any, now: datetime) -> int:
    start, end = hour_window(now)
    # From the start of the Sydney day (to know whether a blocked chat was already paged today) to now
    # (a message that failed in the window may have been delivered by a retry after it).
    day = min(start, sydney_day_start(start))
    rows = _fetch(client, "notification_deliveries", COLUMNS, lambda q: q.gte("created_at", day.isoformat()))
    claimed = _reads(client, start, end)
    untried = never_tried(claimed, _tries_for(client, [str(event["id"]) for event in claimed]))
    failed = [item for item in undelivered(rows) if start <= item.first_failed < end]
    items = worth_a_page(failed, rows, start) + untried
    due = due_slots(start, end)
    prefs = _prefs(client) if due else []
    missing = owed(unclaimed(due, claimed), prefs)
    # Two readers on scheduled reads: the app refuses to choose and sends to nobody. A fault, not a
    # reader's choice, so it is paged as its own kind, at the first slot it costs that Sydney day.
    doubled: list[str] = []
    if len(prefs) > 1 and (open_slots := unclaimed(due, claimed)):
        today = {slot_of(event.get("dedupe_key")) for event in _reads(client, day, start)}
        doubled = first_missed_today(open_slots, {key for key in today if key})
    if not items and not missing and not doubled:
        LOGGER.info("delivery watch: nothing new to report for the hour (%d repeat refusals from a blocked chat)", len(failed))
        return 0
    events = _events(client, sorted({item.event_id for item in items}))
    slots = [slot for item in items if (slot := slot_of((events.get(item.event_id) or {}).get("dedupe_key")))] + missing + doubled
    line = summary(items, slots, len(missing), len(doubled))
    LOGGER.error("delivery watch: %s", line)
    output = os.environ.get("GITHUB_OUTPUT")
    if output:
        with open(output, "a", encoding="utf-8") as handle:
            handle.write(f"detail={line}\n")
    return 1


def run_rehearsal(client: Any, now: datetime, days: int) -> int:
    since = now - timedelta(days=days)
    rows = _fetch(client, "notification_deliveries", COLUMNS, lambda q: q.gte("created_at", since.isoformat()))
    chat = [row for row in rows if row.get("channel") in CHAT_CHANNELS]
    claimed = _reads(client, since)
    untried = never_tried(claimed, _tries_for(client, [str(event["id"]) for event in claimed]))
    by_channel = Counter((row.get("channel"), row.get("status")) for row in chat if row.get("status") in ("sent", "failed"))
    for channel in CHAT_CHANNELS:
        print(f"rehearsal: {channel} rows sent={by_channel.get((channel, 'sent'), 0)} failed={by_channel.get((channel, 'failed'), 0)}")
    items = undelivered(chat) + untried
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
    print(f"rehearsal: reads claimed with no try recorded at all: {len(untried)}")
    # Judged by today's settings, each slot at its own time: what the settings were then is not on the record.
    # The hour still running is left out, as the hourly check leaves it.
    no_claim = owed(unclaimed(due_slots(since, hour_window(now)[1]), claimed), _prefs(client))
    print(f"rehearsal: read slots with no claim at all (by today's settings): {len(no_claim)}")
    print(f"rehearsal: chats refusing for good at the end of the period: {refusing_chats(chat)}")
    # One page an hour at most, and a chat refusing for good is paged on its first refusal of a Sydney day only.
    hours: set[datetime] = set()
    told: set[tuple[str, str, str]] = set()
    for item in sorted(items, key=lambda i: i.first_failed):
        chat_day = (item.user_id, item.channel, item.first_failed.astimezone(SYDNEY).date().isoformat())
        if item.kind == "refused_final" and chat_day in told:
            continue
        told.add(chat_day)
        hours.add(item.first_failed.replace(minute=0, second=0, microsecond=0))
    print(f"rehearsal: pages the operator would have had: {len(hours)}")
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
