"""The morning guide and tonight's calendar, one per reader, from that reader's own book.

morning_guide.py writes one guide for the operator. This job writes one for every account that holds
something, through the same builders, and hands each to the notification router, so the reader's own
channels, mutes and digest switch decide what arrives. Code only: no model call.

Two slots. Times, days and time zone are the ones the reader saved on the schedule screen (their
preference profile); with nothing saved, their digest time (08:30 when they chose none in the morning)
and 18:00, every day. A slot they switched off is not sent.

- morning: their guide, only on the day after a US session. It replaces that day's daily digest for
  them (digest_job asks guide_replaces_digest), so the morning stays one message.
- evening: scheduled events for their own names on the next US session. Nothing is sent on an evening
  with no event for a name of theirs, or when no earnings date could be read.

Both go out as daily_digest, so the router's limit of two scheduled messages a day counts them
(src/lib/notifications/dispatch.ts). Digest-type events are never deferred by the router, so quiet
hours (from their alert settings) are honoured here: a time inside them waits until they end. Nothing
goes more than three hours late, and once per reader, slot and Sydney date.

ENABLE_SCHEDULED_UPDATES widens both slots to a twice-daily update: holders get the same messages,
accounts that only watch names get one too, a slot with nothing else to say carries a short update,
and every message ends on one fact about how markets work (trading_facts.py).

OFF unless ENABLE_READER_GUIDE or ENABLE_SCHEDULED_UPDATES is true. LYRA_REHEARSAL builds every reader's messages, records them
and sends none. Logs and the run ledger carry counts only - they are public.

Run: python -m workers.stock_scanner.reader_guide   (.github/workflows/reader-guide.yml)
"""

from __future__ import annotations

import html
import os
import re
import sys
from dataclasses import dataclass, replace
from datetime import date, datetime, time as clock_time, timedelta, timezone
from typing import Any, Callable
from zoneinfo import ZoneInfo

from workers.stock_scanner import morning_guide as mg
from workers.stock_scanner.config import Settings, load_settings
from workers.stock_scanner.daily_read import DEFAULT_TIMEZONE, NEW_YORK, _number, _parse_time, _truthy, build_facts, fmt_clock, fmt_pct, load_market_snapshot, load_universe, macro_for_session
from workers.stock_scanner.ended_listings import retired_symbols
from workers.stock_scanner.generation_record import PRODUCTION, REHEARSAL, Generation, prompt_version, record_generation
from workers.stock_scanner.log_safety import describe_error
from workers.stock_scanner.logger import get_logger
from workers.stock_scanner.notification_dispatch import dispatch_notification
from workers.stock_scanner.send_queue import open_queue
from workers.stock_scanner.same_company import saved_names
from workers.stock_scanner.splits import YahooSplits
from workers.stock_scanner.supabase_repo import SupabaseRepository
from workers.stock_scanner.trading_facts import load_facts, next_fact

LOGGER = get_logger("stock_scanner.reader_guide")

JOB_NAME = "reader_guide"
MORNING = "morning"
EVENING = "evening"
AGENTS = {MORNING: "reader_guide", EVENING: "reader_evening"}
LAYOUTS = {
    MORNING: "reader-guide/2: what moved the book, priorities, today in the market, loose ends, coverage, US markets, pilot line",
    EVENING: "reader-evening/1: events for your names, the wider calendar, the next open, sources, pilot line",
}
DEFAULT_MORNING = clock_time(8, 30)
EVENING_AT = clock_time(18, 0)
SEND_WINDOW = timedelta(minutes=180)  # LATE_LIMIT_MINUTES in src/lib/preferences/schedule.ts
EVERY_DAY = frozenset(range(7))  # Sunday is 0, as on the schedule screen
WEEKDAYS = frozenset(range(1, 6))  # the Sydney evenings that come before a US session
_NO_TABLE = {"PGRST205", "42P01"}  # migration 062 not applied
MAX_NAMES = 30  # keeps a message inside one Telegram bubble
UPDATE_NAMES = 8  # a short update stays short
PILOT_LINE = "Lyra is in pilot and covers only the US tech names it scans."
_NON_US = mg._NON_US
# What the live earnings calendar writes (workers/events_worker). Anything else in company_events is a
# sample row and is never shown to a reader.
_LIVE_EARNINGS_ID = re.compile(r"^earnings-[A-Z.\-]+-\d{4}-\d{2}-\d{2}$")


@dataclass(frozen=True)
class Reader:
    user_id: str
    zone: ZoneInfo
    morning_at: clock_time | None  # None: the reader does not want this slot
    evening_at: clock_time | None
    days: frozenset[int]
    quiet: tuple[clock_time, clock_time] | None  # None: no quiet hours


@dataclass(frozen=True)
class Message:
    title: str
    body: str
    reason: str
    inputs: str  # what it was made from, for the record


def _clock(value: Any, default: clock_time) -> clock_time:
    match = re.match(r"^\s*(\d{1,2}):(\d{2})", str(value or ""))
    if not match or int(match[1]) > 23 or int(match[2]) > 59:
        return default
    return clock_time(int(match[1]), int(match[2]))


def load_schedule(client: Any, user_id: str) -> dict[str, Any] | None:
    """The times the reader chose on the schedule screen (the preference profile), or None when they
    have chosen nothing. Any failure but a missing table is raised: guessing a time over a choice that
    could not be read might send what the reader turned off."""
    try:
        rows = client.table("preference_profiles").select("profile").eq("user_id", user_id).limit(1).execute().data or []
    except Exception as exc:  # noqa: BLE001
        if getattr(exc, "code", None) in _NO_TABLE:
            return None
        raise
    schedule = (rows[0].get("profile") or {}).get("schedule") if rows else None
    return schedule if isinstance(schedule, dict) else None


def _chosen(schedule: dict[str, Any], slot: str, default: clock_time) -> clock_time | None:
    return None if slot in schedule and schedule[slot] is None else _clock(schedule.get(slot), default)


def _zone(*names: Any) -> ZoneInfo:
    for name in names:
        try:
            if name:
                return ZoneInfo(str(name))
        except Exception:  # noqa: BLE001 - a bad zone string falls back, as the router does
            continue
    return ZoneInfo(DEFAULT_TIMEZONE)


def reader_from_prefs(user_id: str, prefs: dict[str, Any], now: datetime, schedule: dict[str, Any] | None = None) -> Reader | None:
    """The reader's schedule, or None when their own settings say to send nothing. Times, days and
    zone come from the schedule they saved; quiet hours and mutes from their alert settings, laid over
    it as `withQuietHours` does. The router checks the mutes again; reading them here means nothing is
    built or claimed for a reader who turned summaries off."""
    muted_until = _parse_time(prefs.get("muted_until"))
    if prefs.get("digest_enabled") is False or prefs.get("mute_all") or prefs.get("alert_mode") == "muted" or (muted_until and now < muted_until):
        return None
    quiet = None
    if prefs.get("quiet_hours_enabled") is not False:
        start, end = _clock(prefs.get("quiet_start"), clock_time(22, 0)), _clock(prefs.get("quiet_end"), clock_time(7, 0))
        quiet = (start, end) if start != end else None
    if schedule is not None:
        days = schedule.get("days")
        return Reader(
            user_id,
            _zone(schedule.get("timezone"), prefs.get("timezone")),
            _chosen(schedule, MORNING, DEFAULT_MORNING),
            _chosen(schedule, EVENING, EVENING_AT),
            frozenset(d for d in days if d in EVERY_DAY) if isinstance(days, list) else EVERY_DAY,
            quiet,
        )
    chosen = _clock(prefs.get("digest_time"), DEFAULT_MORNING)
    morning_at = chosen if clock_time(4, 0) <= chosen < clock_time(12, 0) else DEFAULT_MORNING
    return Reader(user_id, _zone(prefs.get("timezone")), morning_at, EVENING_AT, EVERY_DAY, quiet)


def in_quiet(reader: Reader, at: clock_time) -> bool:
    if reader.quiet is None:
        return False
    start, end = reader.quiet
    return start <= at < end if start < end else at >= start or at < end


def _opens(reader: Reader, slot: str, day: date) -> datetime | None:
    """When `day`'s slot opens: at the reader's time, or when quiet hours end if it falls inside them.
    None when they do not want the slot or that day."""
    at = reader.morning_at if slot == MORNING else reader.evening_at
    if at is None or day.isoweekday() % 7 not in reader.days:
        return None
    if not in_quiet(reader, at):
        return datetime.combine(day, at, tzinfo=reader.zone)
    end = reader.quiet[1]
    return datetime.combine(day if at < end else day + timedelta(days=1), end, tzinfo=reader.zone)


def due_since(reader: Reader, slot: str, now: datetime) -> datetime | None:
    """When the slot that is due now opened, or None. The rules of `dueSlots` on the schedule screen:
    the day is one of theirs, a time inside quiet hours waits until they end, nothing goes during
    quiet hours, and nothing more than three hours late."""
    local = now.astimezone(reader.zone)
    if in_quiet(reader, local.time()):
        return None
    # Yesterday's slot can still be waiting: one set inside quiet hours goes when they end.
    for day in (local.date() - timedelta(days=1), local.date()):
        opens = _opens(reader, slot, day)
        if opens is not None and timedelta(0) <= local - opens <= SEND_WINDOW:
            return opens
    return None


def slot_date(opens: datetime) -> date:
    """The Sydney date a slot is claimed under."""
    return opens.astimezone(ZoneInfo(DEFAULT_TIMEZONE)).date()


def upcoming(reader: Reader, now: datetime, slots: tuple[str, ...] = (MORNING, EVENING)) -> dict[tuple[str, date], datetime]:
    """The slots that are open now or open within a day, keyed as they are claimed."""
    local = now.astimezone(reader.zone)
    found = {}
    for offset in (-1, 0, 1):
        for slot in slots:
            opens = _opens(reader, slot, local.date() + timedelta(days=offset))
            if opens is not None and -SEND_WINDOW <= opens - local <= timedelta(hours=24):
                found[(slot, slot_date(opens))] = opens.astimezone(timezone.utc)
    return found


def dedupe_key(slot: str, user_id: str, opens: datetime) -> str:
    return f"reader_guide:{slot}:{user_id}:{slot_date(opens).isoformat()}"


# --------------------------------------------------------------------------------------------
# The reader's book.


def load_book(client: Any, user_id: str, history: Any = None, today: date | datetime | None = None) -> tuple[list[mg.Holding], list[mg.WatchItem], int]:
    """US holdings (with the reader's levels), US watchlist, and how many holdings were left out for
    being priced in another currency - a $ figure under "USD" would be wrong for those."""
    rows = client.table("portfolio_positions").select("symbol,currency").eq("user_id", user_id).eq("is_active", True).limit(1000).execute().data or []
    foreign = {str(r.get("symbol") or "").upper() for r in rows if str(r.get("currency") or "USD").upper() != "USD" or _NON_US.search(str(r.get("symbol") or "").upper())}
    holdings = [h for h in mg.load_holdings(client, user_id, history, today) if h.symbol not in foreign]
    watchlist = [w for w in mg.load_watchlist(client, user_id, history, today) if not _NON_US.search(w.symbol)]
    return holdings, watchlist, len(foreign)


def guide_replaces_digest(client: Any, user_id: str) -> bool:
    """True when this reader's morning message comes from here, so the daily digest stands down."""
    # The canary's own two slots are its day's messages: a digest on top would put it over the limit.
    if _truthy("ENABLE_DELIVERY_CANARY") and user_id == os.getenv("CANARY_USER_ID", "").strip():
        return True
    updates = _truthy("ENABLE_SCHEDULED_UPDATES")
    if not updates and not _truthy("ENABLE_READER_GUIDE"):
        return False
    holdings, watchlist, _ = load_book(client, user_id)
    return bool(holdings or (updates and watchlist))


def evening_calendar_names(repo: SupabaseRepository, user_id: str, now: datetime) -> set[str]:
    """The names whose earnings dates this reader gets in the evening calendar, so the event radar can
    leave those to it. Empty when the calendar does not reach them: guides off, daily summaries or the
    evening slot turned off, or a weekday left out. Names the calendar does not list (another currency
    or market, or past MAX_NAMES) are not in the set either."""
    client = getattr(repo, "client", None)
    if not guide_replaces_digest(client, user_id):
        return set()
    reader = reader_from_prefs(user_id, repo.load_user_alert_preferences(user_id), now, load_schedule(client, user_id))
    if reader is None or reader.evening_at is None or not WEEKDAYS <= reader.days:
        return set()
    holdings, watchlist, _ = load_book(client, user_id)
    return set(_calendar_names(holdings, watchlist))


def _calendar_names(holdings: list[mg.Holding], watchlist: list[mg.WatchItem]) -> list[str]:
    return sorted({h.symbol for h in holdings} | {w.symbol for w in watchlist})[:MAX_NAMES]


def facts_had(client: Any, user_id: str) -> list[str]:
    """Ids of the trading facts already sent to this reader, newest first."""
    rows = (
        client.table("notification_events").select("payload,created_at").eq("user_id", user_id).eq("type", "daily_digest")
        .order("created_at", desc=True).limit(200).execute().data
        or []
    )
    return [str(fact_id) for r in rows if (fact_id := (r.get("payload") or {}).get("fact_id"))]


def recent_guide_keys(client: Any, user_id: str, now: datetime) -> list[str]:
    """Dedupe keys of this reader's guide events from the last 20 hours."""
    rows = (
        client.table("notification_events").select("dedupe_key,created_at").eq("user_id", user_id).eq("type", "daily_digest")
        .gte("created_at", (now - timedelta(hours=20)).isoformat()).limit(50).execute().data
        or []
    )
    return [
        str(r.get("dedupe_key"))
        for r in rows
        if str(r.get("dedupe_key") or "").startswith("reader_guide:") and (at := _parse_time(r.get("created_at"))) and now - at < timedelta(hours=20)
    ]


# --------------------------------------------------------------------------------------------
# Words.


def _levels_line(holdings: list[mg.Holding], watchlist: list[mg.WatchItem], quotes: dict[str, mg.Quote]) -> str | None:
    """Said only when the reader set levels, every one could be checked, and none was reached."""
    levels: list[tuple[str, float, bool]] = []  # symbol, level, reached from above
    for h in holdings:
        levels += [(h.symbol, h.stop, True)] if h.stop else []
        levels += [(h.symbol, h.target, False)] if h.target else []
    levels += [(w.symbol, w.target, True) for w in watchlist if w.target]
    if not levels or any(item.unchecked for item in [*holdings, *watchlist]):
        return None
    for symbol, level, from_above in levels:
        quote = quotes.get(symbol)
        if quote is None or quote.price is None or not quote.final:
            return None
        if (quote.price <= level) if from_above else (quote.price >= level):
            return None
    return "The level you set was not reached at the last close." if len(levels) == 1 else f"None of the {len(levels)} levels you set was reached at the last close."


def compose_morning(inputs: mg.GuideInputs, other_currency: int = 0) -> Message:
    """The operator's guide as plain text (the router's templates do the formatting), plus the pilot line."""
    sections = mg.compose_guide(inputs).split("\n\n")[:-1]  # the last block is the operator's footer
    sections[0] = sections[0].replace("☀️ ", "")
    levels = _levels_line(inputs.holdings, inputs.watchlist, inputs.quotes)
    if levels:
        sections[1] += "\n- " + levels
    if other_currency:
        sections.append(f"{other_currency} holding{'s' if other_currency != 1 else ''} priced in another currency {'are' if other_currency != 1 else 'is'} not in this guide.")
    sections.append(PILOT_LINE)
    body = html.unescape(re.sub(r"</?[bi]>", "", "\n\n".join(sections)))
    return Message(
        title=f"Morning guide - {mg.long_day(inputs.today)}",
        body=body,
        reason="Your morning guide, built by Lyra's code from your holdings and levels. No AI.",
        inputs="\n".join(f"{q.symbol} {q.price} {q.change_pct} {q.session} final={q.final}" for q in inputs.quotes.values()),
    )


def compose_evening(
    now: datetime,
    zone: ZoneInfo,
    names: list[str],
    earnings: dict[str, date],
    company_events: list[dict[str, Any]],
    calendar: list[mg.CalendarEvent],
    dated: int,
) -> Message | None:
    """Events for the reader's names on the next US session. None when that session is not tonight or
    tomorrow in their calendar, or nothing is scheduled for a name of theirs."""
    session = mg._next_us_session(now)
    local_day = now.astimezone(zone).date()
    if not 0 <= (session - local_day).days <= 1:
        return None
    own: dict[str, str] = {}
    for symbol in names:
        if earnings.get(symbol) == session:
            own[symbol] = f"{symbol} is listed to report earnings on {mg.short_day(session)} (US date)."
    for row in company_events:
        symbol = str(row.get("ticker") or "").upper()
        if symbol not in names or symbol in own or str(row.get("event_date"))[:10] != session.isoformat():
            continue
        if _LIVE_EARNINGS_ID.match(str(row.get("event_id") or "")):
            own[symbol] = f"{symbol} is listed to report earnings on {mg.short_day(session)} (US date)."
    if not own:
        return None
    lines = ["On the calendar for your names", *(f"- {own[s]}" for s in sorted(own))]
    wider = [e.title.rstrip(".") + "." for e in calendar if e.day == session]
    if wider:
        lines += ["", f"Also on Lyra's calendar for {mg.short_day(session)}", *(f"- {title}" for title in wider)]
    lines += [
        "",
        _opening(session, zone),
        f"Earnings dates come from Yahoo and Lyra's calendar; an upcoming date was found for {dated} of {len(names)} names. Companies can move them.",
        PILOT_LINE,
    ]
    return Message(
        title=f"Tonight - {mg.long_day(session)} in the US",
        body="\n".join(lines),
        reason="Scheduled events for names in your holdings and watchlist.",
        inputs="\n".join(sorted(own.values()) + wider),
    )


def _opening(session: date, zone: ZoneInfo) -> str:
    opens = datetime.combine(session, clock_time(9, 30), tzinfo=NEW_YORK).astimezone(zone)
    place = str(zone.key).rsplit("/", 1)[-1].replace("_", " ")
    return f"The US session opens at {fmt_clock(opens)} {mg.short_day(opens.date())} {place} time."


def compose_update(slot: str, now: datetime, zone: ZoneInfo, names: list[str], quotes: dict[str, mg.Quote],
                   levels: dict[str, float], calendar: list[mg.CalendarEvent], dated: int,
                   watched: dict[str, mg.WatchItem] | None = None) -> Message:
    """The short update: closing prices in the morning, what is scheduled in the evening. `levels` are
    the buy levels the reader set on names they watch."""
    today = now.astimezone(zone).date()
    session = mg._next_us_session(now)
    if slot == MORNING:
        found = []
        for symbol in names:
            q = quotes.get(symbol)
            if not (q and q.final and q.price and q.session and q.change_pct is not None and q.session >= today - timedelta(days=5)):
                continue
            line = f"- {symbol} {mg.money(q.price)}, {fmt_pct(q.change_pct)} on {mg.short_day(q.session)}"
            level = levels.get(symbol)
            item = (watched or {}).get(symbol)
            if item and item.unchecked:
                line += f"\n- {item.note}"
            elif level and q.price <= level:
                line += f" - at or below the {mg.money(level)} level you set{item.note if item else ''}"
            found.append(line)
        lines = ["Latest US closing prices for your names", *found] if found else ["Lyra could not read closing prices for your names this time."]
        unlisted = len(names) - len(found)
        if found and unlisted:
            lines.append(f"{unlisted} more of your names {'is' if unlisted == 1 else 'are'} not listed here.")
        inputs = "\n".join(found)
    else:
        lines = [
            f"No earnings date for your names was found for {mg.short_day(session)} (US date).",
            f"An upcoming date was found for {dated} of {len(names)} names. Companies can move them.",
        ]
        wider = [e.title.rstrip(".") + "." for e in calendar if e.day == session]
        if wider:
            lines += ["", f"Also on Lyra's calendar for {mg.short_day(session)}", *(f"- {title}" for title in wider)]
        inputs = "\n".join(lines)
    lines += ["", _opening(session, zone), PILOT_LINE]
    return Message(
        title=f"{'Morning' if slot == MORNING else 'Evening'} update - {mg.long_day(today)}",
        body="\n".join(lines),
        reason="Your scheduled update on names you hold or watch.",
        inputs=inputs,
    )


# --------------------------------------------------------------------------------------------
# The run.


class _Market:
    """What every reader's message shares, fetched once and only when a message needs it."""

    def __init__(self, client: Any, settings: Settings, now: datetime, quote_fn: Callable, earnings_fn: Callable, history: Any = None) -> None:
        self.client, self.settings, self.now = client, settings, now
        self.history = history or YahooSplits(saved_names(client))
        self._quote_fn, self._earnings_fn = quote_fn, earnings_fn
        self.retired = retired_symbols(client)  # never asked about: the letters may now be another security
        self._quotes: dict[str, mg.Quote | None] = {}
        self._earnings: dict[tuple[str, date], date | None] = {}
        rows = load_universe(client, settings.default_timeframe)
        self.universe = frozenset(str(r.get("symbol") or "").upper() for r in rows if r.get("symbol"))
        self.companies = {str(r.get("symbol") or "").upper(): str(r.get("company_name") or "") for r in rows}
        self.facts = build_facts(rows, settings)
        if self.facts is not None:
            self.facts.macro = macro_for_session(load_market_snapshot(client), self.facts.session)

    def quotes(self, symbols: list[str]) -> dict[str, mg.Quote]:
        symbols = [s for s in symbols if s not in self.retired]
        for symbol in symbols:
            if symbol not in self._quotes:
                self._quotes[symbol] = mg.same_company(self._quote_fn(symbol, self.now), self.companies.get(symbol, ""))
        return {s: q for s in symbols if (q := self._quotes[s]) is not None}

    def earnings(self, symbols: list[str], from_day: date) -> dict[str, date]:
        symbols = [s for s in symbols if s not in self.retired]
        for symbol in symbols:
            if (symbol, from_day) not in self._earnings:
                self._earnings[(symbol, from_day)] = self._earnings_fn(symbol, from_day)
        return {s: d for s in symbols if (d := self._earnings[(s, from_day)]) is not None}

    def calendar(self, start: date) -> list[mg.CalendarEvent]:
        try:
            return mg.load_events(self.client, start)
        except Exception as exc:  # noqa: BLE001 - one section; the rest still stands
            LOGGER.warning("could not read the calendar: %s", type(exc).__name__)
            return []


def build_message(market: _Market, repo: SupabaseRepository, reader: Reader, slot: str, opens: datetime, force: bool, updates: bool) -> Message | None:
    now = market.now
    today = now.astimezone(reader.zone).date()
    holdings, watchlist, other_currency = load_book(market.client, reader.user_id, market.history, now)
    if not holdings and not (updates and watchlist):
        return None
    levels = {w.symbol: w.target for w in watchlist if w.target}
    names = _calendar_names(holdings, watchlist)
    if slot == EVENING:
        session = mg._next_us_session(now)
        try:
            company = repo.load_company_events_window(session, session)
        except Exception as exc:  # noqa: BLE001
            LOGGER.warning("could not read company events: %s", type(exc).__name__)
            company = []
        earnings = market.earnings(names, session)
        calendar = market.calendar(session)
        message = compose_evening(now, reader.zone, names, earnings, company, calendar, len(earnings))
        if message is None and updates:
            message = compose_update(EVENING, now, reader.zone, names, {}, levels, calendar, len(earnings))
        return message

    def short() -> Message:
        listed = names[:UPDATE_NAMES]
        return compose_update(MORNING, now, reader.zone, listed, market.quotes(listed), levels, [], 0, {w.symbol: w for w in watchlist})

    if not holdings:
        return short()

    facts = market.facts
    if not force:
        # The day after a US session, and only then: nothing new on Sunday or Monday, and nothing on a
        # morning when the scanner's newest session is old.
        if facts is None or facts.session < today - timedelta(days=1):
            return short() if updates else None
        late = now >= opens + mg.LATE_AFTER
        if not mg.session_complete(facts) and not late:
            return None
    total = len(holdings)
    holdings = holdings[:MAX_NAMES]
    watched = [w for w in watchlist if w.target or w.unchecked][:MAX_NAMES]
    inputs = mg.GuideInputs(
        today=today,
        first_name=mg.load_first_name(market.client, reader.user_id),
        facts=facts,
        holdings=holdings,
        watchlist=watched,
        quotes=market.quotes(sorted({h.symbol for h in holdings} | {w.symbol for w in watched})),
        earnings=market.earnings([h.symbol for h in holdings], today),
        events=market.calendar(today),
        ai_last_night={},  # whether Lyra's own jobs ran is the operator's business, not a reader's
        reader_zone=reader.zone,
        now=now,
        total_holdings=total,
        retired=market.retired,
        universe=market.universe,
    )
    return compose_morning(inputs, other_currency)


def run(now: datetime | None = None, *, quote_fn: Callable = mg.fetch_quote, earnings_fn: Callable = mg.fetch_earnings, split_history: Any = None) -> int:
    now = now or datetime.now(timezone.utc)
    rehearsal = _truthy("LYRA_REHEARSAL")
    updates = _truthy("ENABLE_SCHEDULED_UPDATES")
    if not updates and not _truthy("ENABLE_READER_GUIDE") and not rehearsal:
        LOGGER.info("Reader guides and scheduled updates are both off - nothing sent.")
        return 0
    settings = load_settings()
    repo = SupabaseRepository(settings)
    client = repo.client
    if not client:
        LOGGER.info("Supabase is not configured - demo mode, no guides.")
        return 0
    if not rehearsal and not settings.notification_dispatch_enabled:
        LOGGER.info("Notification dispatch unconfigured - nothing to send through.")
        return 0

    # The operator already gets their own guide from morning_guide.py; a second one would be a repeat.
    operator = settings.default_user_id if _truthy("ENABLE_MORNING_GUIDE") else ""
    counts = {key: 0 for key in ("readers", "built", "sent", "not_delivered", "already", "nothing_to_say", "errors")}
    market: _Market | None = None
    queue = None if rehearsal else open_queue(client)
    if queue:
        counts["missed"] = 0
    # A rehearsal with both switches off builds the widest version, so everything that could be sent is looked over.
    updates = updates or (rehearsal and not _truthy("ENABLE_READER_GUIDE"))
    facts = load_facts() if updates else []
    for user_id in repo.load_active_user_ids():
        try:
            reader = reader_from_prefs(user_id, repo.load_user_alert_preferences(user_id), now, load_schedule(client, user_id))
            if queue:
                wanted_slots = (EVENING,) if user_id == operator else (MORNING, EVENING)
                queue.plan(user_id, JOB_NAME, upcoming(reader, now, wanted_slots) if reader else {}, now, off=reader is None)
            if reader is None:
                continue
            counts["readers"] += 1
            for slot in (MORNING, EVENING):
                if slot == MORNING and user_id == operator:
                    continue
                opens = now
                entry = None  # this slot's row on the send queue, when the queue is on
                if not rehearsal:
                    if (opens := due_since(reader, slot, now)) is None:
                        continue
                    if queue:
                        entry = (user_id, JOB_NAME, slot, slot_date(opens))
                        queue.add(*entry, opens)
                    if any(k.startswith(f"reader_guide:{slot}:") for k in recent_guide_keys(client, user_id, now)):
                        if entry and queue.claim(*entry, now):
                            queue.finish(*entry, "repeat", now, "already sent in the last 20 hours")
                        counts["already"] += 1
                        continue
                if market is None:
                    market = _Market(client, settings, now, quote_fn, earnings_fn, split_history)
                message = build_message(market, repo, reader, slot, opens, force=rehearsal, updates=updates)
                if message is None:
                    if entry:
                        queue.nothing(*entry)
                    counts["nothing_to_say"] += 1
                    continue
                if entry and not queue.claim(*entry, now):
                    counts["already"] += 1
                    continue
                counts["built"] += 1
                payload = {"slot": slot, "dedupe_key": dedupe_key(slot, user_id, opens)}
                if facts:
                    fact = next_fact(facts, facts_had(client, user_id))
                    message = replace(message, body=f"{message.body}\n\n{fact.lines()}")
                    payload["fact_id"] = fact.id
                record_generation(
                    client,
                    Generation(
                        agent_name=AGENTS[slot],
                        prompt_version=prompt_version(AGENTS[slot], LAYOUTS[slot]),
                        input_text=message.inputs,
                        text_parts=[message.title, message.body],
                        mode=REHEARSAL if rehearsal else PRODUCTION,
                        user_id=user_id,
                    ),
                )
                if rehearsal:
                    continue
                result = dispatch_notification(
                    settings,
                    user_id=user_id,
                    symbol="",  # a guide is about no single name, so no ticker chip
                    alert_type=JOB_NAME,
                    title=message.title,
                    body=message.body,
                    reason=message.reason,
                    payload=payload,
                    notification_type="daily_digest",
                    url="/portfolio" if slot == MORNING else "/calendar",
                )
                if entry:
                    if result.reached_someone:
                        queue.finish(*entry, "sent", now)
                    elif result.deduped:
                        queue.finish(*entry, "repeat", now, "refused by the router as a repeat")
                    elif result.ok:
                        queue.finish(*entry, "not_delivered", now, "accepted and delivered nowhere")
                    else:  # the next firing tries again; the router's key stops a second copy
                        queue.finish(*entry, "due", now, "the router did not accept it")
                if result.reached_someone:
                    counts["sent"] += 1
                elif result.deduped:
                    counts["already"] += 1
                else:
                    counts["not_delivered"] += 1
                    if not result.ok:
                        counts["errors"] += 1
        except Exception as exc:  # noqa: BLE001 - one reader's failure must not cost the others theirs
            counts["errors"] += 1
            LOGGER.error("A reader's guide failed: %s", describe_error(exc))

    if queue:
        try:
            counts["missed"] = queue.sweep(JOB_NAME, now, SEND_WINDOW)
        except Exception as exc:  # noqa: BLE001
            counts["errors"] += 1
            LOGGER.error("could not sweep the send queue: %s", describe_error(exc))

    summary = " ".join(f"{key}={value}" for key, value in counts.items())
    LOGGER.info("reader guides%s: %s", " REHEARSAL (nothing sent)" if rehearsal else "", summary)
    if counts["built"] or counts["errors"] or counts.get("missed"):
        run_id = repo.create_run(JOB_NAME, settings.default_timeframe)
        repo.finish_run(run_id, status="failed" if counts["errors"] else "success", alerts_sent=counts["sent"], payload={**counts, "rehearsal": rehearsal})
    return 1 if counts["errors"] else 0


def main() -> None:
    sys.exit(run())


if __name__ == "__main__":
    main()
