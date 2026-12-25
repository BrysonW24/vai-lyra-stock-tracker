"""A daily count of the stories that name a company, by feed, kept after the stories are deleted
(scout_company_days): numbers only. It is what "News 3x usual" is worked from.

Only the feeds theme_days counts are counted, and only days scout_theme_days says a feed was read and counted: a day a
feed was not read has no row here either, so it can never pass for a quiet day. A story counts for a company when its
headline, or the opening of its summary, names it; once for each feed that lists it, and once in the day's total.
Only companies on the themes' own list are looked for, by the name a headline prints (attach.headline_name), and only
those listed in the United States: the four feeds are three US agencies and a robotics site, so a name listed elsewhere
is said to be not counted, never shown as nought.

When this count stops for longer than the week it goes back over, the nightly run finds the older days theme_days has
and this has not, and adds them (add_missed_days). It only ever adds: a saved row is left as it is, and a day whose
stories are not all stored any more is left out.

scout_story_companies holds which companies each stored story names, so a page can list the week's stories. It is
deleted with the story.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
from collections import Counter
from collections.abc import Iterable
from datetime import date, timedelta
from functools import lru_cache
from typing import Any

from postgrest.types import ReturnMethod

from workers.scout import theme_days as td
from workers.scout.attach import _CLAIM_ADVERT, SUMMARY_CHARS, _load, _pattern, _plain, _without_ordinary_phrases, detect_symbols, headline_name
from workers.stock_scanner.supabase_repo import every_row

logger = logging.getLogger(__name__)

TABLE = "scout_company_days"
STORIES = "scout_story_companies"
MIGRATION = "150"
# Goes up when the rule below changes what counts as naming a company.
NAMING_RULE = 1


# The first word of these names is an everyday word or a place ("Constellation", "Texas", "International"), which
# files a story under a theme harmlessly and would count it against a company wrongly. They are looked for by the
# fuller names a story prints. Counting too few is the safe side: a story that only says "Arm" is not counted.
OWN_NAMES: dict[str, tuple[str, ...]] = {
    "ARM": ("Arm Holdings",),
    "CEG": ("Constellation Energy",),
    "COHR": ("Coherent Corp",),
    "CRS": ("Carpenter Technology",),
    "GEV": ("GE Vernova",),
    # A feed writes "Google" far more often than its parent's name.
    "GOOGL": ("Alphabet", "Google"),
    "IBM": ("IBM",),
    "QUBT": ("Quantum Computing Inc",),
    "RRX": ("Regal Rexnord",),
    "SCCO": ("Southern Copper",),
    "SERV": ("Serve Robotics",),
    "TSM": ("TSMC", "Taiwan Semiconductor"),
    "TXN": ("Texas Instruments",),
}


# Words that hold a company's name and are about something else: the Eaton Fire of January 2025 in California, which
# NASA writes about, is not the company Eaton. Taken out here only, so the count by theme reads its stories as before.
_NOT_A_COMPANY = re.compile(r"\bEaton\s+fire\b", re.IGNORECASE)


@lru_cache(maxsize=1)
def company_names() -> dict[str, tuple[str, ...]]:
    """Symbol -> the names a story prints, for each company counted: on the themes' list and listed in the US."""
    return {
        c["symbol"].upper(): OWN_NAMES.get(c["symbol"].upper(), (headline_name(c),))
        for c in _load("theme-companies.json")
        if "." not in c["symbol"]
    }


def named(title: str, summary: str) -> tuple[str, ...]:
    """The counted companies a story names, in order of symbol. A law firm's advert for a shareholder claim names a
    company and reports nothing about it, so it names none here."""
    headline = _plain(title)
    if _CLAIM_ADVERT.search(headline):
        return ()
    text = _without_ordinary_phrases(f"{headline} / {_plain(summary).replace(headline, ' ').strip()[:SUMMARY_CHARS]}")
    text = _NOT_A_COMPANY.sub(" ", text)
    names = company_names()
    found = {symbol for symbol, known in names.items() if any(_pattern(name).search(text) for name in known)}
    return tuple(sorted(found | {symbol for symbol in detect_symbols(text) if symbol in names}))


def version(exceptions: Iterable[tuple[str, str]] = frozenset()) -> str:
    """The rule's number and a fingerprint of the names it looks for and of the lists that decide which days count."""
    read = [td.lists_version(exceptions), sorted(company_names().items())]
    return f"c{NAMING_RULE}-{hashlib.sha256(json.dumps(read).encode()).hexdigest()[:10]}"


def counted_rows(
    days: Iterable[tuple[str, str]], stories: Iterable[dict[str, Any]], listed: dict[str, set[str]], lists: str
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """A row for each (day, feed) in `days`, the days' totals included, and a row for each story that counted somewhere,
    with the companies it names. A story from a day its feed was not counted is left out, as theme_days leaves it."""
    days = set(days)
    companies: dict[tuple[str, str], Counter[str]] = {key: Counter() for key in days}
    told: list[dict[str, Any]] = []
    for story in stories:
        day = td._utc_day(story["published_at"]).isoformat()
        feeds = {feed for feed in {story["source_id"], *listed.get(story["id"], ())} if feed in td.COUNTED and (day, feed) in days}
        if not feeds:
            continue
        names = named(story["title"], story.get("summary") or "")
        told.append({"story_id": story["id"], "symbols": list(names), "lists": lists})
        for feed in (*feeds, td.ALL_FEEDS):
            if (day, feed) in days:
                companies[day, feed].update(names)
    rows = [
        {"day": day, "source_id": source, "companies": dict(sorted(companies[day, source].items())), "lists": lists}
        for day, source in sorted(days)
    ]
    return rows, told


def add_missed_days(client: Any, today: date, *, held_days: int, lists: str) -> int:
    """Add the days older than the counted week that theme_days has counted and this count has no row for. Returns the
    day rows added. It goes back `held_days`, which is how long stories are stored, and never writes over a row. A day
    with fewer stories stored now than theme_days counted is left out: its count would be too low."""
    since = (today - timedelta(days=td.WINDOW_DAYS - 1)).isoformat()
    oldest = (today - timedelta(days=held_days - 1)).isoformat()

    def older(table: str, columns: str) -> list[dict[str, Any]]:
        return every_row(
            lambda: client.table(table).select(columns).gte("day", oldest).lt("day", since).order("day").order("source_id")
        )

    have = {row["day"] for row in older(TABLE, "day,source_id")}
    missed = {
        (row["day"], row["source_id"]): row["stories"]
        for row in older(td.TABLE, "day,source_id,stories")
        if row["stories"] is not None and row["day"] not in have and row["source_id"] in {*td.COUNTED, td.ALL_FEEDS}
    }
    days = {day for day, _ in missed}
    short: set[str] = set()
    rows: list[dict[str, Any]] = []
    if missed:
        stories, listed = td.stored_stories(client, min(days))
        stored: Counter[tuple[str, str]] = Counter()
        for story in stories:
            day = td._utc_day(story["published_at"]).isoformat()
            feeds = {feed for feed in {story["source_id"], *listed.get(story["id"], ())} if (day, feed) in missed}
            stored.update((day, feed) for feed in (feeds | {td.ALL_FEEDS} if feeds else feeds))
        short = {key[0] for key, count in missed.items() if stored[key] < count}
        days -= short
        missed = {key: count for key, count in missed.items() if key[0] in days}
        rows, told = counted_rows(missed, stories, listed, lists)
        # The stories first: a day's row is what says the day is done, so a run cut short here is picked up tomorrow.
        for table, new, key in ((STORIES, told, "story_id"), (TABLE, rows, "day,source_id")):
            for start in range(0, len(new), 500):
                client.table(table).upsert(
                    new[start : start + 500], on_conflict=key, ignore_duplicates=True, returning=ReturnMethod.minimal
                ).execute()
    logger.info(
        "missed days by company, last %d days: added %d (%s); left missing %d, not counted by theme either; left out %d, "
        "their stories are not all stored any more",
        held_days, len(days), ", ".join(sorted(days)) or "none",
        held_days - td.WINDOW_DAYS - len(have) - len(days) - len(short), len(short),
    )
    return len(rows)


def record(client: Any, today: date, *, held_days: int, exceptions: Iterable[tuple[str, str]] = frozenset()) -> int | str:
    """Count the last week by company, after theme_days has counted it, and add any older day that was missed. The first
    night, and the first under a changed list, goes back over every story still stored instead. Returns the day rows
    written, or why none were."""
    lists = version(exceptions)
    since = (today - timedelta(days=td.WINDOW_DAYS - 1)).isoformat()
    try:
        first_count = not client.table(TABLE).select("day").eq("lists", lists).lt("day", since).limit(1).execute().data
        if first_count:
            since = (today - timedelta(days=held_days - 1)).isoformat()
        counted = every_row(
            lambda: client.table(td.TABLE).select("day,source_id,stories").gte("day", since).order("day").order("source_id")
        )
        days = {(row["day"], row["source_id"]) for row in counted if row["stories"] is not None}
        stories, listed = td.stored_stories(client, since)
        rows, told = counted_rows(days, stories, listed, lists)
        for start in range(0, len(rows), 500):
            client.table(TABLE).upsert(rows[start : start + 500], on_conflict="day,source_id", returning=ReturnMethod.minimal).execute()
        for start in range(0, len(told), 500):
            client.table(STORIES).upsert(told[start : start + 500], on_conflict="story_id", returning=ReturnMethod.minimal).execute()
        added = 0 if first_count else add_missed_days(client, today, held_days=held_days, lists=lists)
    except Exception as exc:  # noqa: BLE001 - only "no such table" means "not applied yet"
        if getattr(exc, "code", "") == "PGRST205":
            logger.warning("%s is not there yet (migration %s): nothing counted by company", TABLE, MIGRATION)
            return f"waiting for migration {MIGRATION}"
        raise
    return len(rows) + added
