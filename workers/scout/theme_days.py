"""A daily count of stories by feed and theme, kept after the stories themselves are deleted (scout_theme_days,
migration 140): numbers only, never a title or a link.

A row means the feed was read that day. A feed that failed, or whose newest story is over a month old, gets no row,
so it can never pass for a quiet day. Every run marks the feeds that answered; the nightly run also counts, going back
a week because some stories arrive late. Each count carries the version of the word lists that made it, and the first
night under changed lists counts every story still stored again, so a new list never looks like a change in the news.

A stop longer than that week leaves older days without a row. The nightly run finds them and adds the ones it can
(add_missed_days), as far back as stories are stored, and fills the counts of a day marked read and never counted. A
saved number is never changed.
"""

from __future__ import annotations

import hashlib
import json
import logging
from collections import Counter
from collections.abc import Iterable
from datetime import date, datetime, timedelta, timezone
from typing import Any

from postgrest.types import ReturnMethod

from workers.scout.attach import LABEL_RULE, REPO_ROOT, SUMMARY_CHARS, attach, build_index, symbol_theme_map
from workers.scout.providers import ScoutItem
from workers.scout.theme_phrases import BROAD_COMPANIES, ORDINARY_PHRASES
from workers.stock_scanner.supabase_repo import every_row

logger = logging.getLogger(__name__)

TABLE = "scout_theme_days"
STORY_FEEDS = "scout_story_feeds"
WINDOW_DAYS = 7
STOPPED_AFTER_DAYS = 30

# The only feeds counted, marked, or recounted from stored stories: their terms have been read and allow it (US
# government work, or an open licence). Any other feed is left out, a new one included, until its terms are settled
# and it is added to src/lib/news/counted-feeds.json, which the screens read too.
COUNTED = frozenset(feed["id"] for feed in json.loads((REPO_ROOT / "src" / "lib" / "news" / "counted-feeds.json").read_text()))
# The row that holds a day's total over the feeds read that day, each story once.
ALL_FEEDS = "all"


def _utc_day(stamp: datetime | str) -> date:
    when = datetime.fromisoformat(stamp.replace("Z", "+00:00")) if isinstance(stamp, str) else stamp
    return (when if when.tzinfo else when.replace(tzinfo=timezone.utc)).astimezone(timezone.utc).date()


def lists_version(exceptions: Iterable[tuple[str, str]] = frozenset()) -> str:
    """The rule's number and a fingerprint of every list it reads, the company list and people's corrections included.
    It moves by itself when any of them does, so nobody has to remember to."""
    read = [
        sorted((term, sorted(themes)) for term, themes in build_index().items()),
        sorted(symbol_theme_map().items()), sorted(BROAD_COMPANIES), sorted(ORDINARY_PHRASES), SUMMARY_CHARS, sorted(exceptions),
        sorted(COUNTED),  # the day's total is over these
    ]
    return f"{LABEL_RULE}-{hashlib.sha256(json.dumps(read).encode()).hexdigest()[:10]}"


def newest_stories(items: Iterable[ScoutItem], today: date) -> dict[str, date]:
    """Each counted feed that answered with a dated story, and the day of its newest. A feed whose newest is over a
    month old has stopped, and is left out."""
    newest: dict[str, date] = {}
    for item in items:
        if item.source_id not in COUNTED or item.published_at is None:
            continue
        day = _utc_day(item.published_at)
        if today - timedelta(days=STOPPED_AFTER_DAYS) <= day <= today:
            newest[item.source_id] = max(day, newest.get(item.source_id, day))
    return newest


def listings(items: Iterable[ScoutItem], now: datetime) -> set[tuple[str, str]]:
    """(story id, feed) for each of the last week's stories a counted feed lists: what the count needs stored. A story in
    two feeds is here twice."""
    today = _utc_day(now)
    return {
        (item.id, item.source_id)
        for item in items
        if item.source_id in COUNTED and item.published_at is not None
        and today - timedelta(days=WINDOW_DAYS - 1) <= _utc_day(item.published_at) <= today
    }


def days_with_new_stories(stories: Iterable[dict[str, Any]]) -> dict[tuple[str, str], date]:
    """The days stored stories prove a feed was read (one of them was first stored that day), and its newest story then."""
    proved: dict[tuple[str, str], date] = {}
    for story in stories:
        stored, published = _utc_day(story["created_at"]), _utc_day(story["published_at"])
        if stored - timedelta(days=STOPPED_AFTER_DAYS) <= published <= stored:
            key = (stored.isoformat(), story["source_id"])
            proved[key] = max(published, proved.get(key, published))
    return proved


def counted_rows(
    read: dict[tuple[str, str], dict[str, Any]],
    stories: Iterable[dict[str, Any]],
    listed: dict[str, set[str]],
    exceptions: Iterable[tuple[str, str]] = frozenset(),
) -> list[dict[str, Any]]:
    """The row for each feed and day in `read` ({newest_on, recounted}), with its stories counted by publication day,
    and each day's total. A story counts for every feed in `listed` (story id -> feeds) as well as the one it is stored
    under, and once in the total. A story from a day the feed was not read is left out: that day stays missing."""
    version = lists_version(exceptions)
    seen = dict(read)
    for (day, _), feed in read.items():
        total = seen.get((day, ALL_FEEDS), feed)
        seen[day, ALL_FEEDS] = {
            "newest_on": max(total["newest_on"], feed["newest_on"]), "recounted": total["recounted"] or feed["recounted"],
        }
    totals: Counter[tuple[str, str]] = Counter()
    themes: dict[tuple[str, str], Counter[str]] = {key: Counter() for key in seen}
    for story in stories:
        day = _utc_day(story["published_at"]).isoformat()
        feeds = {feed for feed in {story["source_id"], *listed.get(story["id"], ())} if feed in COUNTED and (day, feed) in read}
        if not feeds:
            continue
        labels = attach(story["title"], story.get("summary") or "", exceptions=exceptions).matched_themes
        for feed in (*feeds, ALL_FEEDS):
            totals[day, feed] += 1
            themes[day, feed].update(labels)
    return [
        {"day": day, "source_id": source, "stories": totals[day, source], "themes": dict(sorted(themes[day, source].items())),
         "lists": version, **row}
        for (day, source), row in sorted(seen.items())
        if totals[day, source] or not row["recounted"]  # worked out afterwards, a zero cannot be told from a gap
    ]


def stored_stories(client: Any, since: str) -> tuple[list[dict[str, Any]], dict[str, set[str]]]:
    """The stored stories the count is made from, published on or after `since`, and which counted feeds listed each
    (story id -> feeds). A story a counted feed listed is here even when it is stored under a feed that is not counted."""
    listed: dict[str, set[str]] = {}
    for row in every_row(
        lambda: client.table(STORY_FEEDS).select("story_id,source_id").in_("source_id", sorted(COUNTED)).order("story_id").order("source_id")
    ):
        listed.setdefault(row["story_id"], set()).add(row["source_id"])

    def held(column: str, values: list[str]) -> list[dict[str, Any]]:
        return every_row(
            lambda: client.table("scout_items")
            .select("id,source_id,title,summary,published_at,created_at")
            .in_(column, values)
            .gte("published_at", since)
            .order("published_at")
            .order("id")
        )

    own = held("source_id", sorted(COUNTED))
    elsewhere = sorted(listed.keys() - {story["id"] for story in own})
    return own + [story for start in range(0, len(elsewhere), 100) for story in held("id", elsewhere[start : start + 100])], listed


def add_missed_days(
    client: Any, today: date, *, held_days: int, exceptions: Iterable[tuple[str, str]] = frozenset()
) -> int:
    """Count the days older than the counted week that were missed, as far back as `held_days`, which is how long stories
    are stored. Returns the rows written. A saved number is never changed. Two kinds of day are made good:

    - no row at all, where stored stories prove a feed was read: its rows are added.
    - marked read, with no total yet: the counts still empty are filled (the founder's yes, 26 Dec 2026), then the total
      is added. Days are picked by the total they lack, so a run cut short is finished the next night.

    A day nobody can be proved to have read stays missing. An empty count stays empty when the day's total is saved (one
    more feed would make it wrong), or when the day's stories are not all stored any more (the count would be too low):
    the day is further back than `held_days`, a feed had a story that day and none is stored, or a saved count of that day
    does not match what is stored. The log says how many. One limit, the first count's too: when every run stops just
    after a feed was marked, that last day can be low, because its later stories were never stored."""
    since = (today - timedelta(days=WINDOW_DAYS - 1)).isoformat()
    oldest = (today - timedelta(days=held_days - 1)).isoformat()
    saved = every_row(
        lambda: client.table(TABLE)
        .select("day,source_id,stories,newest_on,recounted")
        .gte("day", oldest)
        .lt("day", since)
        .order("day")
        .order("source_id")
    )
    have = {row["day"] for row in saved}
    empty = {(row["day"], row["source_id"]) for row in saved if row["stories"] is None and row["source_id"] in COUNTED}
    counts = {(row["day"], row["source_id"]): row["stories"] for row in saved if row["stories"] is not None}
    to_fill = {row["day"] for row in saved if row["source_id"] in COUNTED} - {day for day, source in counts if source == ALL_FEEDS}
    read = {
        (row["day"], row["source_id"]): {"newest_on": row["newest_on"], "recounted": row["recounted"]}
        for row in saved
        if row["day"] in to_fill and row["source_id"] in COUNTED
    }
    days = [(today - timedelta(days=back)).isoformat() for back in range(held_days - 1, WINDOW_DAYS - 1, -1)]
    missing = {day for day in days if day not in have}
    to_add: set[str] = set()
    if missing:
        # Dates only, to see which days can be counted: most nights there are none, and no story is read again.
        proof_from = (today - timedelta(days=held_days - 1 + STOPPED_AFTER_DAYS)).isoformat()
        dated = every_row(
            lambda: client.table("scout_items")
            .select("id,source_id,published_at,created_at")
            .in_("source_id", sorted(COUNTED))
            .gte("published_at", proof_from)
            .order("published_at")
            .order("id")
        )
        published = {(_utc_day(story["published_at"]).isoformat(), story["source_id"]) for story in dated}
        proved = {key: newest for key, newest in days_with_new_stories(dated).items() if key[0] in missing}
        to_add = {day for day, _ in proved.keys() & published}
        read |= {key: {"newest_on": newest.isoformat(), "recounted": True} for key, newest in proved.items() if key[0] in to_add}
    written = filled = 0
    if read:
        stories, listed = stored_stories(client, min(to_add | to_fill))
        rows = counted_rows(read, stories, listed, exceptions)
        gone = {
            row["day"]
            for row in rows
            if row["day"] in to_fill
            and ((row["newest_on"] == row["day"] and not row["stories"])
                 or counts.get((row["day"], row["source_id"]), row["stories"]) != row["stories"])
        }
        to_fill -= gone
        rows = [row for row in rows if row["day"] not in gone]
        # Only where the count is still empty: a row counted since it was read above does not match, and is left.
        fills = [row for row in rows if (row["day"], row["source_id"]) in empty]
        for row in fills:
            client.table(TABLE).update(
                {"stories": row["stories"], "themes": row["themes"], "lists": row["lists"]}, returning=ReturnMethod.minimal
            ).eq("day", row["day"]).eq("source_id", row["source_id"]).is_("stories", "null").execute()
        # The totals go in after the counts they add up: a day without one is taken up again the next night.
        added = [row for row in rows if (row["day"], row["source_id"]) not in read or row["day"] in to_add]
        if added:
            client.table(TABLE).upsert(
                added, on_conflict="day,source_id", ignore_duplicates=True, returning=ReturnMethod.minimal
            ).execute()
        filled = len(fills)
        written = filled + len(added)
    too_old = every_row(
        lambda: client.table(TABLE).select("day,source_id").is_("stories", "null").lt("day", oldest).order("day").order("source_id")
    )
    logger.info(
        "missed days by theme, last %d days: days added %d (%s); empty counts filled %d; days finished with their total %d (%s); days left missing %d, no "
        "feed is known to have been read with a story to count; empty counts left %d: the day's total is already saved, or "
        "its stories are not all stored any more",
        held_days, len(to_add), ", ".join(sorted(to_add)) or "none", filled, len(to_fill), ", ".join(sorted(to_fill)) or "none",
        len(missing - to_add), len(empty) - filled + len(too_old),
    )
    return written


def record(
    client: Any,
    items: list[ScoutItem],
    now: datetime,
    *,
    count: bool,
    held_days: int,
    exceptions: Iterable[tuple[str, str]] = frozenset(),
) -> int | str:
    """Mark the feeds that answered today and, when `count`, count the last week and add any older day that was missed.
    Returns the rows written, or why none were. `held_days` is how long stories are stored: the furthest back a first count can go."""
    today = _utc_day(now)
    newest = newest_stories(items, today)
    if not newest:
        return "no counted feed answered"
    marks = [{"day": today.isoformat(), "source_id": source, "newest_on": day.isoformat()} for source, day in sorted(newest.items())]
    try:
        client.table(TABLE).upsert(
            marks, on_conflict="day,source_id", ignore_duplicates=True, returning=ReturnMethod.minimal
        ).execute()
        if listed_now := [{"story_id": story, "source_id": source} for story, source in sorted(listings(items, now))]:
            client.table(STORY_FEEDS).upsert(
                listed_now, on_conflict="story_id,source_id", ignore_duplicates=True, returning=ReturnMethod.minimal
            ).execute()
    except Exception as exc:  # noqa: BLE001 - only "no such table" means "not applied yet"
        if getattr(exc, "code", "") == "PGRST205":
            logger.warning("%s is not there yet (migration 140): nothing counted", TABLE)
            return "waiting for migration 140"
        raise
    if not count:
        return len(marks)

    since = (today - timedelta(days=WINDOW_DAYS - 1)).isoformat()
    first_count = not client.table(TABLE).select("day").eq("lists", lists_version(exceptions)).lt("day", since).limit(1).execute().data
    if first_count:
        since = (today - timedelta(days=held_days - 1)).isoformat()
    stories, listed = stored_stories(client, since)
    read: dict[tuple[str, str], dict[str, Any]] = {}
    if first_count:
        own = [story for story in stories if story["source_id"] in COUNTED]
        read = {key: {"newest_on": day.isoformat(), "recounted": True} for key, day in days_with_new_stories(own).items() if key[0] >= since}
    marked = every_row(
        lambda: client.table(TABLE).select("day,source_id,newest_on,recounted").gte("day", since).order("day").order("source_id")
    )
    for row in marked:
        if row["source_id"] in COUNTED:
            read[row["day"], row["source_id"]] = {"newest_on": row["newest_on"], "recounted": row["recounted"]}
    for source, day in newest.items():
        read[today.isoformat(), source] = {"newest_on": day.isoformat(), "recounted": False}
    rows = counted_rows(read, stories, listed, exceptions)
    for start in range(0, len(rows), 500):
        client.table(TABLE).upsert(rows[start : start + 500], on_conflict="day,source_id", returning=ReturnMethod.minimal).execute()
    # A first count has just gone back over everything stored, so nothing can have been missed.
    return len(rows) + (0 if first_count else add_missed_days(client, today, held_days=held_days, exceptions=exceptions))
